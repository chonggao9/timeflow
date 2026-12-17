import { Touch } from '../Surface';
import Bento from './Bento';
import TrendBars from './TrendBars';
import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { computeMonthHeatmap, formatShortDuration } from '../../utils/analytics';
import { computeTravelTrendBars, tripTitle, summarizeTrips } from '../../utils/travelInsights';
import { formatDuration, isPlaceholderName } from '../../utils/stats';
import { formatLocalTime } from '../../utils/dateUtils';
import CalendarHeatmap from './CalendarHeatmap';
import ChartDrilldownList from './ChartDrilldownList';
import ModeIcon from '../ModeIcon';
import { radius, shadow } from '../../theme';

export default function TravelInsights({
  travelRecords = [],
  paths = [],
  range = 'week',
  now,
  emptyState,
  rangeLabel,
  onOpenAllHistory,
  onStartRenameRecord,
  allTrips,
  onSelectRecord,
}) {
  const { colors, isDark } = useTheme();
  const { t, lang } = useI18n();

  const [selectedBarIdx, setSelectedBarIdx] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);

  // 最近 3 条行程
  const recent3Trips = useMemo(() => {
    return allTrips.slice(0, 3);
  }, [allTrips]);

  // 未命名地点列表
  const unnamedRecords = useMemo(() => {
    return (travelRecords || []).filter(r => isPlaceholderName(r.locationName));
  }, [travelRecords]);

  // 已发现路线
  const discoveredRoutes = useMemo(() => {
    return (paths || []).filter(p => p.fromKey !== p.toKey).sort((a, b) => b.sampleCount - a.sampleCount);
  }, [paths]);

  const { modeStats, topModes, totalDurSec } = useMemo(() => summarizeTrips(allTrips), [allTrips]);
  const travelMetrics = useMemo(() => {
    const averageSec = allTrips.length ? totalDurSec / allTrips.length : 0;
    // 最常走路线
    const topRoute = discoveredRoutes[0];
    let topRouteStr = '—';
    if (topRoute) {
      topRouteStr = tripTitle([topRoute.fromName, topRoute.toName], t);
    }

    return {
      tripCount: allTrips.length,
      averageMin: averageSec > 0 && averageSec < 60 ? '<1' : Math.round(averageSec / 60),
      totalDurSec,
      topRouteStr,
      topRouteCount: topRoute ? topRoute.sampleCount : 0,
      topRouteMedianMin: topRoute ? Math.round(topRoute.medianSec / 60) : 0,
    };
  }, [allTrips, discoveredRoutes, totalDurSec, t]);

  // 趋势图数据
  const trendBars = useMemo(() => {
    if (range === 'month') return [];
    return computeTravelTrendBars(travelRecords, range, now, lang);
  }, [travelRecords, range, now, lang]);

  // 月度日历热力图数据
  const monthHeatmapData = useMemo(() => {
    if (range !== 'month') return null;
    return computeMonthHeatmap(travelRecords, now, 'travel');
  }, [travelRecords, range, now]);

  // 选中的路线信息
  const activeRoute = discoveredRoutes[selectedRouteIdx] || discoveredRoutes[0];
  // 下钻记录
  const drilldownData = useMemo(() => {
    const selectedDay = selectedDate && monthHeatmapData?.rows.flat().find(day => day.dateStr === selectedDate);
    if (range === 'month' && selectedDay) {
      return {
        title: t('insights.dayRecords', { date: selectedDay.dateStr }),
        items: selectedDay.records || [],
      };
    }
    if (range !== 'month' && selectedBarIdx !== null && trendBars[selectedBarIdx]) {
      const b = trendBars[selectedBarIdx];
      return {
        title: b.fullLabel || b.label,
        items: b.records || [],
      };
    }
    return null;
  }, [range, selectedDate, monthHeatmapData, selectedBarIdx, trendBars, t]);

  const hasData = travelRecords.length > 0;

  return (
    <View style={styles.container}>
      {/* 未命名地点置顶提醒 */}
      {unnamedRecords.length > 0 && (
        <Touch
          style={[styles.unnamedBanner, { backgroundColor: colors.warnBg, borderColor: colors.warn }]}
          accessibilityRole="button"
          onPress={() => onStartRenameRecord && onStartRenameRecord(unnamedRecords[0])}
          activeOpacity={0.7}
        >
          <View style={styles.unnamedLeft}>
            <Ionicons name="location-outline" size={18} color={colors.warn} />
            <Text style={[styles.unnamedText, { color: colors.warn }]}>
              {t('insights.unnamedBannerTitle', { n: unnamedRecords.length })}
            </Text>
          </View>
          <View style={[styles.unnamedBtn, { backgroundColor: colors.warn }]}>
            <Text style={[styles.unnamedBtnText, { color: colors.surface }]}>{t('insights.goName')}</Text>
          </View>
        </Touch>
      )}

      {hasData && !colors.apple && (
        <View style={{ padding: 14, borderRadius: 16, gap: 4, backgroundColor: colors.primarySoft }}>
          <Text style={{ fontSize: 13, color: colors.primaryStrong }}>{t('insights_modes')}</Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: colors.ink }}>
            {topModes.map(mode => t('mode.' + mode)).join(['zh', 'zh-TW', 'ja-JP'].includes(lang) ? '、' : ', ') || t('insights_noMode')}
          </Text>
        </View>
      )}

      {/* 3 核心指标卡 */}
      {colors.apple ? <Bento items={[
        [t('insights.travelTotalTrips'), travelMetrics.tripCount, t('insights.recordsCount', { n: travelRecords.length }), 'location-outline'],
        [t('insights.travelTotalDuration'), formatShortDuration(totalDurSec), travelMetrics.tripCount
          ? t('insights_perTrip', { min: travelMetrics.averageMin }) : '', 'time-outline'],
        [t('insights.routeInsights'), travelMetrics.topRouteStr, discoveredRoutes.length
          ? t('insights_median', { min: travelMetrics.topRouteMedianMin }) + ' · ' + t('insights.placeTimes', { n: travelMetrics.topRouteCount }) : '', 'map-outline'],
        [t('insights_modes'), topModes.map(m => t('mode.' + m)).join(' · ') || '—', topModes.length ? '' : t('insights_noMode'), 'train-outline'],
      ]} /> : <View style={styles.overviewGrid}>
        {/* 总行程 */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNum, { color: colors.ink }]}>{travelMetrics.tripCount}</Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.travelTotalTrips')}
          </Text>
          <Text style={[styles.overviewSubLabel, { color: colors.ink3 }]}>
            {t('insights.totalRecords')}: {travelRecords.length}
          </Text>
        </View>

        {/* 在途总时长 */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNum, { color: colors.ink }]}>
            {formatShortDuration(travelMetrics.totalDurSec)}
          </Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.travelTotalDuration')}
          </Text>
          <Text style={[styles.overviewSubLabel, { color: colors.ink3 }]}>
            {travelMetrics.tripCount > 0
              ? t('insights_perTrip', { min: travelMetrics.averageMin })
              : '—'}
          </Text>
        </View>

        {/* 最常走路线 */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNumSmall, { color: colors.ink }]} numberOfLines={1}>
            {travelMetrics.topRouteStr}
          </Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.routeInsights')}
          </Text>
          <Text style={[styles.overviewSubLabel, { color: colors.ink3 }]}>
            {travelMetrics.topRouteCount > 0
              ? `${t('insights.placeTimes', { n: travelMetrics.topRouteCount })} · ${t('insights_median', { min: travelMetrics.topRouteMedianMin })}`
              : '—'}
          </Text>
        </View>
      </View>}

      {!hasData ? emptyState : (
        <>
          {/* ② 趋势图表区 */}
          {range === 'month' ? (
            // 月视图：7列 × 5~6行 日历热力图
            <View>
              <View style={styles.chartHeader}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  {t('insights.calendarHeatmapTravel')}
                </Text>
                <Text style={[styles.chartSub, { color: colors.ink3 }]}>
                  {t('insights.recordsCount', { n: travelRecords.length })}
                </Text>
              </View>
              <CalendarHeatmap
                data={monthHeatmapData}
                selectedDateStr={selectedDate}
                onSelectDay={(day) => {
                  setSelectedDate(prev => prev === day.dateStr ? null : day.dateStr);
                }}
                type="travel"
              />
            </View>
          ) : (
            // 本周 / 全部 柱状图
            <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  {t('insights.travelTrend', { range: rangeLabel })}
                </Text>
                <Text style={[styles.chartSub, { color: colors.ink3 }]}>
                  {t('insights.totalRecords')}
                </Text>
              </View>

              <TrendBars bars={trendBars} metric="count" selected={selectedBarIdx} onSelect={setSelectedBarIdx} />
            </View>
          )}

          {/* 下钻明细展开 */}
          {drilldownData && (
            <ChartDrilldownList
              title={drilldownData.title}
              items={drilldownData.items}
              type="travel"
              onClose={() => {
                setSelectedBarIdx(null);
                setSelectedDate(null);
              }}
              onPressItem={item => onSelectRecord(item.id)}
            />
          )}

          {/* ③ 高频路线与规律分析 */}
          {activeRoute && (
            <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <View style={styles.cardHeader}>
                <View style={styles.routeHeaderLeft}>
                  <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                    {tripTitle([activeRoute.fromName, activeRoute.toName], t)}
                  </Text>
                  <Text style={[styles.routeBadge, { color: colors.primary, backgroundColor: isDark ? 'rgba(52, 199, 89, 0.15)' : 'rgba(52, 199, 89, 0.10)' }]}>
                    {t('insights.discoveredRouteBadge')}
                  </Text>
                </View>
                {discoveredRoutes.length > 1 && (
                  <Touch
                    accessibilityRole="button" accessibilityLabel={t('insights_nextRoute')}
                    onPress={() => setSelectedRouteIdx((selectedRouteIdx + 1) % discoveredRoutes.length)}
                    style={styles.switchRouteBtn}
                  >
                    <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
                  </Touch>
                )}
              </View>

              <View style={styles.routeMetaGrid}>
                <View style={styles.routeMetaCol}>
                  <Text style={[styles.routeMetaVal, { color: colors.ink }]}>
                    {activeRoute.medianSec
                      ? `${Math.round(activeRoute.medianSec / 60)} ${t('common.minutes')}`
                      : '—'}
                  </Text>
                  <Text style={[styles.routeMetaKey, { color: colors.ink3 }]}>
                    {t('insights.typicalDuration')}
                  </Text>
                </View>
                <View style={styles.routeMetaCol}>
                  <Text style={[styles.routeMetaVal, { color: colors.ink }]}>
                    {activeRoute.sampleCount
                      ? `${Math.round(activeRoute.p25Sec / 60)}–${Math.round(activeRoute.p75Sec / 60)} ${t('common.minutes')}`
                      : '—'}
                  </Text>
                  <Text style={[styles.routeMetaKey, { color: colors.ink3 }]}>
                    {t('insights.fluctuation')} {colors.apple && t('insights_percentiles')}
                  </Text>
                </View>
                <View style={styles.routeMetaCol}>
                  <Text style={[styles.routeMetaVal, { color: colors.ink }]}>
                    {activeRoute.sampleCount}
                  </Text>
                  <Text style={[styles.routeMetaKey, { color: colors.ink3 }]}>
                    {t('insights.samplesCount')}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* ④ 交通方式占比 */}
          {modeStats.length > 0 && (
            <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  {t('home.editMode')}
                </Text>
              </View>

              <View style={styles.modeList}>
                {modeStats.map((item) => (
                  <View key={item.mode} style={styles.modeRow}>
                    <View style={styles.modeLeft}>
                      <ModeIcon mode={item.mode} size={16} color={colors.primary} />
                      <Text style={[styles.modeName, { color: colors.ink }]}>
                        {t('mode.' + item.mode)}
                      </Text>
                    </View>
                    <View style={[styles.modeBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}>
                      <View
                        style={[
                          styles.modeBarFill,
                          { width: `${Math.max(item.percent, 3)}%`, backgroundColor: colors.primary },
                        ]}
                      />
                    </View>
                    <Text style={[styles.modeCount, { color: colors.ink3 }]}>
                      {t('insights.placeTimes', { n: item.count })} ({item.percent}%)
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* ⑤ 决策 3：底部先预览最近 3 条出行记录 + 查看全部入口 */}
          <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                {t('insights.recentTrips')}
              </Text>
              <Touch accessibilityRole="button" onPress={onOpenAllHistory} style={styles.viewAllBtn}>
                <Text style={[styles.viewAllText, { color: colors.primary }]}>
                  {t('insights.viewTravelHistory')} ›
                </Text>
              </Touch>
            </View>

            <View style={styles.recentList}>
              {recent3Trips.map((trip, idx) => {
                const title = tripTitle(trip.route, t);
                const dur = trip.durationMs > 0 ? formatDuration(Math.round(trip.durationMs / 1000), lang) : '—';

                return (
                  <Touch
                    key={trip.tripId || `trip-${idx}`}
                    style={[
                      styles.recentItem,
                      idx < recent3Trips.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={[title, formatLocalTime(trip.startTs), dur].join(', ')}
                    onPress={() => onSelectRecord(trip.records[0].id)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.recentLeft}>
                      <View style={[styles.modeIconBox, { backgroundColor: colors.chip }]}>
                        <ModeIcon mode={trip.mode || 'walk'} size={16} color={colors.primary} />
                      </View>
                      <View style={styles.recentMeta}>
                        <Text style={[styles.recentTitle, { color: colors.ink }]} numberOfLines={1}>
                          {title}
                        </Text>
                        <Text style={[styles.recentSub, { color: colors.ink3 }]}>
                          {formatLocalTime(trip.startTs)} · {dur}
                        </Text>
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.ink3} />
                  </Touch>
                );
              })}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  unnamedBanner: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  unnamedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  unnamedText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  unnamedBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  unnamedBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  overviewGrid: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 10,
  },
  overviewCard: {
    flexGrow: 1, flexBasis: 104,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
    ...shadow.card,
  },
  overviewNum: {
    textAlign: 'center',
    fontSize: 26,
    fontWeight: '800',
  },
  overviewNumSmall: {
    fontSize: 14,
    fontWeight: '700',
  },
  overviewLabel: {
    textAlign: 'center',
    fontSize: 13,
  },
  overviewSubLabel: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    gap: 12,
    ...shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 4,
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
  },
  chartSub: {
    fontSize: 13,
  },
  routeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  routeBadge: {
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  switchRouteBtn: {
    width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
  },
  routeMetaGrid: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA20',
    paddingTop: 10,
  },
  routeMetaCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  routeMetaVal: {
    fontSize: 16,
    fontWeight: '700',
  },
  routeMetaKey: {
    fontSize: 11,
  },
  modeList: {
    gap: 8,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 70,
    gap: 6,
  },
  modeName: {
    fontSize: 12,
  },
  modeBarTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  modeBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  modeCount: {
    fontSize: 11,
    width: 70,
    textAlign: 'right',
  },
  viewAllBtn: {
    minHeight: 48, justifyContent: 'center', maxWidth: '60%',
    paddingVertical: 4,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '600',
  },
  recentList: {
    gap: 2,
  },
  recentItem: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  recentLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  modeIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentMeta: {
    flex: 1,
    gap: 2,
  },
  recentTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  recentSub: {
    fontSize: 13,
  },
});
