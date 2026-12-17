import { Touch } from '../Surface';
import Bento from './Bento';
import TrendBars from './TrendBars';
import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import {
  computeFocusMetrics,
  computeTrendBars,
  computeMonthHeatmap,
  formatShortDuration,
} from '../../utils/analytics';
import { isUnnamedFocus } from '../../utils/focusRules';
import { getCategoryMeta } from '../../utils/focusCategories';
import CalendarHeatmap from './CalendarHeatmap';
import ChartDrilldownList from './ChartDrilldownList';
import { radius, shadow } from '../../theme';

const PERIOD_I18N_MAP = {
  morning: { label: 'insights.timeMorning', span: 'insights.timeMorningSpan' },
  afternoon: { label: 'insights.timeAfternoon', span: 'insights.timeAfternoonSpan' },
  evening: { label: 'insights.timeEvening', span: 'insights.timeEveningSpan' },
  lateNight: { label: 'insights.timeLateNight', span: 'insights.timeLateNightSpan' },
};

function getPeriodLabel(periodKey, t) {
  const item = PERIOD_I18N_MAP[periodKey];
  return item ? t(item.label) : '';
}

function getPeriodSpan(periodKey, t) {
  const item = PERIOD_I18N_MAP[periodKey];
  return item ? t(item.span) : '';
}

function getCatDisplayName(cat, t) {
  if (!cat) return '';
  if (cat.key === 'uncategorized' || cat.key === 'insights.uncategorized') {
    return t('insights.uncategorized');
  }
  const meta = getCategoryMeta(cat.key, t);
  if (!meta.key) {
    return cat.name;
  }
  return meta.name;
}

function getTaskDisplayName(taskName, t) {
  if (isUnnamedFocus(taskName)) {
    return t('home.unnamedFocus');
  }
  return taskName;
}

export default function FocusInsights({
  focusSessions = [],
  range = 'week',
  now,
  emptyState,
  onRenameTask,
  onOpenHistory,
}) {
  const { colors, isDark } = useTheme();
  const { t, lang } = useI18n();

  const [expandedCats, setExpandedCats] = useState({});
  const [selectedBarIdx, setSelectedBarIdx] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);

  const metrics = useMemo(() => {
    return computeFocusMetrics(focusSessions, range, now);
  }, [focusSessions, range, now]);

  const filteredList = metrics?.filteredRecords || [];

  const trendBars = useMemo(() => {
    if (range === 'month') return [];
    return computeTrendBars(filteredList, range, now, lang);
  }, [filteredList, range, now, lang]);

  const monthHeatmapData = useMemo(() => {
    if (range !== 'month') return null;
    return computeMonthHeatmap(filteredList, now, 'focus');
  }, [filteredList, range, now]);

  const toggleCatExpand = (catKey) => {
    setExpandedCats(prev => ({ ...prev, [catKey]: !prev[catKey] }));
  };

  // 生成智能分析一句话 (由 i18n 模板驱动)
  const summaryText = useMemo(() => {
    if (filteredList.length === 0) return null;
    const peakStr = metrics.peakPeriods.map(peak => t('insights.summaryPeakSpan', {
      label: getPeriodLabel(peak.key, t),
      span: getPeriodSpan(peak.key, t),
    })).join(['zh', 'zh-TW', 'ja-JP'].includes(lang) ? '、' : ', ');
    const [topCat, secondCat] = metrics.categories;

    let s = t('insights.summaryBase', {
      count: metrics.pomodoroCount || 0,
      duration: formatShortDuration(metrics.totalSec || 0),
    });
    if (peakStr) {
      s += t('insights.summaryPeak', { peak: peakStr });
    }
    if (topCat && topCat.count > 0 && topCat.sec > (secondCat?.sec || 0)) {
      s += t('insights.summaryCategory', { category: getCatDisplayName(topCat, t) });
    }
    return s;
  }, [metrics, filteredList, t, lang]);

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
        title: `${b.fullLabel || b.label} · ${b.mins} ${t('common.minutes')}`,
        items: b.records || [],
      };
    }
    return null;
  }, [range, selectedDate, monthHeatmapData, selectedBarIdx, trendBars, t]);

  const hasData = filteredList.length > 0;

  return (
    <View style={styles.container}>
      {/* 智能分析一句话结论置顶 */}
      {summaryText && (
        <View style={[styles.summaryCard, { backgroundColor: colors.primarySoft, borderColor: colors.primary + '33' }]}>
          <View style={styles.summaryHead}>
            <Ionicons name="sparkles" size={16} color={colors.primaryStrong} />
            <Text style={[styles.summaryHeadText, { color: colors.primaryStrong }]}>
              {t('insights.summaryPrefix')}
            </Text>
          </View>
          <Text style={[styles.summaryBodyText, { color: colors.ink }]}>{summaryText}</Text>
        </View>
      )}

      {/* ① 3 核心指标卡 */}
      {colors.apple ? <Bento items={[
        [t('insights.focusDuration'), formatShortDuration(metrics.totalSec), range === 'all' ? '' : !metrics.canCompare
          ? t('insights_noBase') : metrics.growthRate === 0 ? t('insights.vsPrevFlat')
          : t(metrics.growthRate > 0 ? 'insights.vsPrevUp' : 'insights.vsPrevDown', { pct: Math.abs(metrics.growthRate) }), 'time-outline'],
        [t('insights.pomodoroCount'), metrics.pomodoroCount, metrics.partialCount ? t('insights.partialSummary', { n: metrics.partialCount }) : '', 'flame-outline'],
        [t('insights.longestSession'), formatShortDuration(metrics.longestSec), metrics.daysCount
          ? t('insights.dailyAvg') + ' ' + formatShortDuration(Math.round(metrics.totalSec / metrics.daysCount)) : '', 'timer-outline'],
        [t('insights.goldenHours'), metrics.peakPeriods.map(p => getPeriodSpan(p.key, t)).join(' · ') || '—',
          metrics.peakSec ? formatShortDuration(metrics.peakSec) : '', 'sunny-outline'],
      ]} /> : <View style={styles.overviewGrid}>
        {/* 专注时长 + 同进度公平对比 */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNum, { color: colors.ink }]}>
            {formatShortDuration(metrics.totalSec)}
          </Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.focusDuration')}
          </Text>
          <Text
            style={[
              styles.overviewSubLabel,
              metrics.growthRate > 0
                ? { color: colors.primary }
                : metrics.growthRate < 0
                ? { color: colors.danger }
                : { color: colors.ink3 },
            ]}
          >
            {range === 'all' ? '—' : !metrics.canCompare
              ? t('insights_noBase')
              : metrics.growthRate > 0
              ? t('insights.vsPrevUp', { pct: metrics.growthRate })
              : metrics.growthRate < 0
              ? t('insights.vsPrevDown', { pct: Math.abs(metrics.growthRate) })
              : t('insights.vsPrevFlat')}
          </Text>
        </View>

        {/* 番茄数（只计完整，副标含提前结束） */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNum, { color: colors.ink }]}>
            {metrics.pomodoroCount}
          </Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.pomodoroCount')}
          </Text>
          <Text style={[styles.overviewSubLabel, { color: colors.ink3 }]}>
            {metrics.partialCount > 0
              ? t('insights.partialSummary', { n: metrics.partialCount })
              : t('insights.catCountUnit', { n: metrics.pomodoroCount })}
          </Text>
        </View>

        {/* 最长单次 */}
        <View style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.overviewNum, { color: colors.ink }]}>
            {metrics.longestSec > 0 ? `${Math.round(metrics.longestSec / 60)}m` : '0m'}
          </Text>
          <Text style={[styles.overviewLabel, { color: colors.ink2 }]}>
            {t('insights.longestSession')}
          </Text>
          <Text style={[styles.overviewSubLabel, { color: colors.ink3 }]}>
            {metrics.daysCount > 0
              ? `${t('insights.dailyAvg')} ${Math.round(metrics.totalSec / metrics.daysCount / 60)}m`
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
                  {t('insights.calendarHeatmap')}
                </Text>
                <Text style={[styles.chartSub, { color: colors.ink3 }]}>
                  {t('insights.unitMinutes')}
                </Text>
              </View>
              <CalendarHeatmap
                data={monthHeatmapData}
                selectedDateStr={selectedDate}
                onSelectDay={(day) => {
                  setSelectedDate(prev => prev === day.dateStr ? null : day.dateStr);
                }}
                type="focus"
              />
            </View>
          ) : (
            // 今天 3 小时段 / 本周天 / 全部柱状图
            <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  {t('insights.trendTitle')}
                </Text>
                <Text style={[styles.chartSub, { color: colors.ink3 }]}>
                  {t('insights.unitMinutes')}
                </Text>
              </View>

              <TrendBars bars={trendBars} metric="mins" selected={selectedBarIdx} onSelect={setSelectedBarIdx} />
            </View>
          )}

          {/* 下钻明细展开 */}
          {drilldownData && (
            <ChartDrilldownList
              title={drilldownData.title}
              items={drilldownData.items}
              type="focus"
              onClose={() => {
                setSelectedBarIdx(null);
                setSelectedDate(null);
              }}
            />
          )}

          {/* ③ 分类分布 */}
          <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                {t('insights.categoryDist')}
              </Text>
              <Text style={[styles.chartSub, { color: colors.ink3 }]}>
                {t('insights.rangeTotalPomodoros', { n: metrics.pomodoroCount })}
              </Text>
            </View>

            {colors.apple && <View style={{ flexDirection: 'row', height: 10, gap: 2, borderRadius: radius.full, overflow: 'hidden' }}>
              {metrics.categories.filter(cat => cat.sec > 0).map(cat => (
                <View key={cat.key} style={{ flex: cat.sec, backgroundColor: cat.color || colors.primary }} />
              ))}
            </View>}
            <View style={styles.catDistList}>
              {(metrics.categories || []).map((cat) => {
                const isExpanded = !!expandedCats[cat.key];
                return (
                  <View key={cat.key} style={styles.catDistItem}>
                    <Touch
                      accessibilityRole="button" accessibilityState={{ expanded: isExpanded }} style={styles.catDistHeader}
                      onPress={() => toggleCatExpand(cat.key)}
                      activeOpacity={0.7}
                    >
                      {colors.apple && <View style={{ width: 8, height: 8, borderRadius: radius.full, backgroundColor: cat.color || colors.primary }} />}
                      <Text style={[styles.catDistName, { color: colors.ink }]} numberOfLines={1}>
                        {getCatDisplayName(cat, t)}
                      </Text>
                      <View style={styles.catDistRight}>
                        <Text style={[styles.catDistCount, { color: colors.ink3 }]}>
                          {t('insights.catCountUnit', { n: cat.count })}
                        </Text>
                        <Text style={[styles.catDistDur, { color: colors.ink }]}>
                          {formatShortDuration(cat.sec)}
                        </Text>
                        <Text style={[styles.catDistPct, { color: colors.ink3 }]}>
                          {cat.percent}%
                        </Text>
                        <Ionicons
                          name={isExpanded ? 'chevron-up' : 'chevron-down'}
                          size={15}
                          color={colors.ink3}
                        />
                      </View>
                    </Touch>

                    {/* 进度条 */}
                    {!colors.apple && <View style={[styles.catProgressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}>
                      <View
                        style={[
                          styles.catProgressBarFill,
                          { width: `${Math.max(cat.percent, 3)}%`, backgroundColor: cat.color || colors.primary },
                        ]}
                      />
                    </View>}

                    {/* 展开的 Top 5 任务 */}
                    {isExpanded && cat.topTasks && cat.topTasks.length > 0 && (
                      <View style={[styles.catTasksBox, { backgroundColor: colors.chip }]}>
                        <Text style={[styles.catTasksTitle, { color: colors.ink3 }]}>
                          {t('insights.topTasks')}
                        </Text>
                        {cat.topTasks.map((task, tIdx) => (
                          <Touch
                            key={tIdx}
                            style={styles.catTaskRow}
                            onPress={() => onRenameTask && onRenameTask(task.name)}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.catTaskName, { color: colors.ink }]} numberOfLines={1}>
                              • {getTaskDisplayName(task.name, t)}
                            </Text>
                            <Text style={[styles.catTaskDur, { color: colors.ink2 }]}>
                              {formatShortDuration(task.sec)}
                            </Text>
                          </Touch>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            <Text style={[styles.distNote, { color: colors.ink3 }]}>
              {t('insights.distNote')}
            </Text>
          </View>

          {/* ④ 专注习惯 (黄金时段) */}
          <View style={[styles.card, colors.apple ? colors.panel : { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                {t('insights.habitTitle')}
              </Text>
            </View>

            <Text style={[styles.habitSubTitle, { color: colors.ink2 }]}>
              {t('insights.goldenHours')}
            </Text>
            <View style={styles.goldenList}>
              {(metrics.periods || []).map((p) => {
                const isPeak = p.sec === metrics.peakSec && p.sec > 0;
                const maxSec = metrics.peakSec || 1;
                const pct = p.sec > 0 ? Math.max(8, Math.round((p.sec / maxSec) * 100)) : 0;

                return (
                  <View key={p.key} style={styles.goldenRow}>
                    <View style={styles.goldenLeftCol}>
                      <Text style={[styles.goldenPeriodName, { color: isPeak ? colors.primary : colors.ink }, isPeak && { fontWeight: '700' }]}>
                        {getPeriodLabel(p.key, t)}{isPeak ? ` ${t('insights.peakTag')}` : ''}
                      </Text>
                      <Text style={[styles.goldenSpan, { color: colors.ink3 }]}>{getPeriodSpan(p.key, t)}</Text>
                    </View>
                    <View style={[styles.goldenBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}>
                      {p.sec > 0 && (
                        <View
                          style={[
                            styles.goldenBarFill,
                            { width: `${pct}%`, backgroundColor: isPeak ? colors.primary : colors.ink3 },
                          ]}
                        />
                      )}
                    </View>
                    <Text style={[styles.goldenDur, { color: isPeak ? colors.primary : colors.ink }, isPeak && { fontWeight: '700' }]}>
                      {formatShortDuration(p.sec)}
                    </Text>
                  </View>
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
  summaryCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
    ...shadow.sm,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryHeadText: {
    fontSize: 12,
    fontWeight: '700',
  },
  summaryBodyText: {
    fontSize: 13,
    lineHeight: 19,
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
  catDistList: {
    gap: 10,
  },
  catDistItem: {
    gap: 6,
  },
  catDistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catDistName: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  catDistRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catDistCount: {
    fontSize: 11,
  },
  catDistDur: {
    fontSize: 12,
    fontWeight: '600',
  },
  catDistPct: {
    fontSize: 11,
    width: 32,
    textAlign: 'right',
  },
  catProgressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  catProgressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  catTasksBox: {
    padding: 10,
    borderRadius: radius.md,
    marginTop: 4,
    gap: 6,
  },
  catTasksTitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  catTaskRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  catTaskName: {
    fontSize: 12,
    flex: 1,
    marginRight: 8,
  },
  catTaskDur: {
    fontSize: 12,
  },
  distNote: {
    fontSize: 11,
    marginTop: 4,
  },
  habitSubTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  goldenList: {
    gap: 8,
  },
  goldenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  goldenLeftCol: {
    width: 78,
  },
  goldenPeriodName: {
    fontSize: 12,
  },
  goldenSpan: {
    fontSize: 10,
  },
  goldenBarTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  goldenBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  goldenDur: {
    fontSize: 11,
    width: 48,
    textAlign: 'right',
  },
});
