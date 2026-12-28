import { Touch } from '../Surface';
import Bento, { MetricRows } from './Bento';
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
import CalendarHeatmap from './CalendarHeatmap';
import ChartDrilldownList from './ChartDrilldownList';
import { radius, typography } from '../../theme';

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

function getTaskDisplayName(taskName, t) {
  if (isUnnamedFocus(taskName)) {
    return t('home.unnamedFocus');
  }
  return taskName;
}

export default function FocusInsights({
  focusSessions = [],
  range = 'week',
  numbers,
  shownCharts,
  now,
  emptyState,
  onRenameTask,
}) {
  const { colors } = useTheme();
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
      count: metrics.completedPomodoros || 0,
      duration: formatShortDuration(metrics.totalDurationSec || 0),
    });
    if (peakStr) {
      s += t('insights.summaryPeak', { peak: peakStr });
    }
    if (topCat && topCat.count > 0 && topCat.sec > (secondCat?.sec || 0)) {
      s += t('insights.summaryCategory', { category: t(topCat.i18nKey) });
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
      <Bento numbers={numbers} amounts={hasData ? [metrics.totalDurationSec, metrics.completedPomodoros, metrics.maxSessionSec] : []} items={[
        [t('insights.focusDuration'), formatShortDuration(metrics.totalDurationSec), range === 'all' ? '' : !metrics.canCompare
          ? t('insights_noBase') : metrics.growthRate === 0 ? t('insights.vsPrevFlat')
          : t(metrics.growthRate > 0 ? 'insights.vsPrevUp' : 'insights.vsPrevDown', { pct: Math.abs(metrics.growthRate) }), 'time-outline'],
        [t('insights.pomodoroCount'), metrics.completedPomodoros, metrics.partialCount ? t('insights.partialSummary', { n: metrics.partialCount }) : '', 'flame-outline'],
        [t('insights.longestSession'), formatShortDuration(metrics.maxSessionSec), '', 'timer-outline'],
      ]} />

      {!!metrics.countUpCount && <Text style={{color:colors.textSecondary}}>{t('today_up')} × {metrics.countUpCount}</Text>}
      {!hasData && emptyState}
      {hasData && (
        <>
          {/* ② 趋势图表区 */}
          {range === 'month' ? (
            // 月视图：7列 × 5~6行 日历热力图
            <View>
              <View style={styles.chartHeader}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  {t('insights.calendarHeatmap')}
                </Text>
                <Text style={[styles.chartSub, { color: colors.textSecondary }]}>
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
            <View style={[styles.card, colors.panel]}>
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  {t('insights.trendTitle')}
                </Text>
                <Text style={[styles.chartSub, { color: colors.textSecondary }]}>
                  {t('insights.unitMinutes')}
                </Text>
              </View>

              <TrendBars shownCharts={shownCharts} bars={trendBars} metric="mins" selected={selectedBarIdx} onSelect={setSelectedBarIdx} />
            </View>
          )}

          {/* 下钻明细展开 */}
          {drilldownData && (
            <ChartDrilldownList
              selection={selectedDate ?? selectedBarIdx}
              title={drilldownData.title}
              items={drilldownData.items}
              type="focus"
              onClose={() => {
                setSelectedBarIdx(null);
                setSelectedDate(null);
              }}
            />
          )}

          <MetricRows rows={[
            [t('insights.goldenHours'), metrics.peakPeriods.map(p => getPeriodSpan(p.key, t)).join(' · ') || '—',
              metrics.peakSec ? formatShortDuration(metrics.peakSec) : ''],
            [t('insights.dailyAvg'), metrics.daysCount ? formatShortDuration(metrics.dailyAvgSec) : '—'],
          ]} />

          {summaryText && (
            <View style={[styles.summaryCard, { backgroundColor: colors.primaryTint }]}>
              <View style={styles.summaryHead}>
                <Ionicons name="sparkles" size={16} color={colors.primaryStrong} />
                <Text style={[styles.summaryHeadText, { color: colors.primaryStrong }]}>
                  {t('insights.summaryPrefix')}
                </Text>
              </View>
              <Text style={[styles.summaryBodyText, { color: colors.textPrimary }]}>{summaryText}</Text>
            </View>
          )}

          {/* ③ 分类分布 */}
          <View style={[styles.card, colors.panel]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {t('insights.categoryDist')}
              </Text>
              <Text style={[styles.chartSub, { color: colors.textSecondary }]}>
                {t('insights.rangeTotalPomodoros', { n: metrics.completedPomodoros })}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', height: 10, gap: 2, borderRadius: radius.full, overflow: 'hidden' }}>
              {metrics.categories.filter(cat => cat.sec > 0).map(cat => (
                <View key={cat.key} style={{ flex: cat.sec, backgroundColor: cat.color || colors.primary }} />
              ))}
            </View>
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
                      <View style={{ width: 8, height: 8, borderRadius: radius.full, backgroundColor: cat.color || colors.primary }} />
                      <Text style={[styles.catDistName, { color: colors.textPrimary }]}>
                        {t(cat.i18nKey)}
                      </Text>
                      <View style={styles.catDistRight}>
                        <Text style={[styles.catDistCount, { color: colors.textSecondary }]}>
                          {t('insights.catCountUnit', { n: cat.count })}
                        </Text>
                        <Text style={[styles.catDistDur, { color: colors.textPrimary }]}>
                          {formatShortDuration(cat.sec)}
                        </Text>
                        <Text style={[styles.catDistPct, { color: colors.textSecondary }]}>
                          {cat.percent}%
                        </Text>
                        <Ionicons
                          name={isExpanded ? 'chevron-up' : 'chevron-down'}
                          size={15}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Touch>

                    {/* 展开的 Top 5 任务 */}
                    {isExpanded && cat.topTasks && cat.topTasks.length > 0 && (
                      <View style={[styles.catTasksBox, { backgroundColor: colors.surfaceSecondary }]}>
                        <Text style={[styles.catTasksTitle, { color: colors.textSecondary }]}>
                          {t('insights.topTasks')}
                        </Text>
                        {cat.topTasks.map((task, tIdx) => (
                          <Touch
                            key={tIdx}
                            accessibilityLabel={[t('insights_batchTitle'), getTaskDisplayName(task.name, t), formatShortDuration(task.sec)].join(', ')}
                            style={styles.catTaskRow}
                            onPress={() => onRenameTask && onRenameTask(task.name)}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.catTaskName, { color: colors.textPrimary }]}>
                              {getTaskDisplayName(task.name, t)}
                            </Text>
                            <Text style={[styles.catTaskDur, { color: colors.textSecondary }]}>
                              {formatShortDuration(task.sec)}
                            </Text>
                            <Ionicons name="create-outline" color={colors.primaryStrong} size={16} />
                          </Touch>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            <Text style={[styles.distNote, { color: colors.textSecondary }]}>
              {t('insights.distNote')}
            </Text>
          </View>

          {/* ④ 专注习惯 (黄金时段) */}
          <View style={[styles.card, colors.panel]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {t('insights.habitTitle')}
              </Text>
            </View>

            <Text style={[styles.habitSubTitle, { color: colors.textSecondary }]}>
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
                      <Text style={[styles.goldenPeriodName, { color: isPeak ? colors.primary : colors.textPrimary }, isPeak && { fontWeight: '600' }]}>
                        {getPeriodLabel(p.key, t)}{isPeak ? ` ${t('insights.peakTag')}` : ''}
                      </Text>
                      <Text style={[styles.goldenSpan, { color: colors.textSecondary }]}>{getPeriodSpan(p.key, t)}</Text>
                    </View>
                    <View style={[styles.goldenBarTrack, { backgroundColor: colors.track }]}>
                      {p.sec > 0 && (
                        <View
                          style={[
                            styles.goldenBarFill,
                            { width: `${pct}%`, backgroundColor: isPeak ? colors.primary : colors.textSecondary },
                          ]}
                        />
                      )}
                    </View>
                    <Text style={[styles.goldenDur, { color: isPeak ? colors.primary : colors.textPrimary }, isPeak && { fontWeight: '600' }]}>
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
    gap: 16,
  },
  summaryCard: {
    padding: 15,
    borderRadius: 18,
    gap: 6,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryHeadText: {
    ...typography.label,
  },
  summaryBodyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  card: {
    padding: 17,
    borderRadius: 20,
    gap: 14,
  },
  cardHeader: {
    flexWrap: 'wrap',
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chartHeader: {
    flexWrap: 'wrap',
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 4,
  },
  sectionTitle: {
    flexShrink: 1,
    ...typography.section,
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
    minHeight: 48,
    flexWrap: 'wrap',
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catDistName: {
    minWidth: 96,
    fontSize: 13,
    fontWeight: '500',
    flexGrow: 1,
    flexShrink: 1,
  },
  catDistRight: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catDistCount: {
    fontSize: 11,
  },
  catDistDur: {
    ...typography.label,
  },
  catDistPct: {
    fontSize: 11,
    minWidth: 32,
    textAlign: 'right',
  },
  catTasksBox: {
    padding: 10,
    borderRadius: radius.md,
    marginTop: 4,
    gap: 6,
  },
  catTasksTitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  catTaskRow: {
    minHeight: 48, gap: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  catTaskName: {
    fontSize: 12,
    flex: 1,
  },
  catTaskDur: {
    maxWidth: '45%',
    fontSize: 12,
  },
  distNote: {
    fontSize: 11,
    marginTop: 4,
  },
  habitSubTitle: {
    ...typography.label,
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
    width: '40%',
  },
  goldenPeriodName: {
    fontSize: 12,
  },
  goldenSpan: {
    fontSize: 11,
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
