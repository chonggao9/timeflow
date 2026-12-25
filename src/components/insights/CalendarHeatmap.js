import { Touch } from '../Surface';
import React from 'react';
import { View, ScrollView, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { radius } from '../../theme';

export default function CalendarHeatmap({
  data,               // { days: [ [ { dateStr, dayOfMonth, isCurrentMonth, isToday, level, value, records } ] ], maxVal }
  selectedDateStr,    // string 'YYYY-MM-DD' | null
  onSelectDay,        // (dayObj) => void
  type = 'focus',     // 'focus' (分钟) | 'travel' (打卡数)
}) {
  const { colors } = useTheme();
  const { t, lang } = useI18n();

  const travel = type === 'travel';
  const heat = travel ? colors.travelHeat : colors.heat;
  const ink = travel ? colors.travel : colors.primaryStrong;
  const daysGrid = data?.rows || [];
  if (daysGrid.length === 0) {
    return null;
  }

  const selected = daysGrid.flat().find(day => day.dateStr === selectedDateStr);
  const describe = day => type === 'focus' ? day.value + ' ' + t('common.minutes')
    : t('insights.recordsCount', { n: day.value });
  const weekHeaders = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: 'narrow' }));

  // 根据 level 和主题色计算格子背景
  const getCellBg = (level, isCurrentMonth) => {
    return isCurrentMonth ? heat[level] : colors.background;
  };

  const getCellTextColor = (level, isCurrentMonth, isSelected) => {
    if (isSelected) return colors.onPrimary;
    if (!isCurrentMonth) return colors.textSecondary;
    if (level >= 3) return colors.onPrimary;
    return colors.textPrimary;
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.hairline }]}>
      <ScrollView horizontal contentContainerStyle={styles.calendar}>
        <View style={styles.weeks}>
          {/* 星期表头 */}
          <View style={styles.headerRow}>
            {weekHeaders.map((header, idx) => (
              <View key={`header-${idx}`} style={styles.headerCell}>
                <Text style={[styles.headerText, { color: colors.textSecondary }]}>{header}</Text>
              </View>
            ))}
          </View>

          {/* 日历格子矩阵 */}
          <View style={styles.grid}>
            {daysGrid.map((week, wIdx) => (
              <View key={`week-${wIdx}`} style={styles.weekRow}>
                {week.map((day) => {
                  const isSelected = selectedDateStr === day.dateStr;
                  const bg = isSelected ? ink : getCellBg(day.level, day.isCurrentMonth);
                  const txtColor = getCellTextColor(day.level, day.isCurrentMonth, isSelected);

                  return (
                    <Touch
                      key={day.dateStr}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      cardFeedback
                      accessibilityLabel={day.dateStr + ', ' + describe(day)}
                      style={[
                        styles.dayCell, { borderRadius: radius.xs },
                        { backgroundColor: bg },
                        day.isToday && !isSelected && {
                          borderWidth: 1.5,
                          borderColor: ink,
                        },
                        isSelected && {
                          borderWidth: 2,
                          borderColor: ink,
                          elevation: 4,
                          shadowColor: ink,
                          shadowOffset: { width: 0, height: 2 },
                          shadowOpacity: 0.35,
                          shadowRadius: 4,
                        },
                      ]}
                      activeOpacity={0.7}
                      onPress={() => onSelectDay && onSelectDay(day)}
                    >
                      <Text style={[styles.dayText, { color: txtColor, fontWeight: day.isToday || isSelected ? '600' : '500' }]}>
                        {day.dayOfMonth}
                      </Text>
                      {day.isToday && <View style={[styles.today, { backgroundColor: txtColor }]} />}
                      {day.value > 0 && day.isCurrentMonth && (
                        <View
                          style={[
                            styles.dot,
                            {
                              backgroundColor: txtColor,
                            },
                          ]}
                        />
                      )}
                      {isSelected && <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
                        borderRadius: Math.max(0, radius.xs - 2), borderWidth: 2, borderColor: colors.onPrimary,
                      }]} />}
                    </Touch>
                  );
                })}
              </View>
            ))}
          </View>

        </View>
      </ScrollView>

      {selected && selected.records.length > 0 && (
        <Text accessibilityLiveRegion="polite" style={{ marginTop: 10, color: ink, fontWeight: '600' }}>
          {selected.dateStr} · {describe(selected)}
        </Text>
      )}
      {/* 底部图例 */}
      <View style={styles.legendRow}>
        <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>
          {type === 'focus' ? t('insights.heatmapMin') : t('insights.heatmapTripsMin')}
        </Text>
        <View style={styles.legendBoxes}>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <View
              key={`legend-${lvl}`}
              style={[
                styles.legendBox,
                { backgroundColor: getCellBg(lvl, true) },
              ]}
            />
          ))}
        </View>
        <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>
          {type === 'focus' ? t('insights.heatmapMax') : t('insights.heatmapTripsMax')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 0.5,
    paddingVertical: 16, paddingHorizontal: 10,
    marginVertical: 8,
  },
  calendar: { flexGrow: 1 },
  weeks: { flex: 1, minWidth: 7 * 48 + 6 * 4 },
  headerRow: {
    gap: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    fontSize: 12,
    fontWeight: '600',
  },
  grid: {
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCell: {
    flex: 1,
    minHeight: 48, paddingVertical: 8,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dayText: {
    fontSize: 12,
  },
  today: { position: 'absolute', top: 5, width: 12, height: 2, borderRadius: 1 },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    position: 'absolute',
    bottom: 3,
  },
  legendRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 12,
    paddingTop: 8,
    gap: 8,
  },
  legendBoxes: {
    flexDirection: 'row',
    gap: 4,
  },
  legendBox: {
    width: 11,
    height: 11,
    borderRadius: 2.5,
  },
  legendLabel: {
    fontSize: 11,
  },
});
