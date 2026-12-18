// @ts-check
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { motion, radius } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';
import { Touch } from '../Surface';

const circumference = 2 * Math.PI * 104;
const ticks = Array.from({ length: 60 }, (_, i) => {
  const major = i % 5 === 0;
  return <Line key={i} x1={131} x2={131} y1={major ? 8 : 11} y2={major ? 18 : 16}
    stroke="currentColor" strokeLinecap="round" strokeWidth={major ? 1.8 : 1.1}
    strokeOpacity={major ? 0.34 : 0.14} transform={'rotate(' + i * 6 + ' 131 131)'} />;
});

/** @param {{ ratio: number, time: string, label: string, goal: string, color: string, onEdit?: () => void, breathe?: boolean, compact?: boolean }} props */
export default function FocusDial({ ratio, time, label, goal, color, onEdit = undefined, compact = false, breathe = false }) {
  const { colors } = useTheme();
  const { width, height = 800, fontScale = 1 } = useWindowDimensions();
  const baseSize = compact || height < 750 ? 216 : Math.min(242, Math.round(height * 0.285));
  const size = Math.min(width - 48, Math.round(baseSize * Math.max(1, Math.min(1.12, fontScale))));
  const progress = Math.min(1, Math.max(0, ratio));
  const angle = progress * 2 * Math.PI;
  const pulse = useSharedValue(0);
  React.useEffect(() => {
    pulse.value = breathe ? withRepeat(withTiming(1, { duration: motion.breathe }), -1, true) : 0;
    return () => cancelAnimation(pulse);
  }, [breathe, pulse]);
  const glow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.value * 0.1 }], opacity: 1 - pulse.value * 0.28 }));
  const Center = onEdit ? Touch : View;
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
        <Svg width="100%" height="100%">
          <Defs><RadialGradient id="halo" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.23} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient></Defs>
          <Circle cx="50%" cy="50%" r="49%" fill="url(#halo)" />
        </Svg>
      </Animated.View>
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 262 262" color={colors.textPrimary}>
        <Defs><LinearGradient id="arc" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0" stopColor={color} /><Stop offset="1" stopColor={colors.primary2} />
        </LinearGradient></Defs>
        {ticks}
        <Circle cx={131} cy={131} r={104} stroke={colors.textPrimary} strokeOpacity={0.08} strokeWidth={10} fill="none" />
        <Circle cx={131} cy={131} r={104} stroke="url(#arc)" strokeWidth={10} strokeLinecap="round"
          strokeDasharray={[circumference, circumference]} strokeDashoffset={circumference * (1 - progress)}
          transform="rotate(-90 131 131)" fill="none" />
        <Circle cx={131 + 104 * Math.sin(angle)} cy={131 - 104 * Math.cos(angle)}
          r={6.5} fill={colors.white} stroke={color} strokeWidth={3.5} />
      </Svg>
      <Center accessible accessibilityLabel={[label, time, goal].join(', ')}
        accessibilityRole={onEdit ? 'button' : 'text'} onPress={onEdit}
        style={{ alignItems: 'center', width: '70%', gap: 4 }}>
        <Text numberOfLines={1} style={{ color: colors.textPrimary, backgroundColor: colors.surfaceSecondary, paddingHorizontal: 10,
          paddingVertical: 4, borderRadius: radius.full, overflow: 'hidden', fontWeight: '600', fontSize: 13 }}>{label}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'], color: colors.textPrimary,
          fontSize: compact ? 48 : 52, letterSpacing: -2.4, fontWeight: '600', includeFontPadding: false }}>{time}</Text>
        <Text numberOfLines={1} style={{ color: colors.textSecondary, maxWidth: '85%', fontSize: 13 }}>{goal}</Text>
      </Center>
    </View>
  );
}
