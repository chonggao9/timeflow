import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Touch } from '../Surface';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export default function RoutePager({ routes, children }) {
  const { colors, reduced } = useTheme();
  const { t } = useI18n();
  const { width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const target = useRef(0);
  const page = useSharedValue(0);
  const count = routes.length;
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: -page.value * width }] }));
  const controls = useMemo(() => {
    let initial = 0, origin = 0;
    const clamp = value => Math.max(0, Math.min(count - 1, value));
    function snap(next) {
      target.current = clamp(next);
      setIndex(target.current);
      page.value = reduced || Math.abs(page.value - target.current) > 1
        ? target.current : withTiming(target.current, { duration: 280 });
    }
    const pan = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        initial = g.dx;
        const x = g.moveX - g.dx;
        return g.numberActiveTouches === 1 && x > 24 && x < screen - 24 &&
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.6 * Math.abs(g.dy);
      },
      onPanResponderGrant: () => {
        cancelAnimation(page);
        origin = page.value;
      },
      onPanResponderMove: (_, g) => {
        if (!reduced) page.value = clamp(origin - (initial + g.dx) / width);
      },
      onPanResponderRelease: (_, g) => {
        const dx = initial + g.dx;
        const change = Math.abs(dx) > 1.4 * Math.abs(g.dy) &&
          (Math.abs(dx) >= width * 0.25 || (Math.abs(dx) >= 24 && Math.sign(dx) * g.vx >= 0.55));
        snap(change ? target.current - Math.sign(dx) : target.current);
      },
      onPanResponderTerminate: () => snap(target.current),
    });
    return { handlers: pan.panHandlers, next: () => snap((target.current + 1) % count) };
  }, [width, screen, reduced, count, page]);

  if (count === 1) return children(routes[0]);
  // 只挂载当前页及相邻两页，长路线列表也保持固定渲染量。
  const first = Math.max(0, index - 1);
  return <View style={{ overflow: 'hidden' }} onLayout={e => setWidth(e.nativeEvent.layout.width)}
    {...(width ? controls.handlers : {})}>
    {!width ? children(routes[index]) : <Animated.View style={[{ flexDirection: 'row', left: first * width }, motion]}>
      {routes.slice(first, index + 2).map((route, i) => (
        <View key={first + i} style={{ width, flexShrink: 0 }}
          importantForAccessibility={first + i === index ? 'auto' : 'no-hide-descendants'}>
          {children(route)}
        </View>
      ))}
    </Animated.View>}
    <Touch onPress={controls.next} accessibilityLabel={t('insights_nextRoute') + ', ' + (index + 1) + '/' + count}
      style={{ alignSelf: 'center', minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {count <= 5 && routes.map((_, i) => <View key={i} style={{ width: index === i ? 16 : 6, height: 6,
        borderRadius: 3, backgroundColor: index === i ? colors.travel : colors.outline }} />)}
      <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary }}>{index + 1}/{count}</Text>
      <Ionicons name="swap-horizontal" size={18} color={colors.primary} />
    </Touch>
  </View>;
}
