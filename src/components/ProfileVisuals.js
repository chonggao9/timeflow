import React, { useLayoutEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { createThemeColors } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import RollingValue from './insights/RollingValue';

export function IdentityArt({ children, style }) {
  const { colors, reduced } = useTheme();
  const progress = useSharedValue(reduced ? 1 : 0);
  useLayoutEffect(() => {
    progress.value = reduced ? 1 : withTiming(1, { duration: 420 });
  }, [progress, reduced]);
  const waves = useAnimatedStyle(() => ({
    opacity: progress.value, transform: [{ translateX: 22 * (1 - progress.value) }],
  }));
  const avatar = useAnimatedStyle(() => ({ opacity: 0.6 + 0.4 * progress.value }));
  return (
    <>
      <Animated.View pointerEvents="none" accessible={false}
        style={[{ position: 'absolute', right: 0, bottom: 0, width: '66%', height: '100%' }, waves]}>
        <Svg width="100%" height="100%" viewBox="0 0 240 136" preserveAspectRatio="none">
          {Array.from({ length: 11 }, (_, i) => (
            <Path key={i} d={`M0 ${142 + i * 3} C95 ${120 - i * 7} 170 ${170 + i * 4} 250 ${16 + i * 7}`}
              stroke={i < 6 ? colors.primary : colors.primary2} strokeOpacity={0.08 + i * 0.009}
              strokeWidth={1.4} fill="none" />
          ))}
        </Svg>
      </Animated.View>
      <Animated.View style={[style, avatar]}>{children}</Animated.View>
    </>
  );
}

export function Streak({ children: days, label, style, compact }) {
  const { colors } = useTheme();
  const history = useRef({ currentValues: {}, from: null });
  useLayoutEffect(() => {
    history.current.from = { ...history.current.currentValues };
    if (!days) history.current.from = null;
  }, [days]);
  const text = String(days);
  const start = label.indexOf(text);
  if (!days || start < 0) return <Text style={style}>{label}</Text>;
  const before = label.slice(0, start).trim();
  const after = label.slice(start + text.length).trim();
  return (
    <View accessible accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 4 }}>
      {!!before && <Text style={style}>{before}</Text>}
      <RollingValue key={days} history={history} label="days" amount={days} numberOfLines={1} adjustsFontSizeToFit
        style={{ fontSize: compact ? 26 : 32, lineHeight: compact ? 34 : 40, fontWeight: '700',
          color: colors.primaryStrong, fontVariant: ['tabular-nums'] }}>{text}</RollingValue>
      {!!after && <Text style={style}>{after}</Text>}
    </View>
  );
}

const light = createThemeColors(false);
const dark = createThemeColors(true);

export function AppearancePreview({ mode }) {
  return (
    <View pointerEvents="none" style={{ width: 50, height: 32, borderRadius: 7, overflow: 'hidden', flexDirection: 'row' }}>
      {(mode === 'system' ? [light, dark] : [mode === 'dark' ? dark : light]).map(palette => (
        <View key={palette.background} style={{ flex: 1, backgroundColor: palette.background, padding: 4, gap: 3 }}>
          <View style={{ width: '60%', height: 3, borderRadius: 2, backgroundColor: palette.primary }} />
          <View style={{ flex: 1, borderRadius: 3, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.hairline }} />
        </View>
      ))}
    </View>
  );
}
