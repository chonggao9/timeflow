import { Gradient, Touch } from '../Surface';
import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export function barScale(elapsed, index, reduced) {
  'worklet';
  if (reduced) return 1;
  const progress = Math.max(0, Math.min(1, (elapsed - Math.min(index * 24, 144)) / 400));
  return 1 - (1 - progress) ** 3;
}

function BarFill({ elapsed, index, reduced, height, stops }) {
  const growth = useAnimatedStyle(() => ({
    transform: [{ scaleY: barScale(elapsed.value, index, reduced) }],
  }));
  return (
    <Animated.View style={[styles.fill, { height }, growth]}>
      <Gradient stops={stops} rounded={9} />
    </Animated.View>
  );
}

export default function TrendBars({ shownCharts, bars, metric, selected, onSelect }) {
  const { colors, reduced } = useTheme();
  const { t } = useI18n();
  const scroll = useRef(null);
  // Keep the most recent data visible even when the viewport fits only a few columns.
  const latest = bars.reduce((last, bar, i) => bar[metric] > 0 ? i : last, -1);
  const current = bars[selected];
  const minutes = metric === 'mins';
  const accent = minutes ? colors.primary : colors.travel;
  const ink = minutes ? colors.primaryStrong : colors.travel;
  const tint = minutes ? colors.primaryTint : colors.travelTint;
  const stops = minutes ? [colors.primary2, colors.blue] : [colors.accent, colors.travel];
  // The parent keys this chart by range. Selection and snapshot refresh share its clock.
  const elapsed = useSharedValue(reduced || shownCharts.has(metric) ? 544 : 0);
  useLayoutEffect(() => {
    if (reduced || shownCharts.has(metric)) {
      elapsed.value = 544;
    } else {
      elapsed.value = 0;
      elapsed.value = withTiming(544, { duration: 544, easing: Easing.linear });
    }
    shownCharts.add(metric);
  }, [elapsed, reduced, shownCharts, metric]);
  const max = Math.max(minutes ? 60 : 5, ...bars.map(bar => bar[metric]));
  const centers = useRef([]);
  const lastScroll = useRef(null);
  const anchor = useSharedValue(0);
  const offset = useSharedValue(0);
  const viewport = useSharedValue(0);
  const bubble = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(event => { offset.value = event.contentOffset.x; });
  const position = useAnimatedStyle(() => {
    const x = anchor.value - offset.value;
    const left = Math.max(0, Math.min(x - bubble.value / 2, viewport.value - bubble.value));
    return { opacity: bubble.value && x >= 0 && x <= viewport.value ? 1 : 0, transform: [{ translateX: left }] };
  });
  const describe = bar => bar.label + ' · ' + (minutes ? bar.mins + ' ' + t('common.minutes')
    : t('insights.recordsCount', { n: bar.count }));
  const longest = bars.map(describe).reduce((a, b) => a.length >= b.length ? a : b, '');
  const chart = (
    <Animated.ScrollView ref={scroll} horizontal onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={styles.row}>
      {bars.map((bar, index) => {
        const value = bar[metric];
        const active = selected === index;
        const color = bar.isToday || active ? accent : colors.textSecondary;
        const label = minutes ? value + ' ' + t('common.minutes') : t('insights.recordsCount', { n: value });
        return (
          <Touch
            key={bar.startTs ?? index}
            onLayout={event => {
              const { x, width } = event.nativeEvent.layout;
              centers.current[index] = x + width / 2;
              if (active) anchor.value = centers.current[index];
              if (index === latest && lastScroll.current !== latest) {
                lastScroll.current = latest;
                scroll.current?.scrollTo({ x: Math.max(0, x - 2 * width), animated: false });
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={bar.label + ', ' + label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              const center = centers.current[index];
              if (center != null) anchor.value = current && !reduced ? withTiming(center, { duration: 160 }) : center;
              onSelect(active ? null : index);
            }}
            style={[styles.column, { borderColor: active ? accent : 'transparent' }, active && { backgroundColor: tint }]}
          >
            {value > 0 && <Text style={[styles.text, { color }]}>{value}</Text>}
            <View style={[styles.track, { backgroundColor: colors.surfaceSecondary }]}>
              {value > 0 ? (
                <BarFill elapsed={elapsed} index={index} reduced={reduced}
                  stops={active ? [accent, ink] : stops}
                  height={Math.max(minutes ? 12 : 15, value / max * 100) + '%'} />
              ) : <View style={[styles.dot, { backgroundColor: color }]} />}
            </View>
            <Text style={[styles.text, { color }, active && styles.selected]}>{bar.label}</Text>
            <View style={[styles.today, { backgroundColor: bar.isToday ? accent : 'transparent' }]} />
          </Touch>
        );
      })}
    </Animated.ScrollView>
  );
  return <View onLayout={e => { viewport.value = e.nativeEvent.layout.width; }}>
    <View pointerEvents="none" style={{ marginBottom: 4 }}>
      <Text accessible={false} importantForAccessibility="no" style={[styles.caption, { opacity: 0 }]}>{longest}</Text>
      {current && <Animated.View
        onLayout={e => { bubble.value = e.nativeEvent.layout.width; }}
        style={[styles.bubble, { backgroundColor: tint }, position]}>
        <Animated.Text entering={reduced ? undefined : FadeIn.duration(180)} accessibilityLiveRegion="polite"
          style={[styles.caption, { color: ink }]}>{describe(current)}</Animated.Text>
      </Animated.View>}
    </View>
    {chart}
  </View>;
}

const styles = StyleSheet.create({
  caption: { fontSize: 12, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 5 },
  bubble: { position: 'absolute', bottom: 0, maxWidth: '100%', borderRadius: 12 },
  row: { flexGrow: 1, alignItems: 'stretch' },
  column: { borderWidth: 1.5, minWidth: 48, minHeight: 48, flexGrow: 1, alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 6, gap: 5, borderRadius: 12 },
  text: { fontSize: 12, paddingHorizontal: 3 },
  selected: { fontWeight: '600', textDecorationLine: 'underline' },
  track: { height: 112, width: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'flex-end' },
  fill: { width: '100%', transformOrigin: 'bottom' },
  today: { width: 12, height: 3, borderRadius: 2 },
  dot: { width: 4, height: 4, borderRadius: 2, marginBottom: 4 },
});
