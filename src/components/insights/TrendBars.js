import { Gradient, Touch } from '../Surface';
import React, { useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export default function TrendBars({ bars, metric, selected, onSelect }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const scroll = useRef(null);
  // Keep the most recent data visible even when the viewport fits only a few columns.
  const latest = bars.reduce((last, bar, i) => bar[metric] > 0 ? i : last, -1);
  const current = bars[selected];
  const minutes = metric === 'mins';
  const max = Math.max(minutes ? 60 : 5, ...bars.map(bar => bar[metric]));
  const chart = (
    <ScrollView ref={scroll} horizontal contentContainerStyle={styles.row}>
      {bars.map((bar, index) => {
        const value = bar[metric];
        const active = selected === index;
        const color = bar.isToday || active ? colors.primary : colors.textSecondary;
        const label = minutes ? value + ' ' + t('common.minutes') : t('insights.recordsCount', { n: value });
        return (
          <Touch
            key={bar.startTs ?? index}
            onLayout={index === latest ? event => {
              const { x, width } = event.nativeEvent.layout;
              scroll.current?.scrollTo({ x: Math.max(0, x - 2 * width), animated: false });
            } : undefined}
            accessibilityRole="button"
            accessibilityLabel={bar.label + ', ' + label}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(active ? null : index)}
            style={[styles.column, active && { backgroundColor: colors.primaryTint }]}
          >
            {value > 0 && <Text style={[styles.text, { color }]}>{value}</Text>}
            <View style={[styles.track, { width: 26, height: 104 }, { backgroundColor: colors.surfaceSecondary }]}>
              {value > 0 ? (
                <View style={[styles.fill, {
                  backgroundColor: bar.isToday || active ? colors.primary : colors.success,
                  height: Math.max(minutes ? 12 : 15, value / max * 100) + '%',
                }, { opacity: active || selected == null ? 1 : 0.65 }]}>
                  <Gradient stops={[colors.blue, colors.primary2]} rounded={7} />
                </View>
              ) : <View style={[styles.dot, { backgroundColor: color }]} />}
            </View>
            <Text style={[styles.text, { color }, active && styles.selected]}>{bar.label}</Text>
          </Touch>
        );
      })}
    </ScrollView>
  );
  return <View>
    {current && <Text accessibilityLiveRegion="polite" style={{ backgroundColor: colors.primaryTint, color: colors.primaryStrong,
      alignSelf: 'flex-end', padding: 8, borderRadius: 12, fontWeight: '600' }}>
      {current.label} · {minutes ? current.mins + ' ' + t('common.minutes') : t('insights.recordsCount', { n: current.count })}
    </Text>}
    {chart}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexGrow: 1, alignItems: 'stretch' },
  column: { minWidth: 48, minHeight: 48, flexGrow: 1, alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 6, gap: 5, borderRadius: 12 },
  text: { fontSize: 12, paddingHorizontal: 3 },
  selected: { fontWeight: '600', textDecorationLine: 'underline' },
  track: { height: 85, width: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'flex-end' },
  fill: { width: '100%', borderRadius: 7 },
  dot: { width: 4, height: 4, borderRadius: 2, marginBottom: 4 },
});
