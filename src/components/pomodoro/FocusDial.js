// @ts-check
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { dialInk, motion, radius } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';
import { Touch } from '../Surface';

const circumference = 2 * Math.PI * 104;
const ticks = Array.from({ length: 60 }, (_, i) => {
  const major = i % 5 === 0;
  return <Line key={i} x1={131} x2={131} y1={major ? 8 : 11} y2={major ? 16 : 14.5}
    stroke="currentColor" strokeLinecap="round" strokeWidth={major ? 1.5 : 1}
    strokeOpacity={major ? 0.24 : 0.08} transform={'rotate(' + i * 6 + ' 131 131)'} />;
});

/** @param {{ ratio?: number, paused?: boolean, editHint?: string, time: string, label: string, goal: string, color: string, onEdit?: () => void, breathe?: boolean, compact?: boolean }} props */
export default function FocusDial({ ratio, time, label, goal, color, paused = false, editHint, onEdit = undefined, compact = false, breathe = false }) {
  const { colors, reduced, isDark } = useTheme();
  const ink = dialInk(color, isDark);
  const { width, height = 800, fontScale = 1 } = useWindowDimensions();
  const baseSize = compact || height < 740 ? 228 : Math.min(256, Math.round(height * 0.3));
  const size = Math.min(width - 40, Math.round(baseSize * Math.max(1, Math.min(1.12, fontScale))));
  const idle = ratio == null;
  const progress = Math.min(1, Math.max(0, ratio ?? 0));
  const angle = progress * 2 * Math.PI;
  const pulse = useSharedValue(0);
  const intensity = useSharedValue(reduced || idle ? 1 : 0);
  React.useEffect(() => {
    if (reduced || idle) {
      intensity.value = 1;
      pulse.value = 0;
      return;
    }
    intensity.value = withTiming(paused ? 0.32 : 1, { duration: motion.duration * 2 });
    pulse.value = breathe
      ? withRepeat(withTiming(1, { duration: motion.breathe }), -1, true)
      : withTiming(0, { duration: motion.duration });
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(intensity);
    };
  }, [breathe, paused, reduced, idle, pulse, intensity]);
  const glow = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pulse.value * 0.08 }],
    opacity: intensity.value * (1 - pulse.value * 0.24),
  }));
  const Center = onEdit ? Touch : View;
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ position: 'absolute', width: '79%', height: '79%',
        borderRadius: radius.full, backgroundColor: colors.card }} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
        <Svg width="100%" height="100%">
          <Defs><RadialGradient id="halo" cx="50%" cy="50%" r="50%">
            <Stop offset="0.58" stopColor={color} stopOpacity={0} />
            <Stop offset="0.81" stopColor={color} stopOpacity={idle ? 0.12 : 0.17} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient></Defs>
          <Circle cx="50%" cy="50%" r="49%" fill="url(#halo)" />
        </Svg>
      </Animated.View>
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 262 262" color={colors.textPrimary}>
        <Defs><LinearGradient id="arc" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0" stopColor={ink} /><Stop offset="1" stopColor={color === colors.accent ? colors.accent : colors.primary2} />
        </LinearGradient></Defs>
        {ticks}
        {idle ? (
          <Circle cx={131} cy={131} r={104} stroke={ink} strokeWidth={2} fill="none" />
        ) : (
          <>
            <Circle cx={131} cy={131} r={104} stroke={colors.textPrimary} strokeOpacity={0.06} strokeWidth={8.5} fill="none" />
            <Circle cx={131} cy={131} r={104} stroke="url(#arc)" strokeWidth={8.5} strokeLinecap="round"
              strokeDasharray={[circumference, circumference]} strokeDashoffset={circumference * (1 - progress)}
              transform="rotate(-90 131 131)" fill="none" />
            <Circle cx={131 + 104 * Math.sin(angle)} cy={131 - 104 * Math.cos(angle)}
              r={5.8} fill={colors.card} stroke={ink} strokeWidth={3.2} />
          </>
        )}
      </Svg>
      <Center accessible accessibilityLiveRegion="none" accessibilityHint={editHint} accessibilityLabel={[label, time, goal].join(', ')}
        accessibilityRole={onEdit ? 'button' : 'text'} onPress={onEdit}
        style={{ alignItems: 'center', width: '76%', gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 7, height: 7, borderRadius: radius.full, backgroundColor: ink }} />
          <Text numberOfLines={1} style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 12.5, flexShrink: 1 }}>{label}</Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'], color: colors.textPrimary,
          fontSize: compact ? 50 : 56, letterSpacing: -1.8, fontWeight: '500', includeFontPadding: false }}>{time}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.textSecondary, maxWidth: '94%', fontSize: 13, fontVariant: ['tabular-nums'] }}>{goal}</Text>
      </Center>
    </View>
  );
}
