import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { Gradient, Touch } from '../Surface';
import { barScale } from './TrendBars';

// Keep the clock above FlashList so recycling a cell or restoring a report cannot restart it.
export function useReviewEntrance(period, start, visible, reduced) {
  const seen = useRef({ day: false, week: false });
  const elapsed = useSharedValue(0);
  useLayoutEffect(() => {
    if (!visible) return;
    const duration = period === 'week' ? 544 : 560;
    if (reduced || seen.current[period]) {
      elapsed.value = duration;
    } else {
      elapsed.value = 0;
      const entrance = withTiming(duration, { duration, easing: Easing.linear });
      elapsed.value = seen.current.day || seen.current.week ? entrance : withDelay(120, entrance);
    }
    seen.current[period] = true;
  }, [period, start, visible, reduced, elapsed]);
  return elapsed;
}

export function eventProgress(ms, index, reduced) {
  'worklet';
  if (reduced || index >= 6) return 1;
  const t = Math.min(1, Math.max(0, (ms - index * 60) / 260));
  return 1 - (1 - t) ** 3;
}

export function TimelineEvent({ elapsed, index, last, clock, onPress, accessibilityLabel, children }) {
  const { colors, reduced } = useTheme();
  const travel = !!onPress;
  const Row = travel ? Touch : View;
  const ink = travel ? colors.travel : colors.primaryStrong;
  const tint = travel ? colors.travelTint : colors.primaryTint;
  const pressed = useSharedValue(false);
  const feedback = useAnimatedStyle(() => ({ opacity: pressed.value ? 1 : 0 }));
  const content = useAnimatedStyle(() => {
    const p = eventProgress(elapsed.value, index, reduced);
    return { opacity: p, transform: [{ translateY: 6 * (1 - p) }] };
  });
  const node = useAnimatedStyle(() => {
    const p = eventProgress(elapsed.value, index, reduced);
    return { opacity: p, transform: [{ scale: 0.85 + 0.15 * p }] };
  });
  const line = useAnimatedStyle(() => ({
    transform: [{ scaleY: eventProgress(elapsed.value, index, reduced) }],
  }));
  return (
    <Row accessible accessibilityLabel={accessibilityLabel}
      style={[s.event, { backgroundColor: colors.card }, index === 0 && s.first, last && s.last]}
      {...(travel && { cardFeedback: true, activeOpacity: 0.95, onPress,
        onPressIn: () => { pressed.value = true; }, onPressOut: () => { pressed.value = false; } })}>
      {travel && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }, feedback]} />}
      <Animated.Text style={[s.clock, { color: ink }, content]}>{clock}</Animated.Text>
      <View style={s.rail}>
        {index > 0 && <Animated.View style={[s.stem, { backgroundColor: colors.divider }, line]} />}
        <Animated.View style={[s.node, { backgroundColor: tint }, node]}>
          <Ionicons name={travel ? 'location-outline' : 'timer-outline'} size={17} color={ink} />
        </Animated.View>
        {!last && <Animated.View style={[s.tail, line]}>
          <Gradient stops={[ink, colors.divider]} />
        </Animated.View>}
      </View>
      <Animated.View style={[s.eventText, content]}>{children}</Animated.View>
    </Row>
  );
}

export function ReviewColumn({ elapsed, index, height, travel, peak, today }) {
  const { colors, reduced } = useTheme();
  const target = useSharedValue(height);
  const shade = useSharedValue(travel ? 1 : 0);
  useLayoutEffect(() => {
    target.value = reduced ? height : withTiming(height, { duration: 300 });
    shade.value = reduced ? Number(travel) : withTiming(Number(travel), { duration: 220 });
  }, [target, shade, height, travel, reduced]);
  const growth = useAnimatedStyle(() => ({
    transform: [{ scaleY: target.value / 94 * barScale(elapsed.value, index, reduced) }],
  }));
  const layer = useAnimatedStyle(() => ({ opacity: shade.value }));
  return (
    <View style={s.column} pointerEvents="none">
      <Animated.View style={[s.fill, growth]}>
        <Gradient stops={[colors.primary2, colors.blue]} rounded={6} />
        <Animated.View style={[StyleSheet.absoluteFill, layer]}>
          <Gradient stops={[colors.accent, colors.travel]} rounded={6} />
        </Animated.View>
        {peak ? <View style={[s.cap, { backgroundColor: colors.card }]} /> :
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.card, opacity: 0.24 }]} />}
      </Animated.View>
      {today && <View style={[s.today, { backgroundColor: travel ? colors.travel : colors.primaryStrong }]} />}
    </View>
  );
}

export function BasisBar({ ratio, color, animate }) {
  const { colors, reduced } = useTheme();
  const fill = useSharedValue(animate && !reduced ? 0 : 1);
  useLayoutEffect(() => {
    fill.value = reduced || !animate ? 1 : withTiming(1, { duration: 300 });
  }, [fill, reduced, animate]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value * ratio }] }));
  return (
    <View accessible={false} style={{ backgroundColor: colors.track, borderRadius: 4 }}>
      <Animated.View style={[s.basis, { backgroundColor: color }, style]} />
    </View>
  );
}

const s = StyleSheet.create({
  event: { flexDirection: 'row', gap: 9, paddingHorizontal: 12, minHeight: 68, overflow: 'hidden' },
  first: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  last: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  clock: { fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600', paddingTop: 16 },
  rail: { alignItems: 'center', paddingTop: 12 },
  stem: { position: 'absolute', top: 0, width: 2, height: 12, transformOrigin: 'top' },
  node: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tail: { width: 2, flex: 1, transformOrigin: 'top' },
  eventText: { flex: 1, paddingVertical: 14, gap: 5 },
  column: { width: 22, height: 94 },
  fill: { flex: 1, transformOrigin: 'bottom', borderRadius: 6, overflow: 'hidden' },
  cap: { height: 3, borderRadius: 2, marginHorizontal: 5, marginTop: 4 },
  today: { position: 'absolute', bottom: -5, width: 16, alignSelf: 'center', height: 3, borderRadius: 2 },
  basis: { height: 7, borderRadius: 4, transformOrigin: 'left' },
});
