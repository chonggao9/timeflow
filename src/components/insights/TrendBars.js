import React, { useRef } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export default function TrendBars({ bars, metric, selected, onSelect }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const scroll = useRef(null);
  // Keep the most recent data visible even when the viewport fits only a few columns.
  const latest = bars.reduce((last, bar, i) => bar[metric] > 0 ? i : last, -1);
  const minutes = metric === 'mins';
  const max = Math.max(minutes ? 60 : 5, ...bars.map(bar => bar[metric]));
  return (
    <ScrollView ref={scroll} horizontal contentContainerStyle={styles.row}>
      {bars.map((bar, index) => {
        const value = bar[metric];
        const active = selected === index;
        const color = bar.isToday || active ? colors.primary : colors.ink2;
        const label = minutes ? value + ' ' + t('common.minutes') : t('insights.recordsCount', { n: value });
        return (
          <TouchableOpacity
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
            <View style={[styles.track, { backgroundColor: colors.chip }]}>
              {value > 0 ? (
                <View style={[styles.fill, {
                  backgroundColor: bar.isToday || active ? colors.primary : colors.ok,
                  height: Math.max(minutes ? 12 : 15, value / max * 100) + '%',
                }]} />
              ) : <View style={[styles.dot, { backgroundColor: color }]} />}
            </View>
            <Text style={[styles.text, { color }, active && styles.selected]}>{bar.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 1, alignItems: 'stretch' },
  column: { minWidth: 48, minHeight: 48, flexGrow: 1, alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 6, gap: 5, borderRadius: 12 },
  text: { fontSize: 12, paddingHorizontal: 3 },
  selected: { fontWeight: '700', textDecorationLine: 'underline' },
  track: { height: 85, width: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'flex-end' },
  fill: { width: '100%', borderRadius: 7 },
  dot: { width: 4, height: 4, borderRadius: 2, marginBottom: 4 },
});
