// @ts-check
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { dialInk, motion } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';
import { Touch } from '../Surface';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const circumference = 2 * Math.PI * 120;
const ticks = Array.from({ length: 60 }, (_, i) => {
  const major = i % 5 === 0;
  return <Line key={i} x1={131} x2={131} y1={21} y2={major ? 32 : 27}
    stroke="currentColor" strokeLinecap="round" strokeWidth={major ? 1.8 : 1}
    strokeOpacity={major ? 0.6 : 0.32} transform={'rotate(' + i * 6 + ' 131 131)'} />;
});

// 一条静态路径绘制全部流线，呼吸仅改变光晕图层。
const waves = Array.from({ length: 16 }, (_, i) =>
  `M0 ${18 + 3 * i} Q90 ${100 + 2 * i} 180 ${55 + 2 * i} T360 ${18 + 4 * i}`).join(' ');

/** @param {{ ratio?: number, paused?: boolean, editHint?: string, time: string, label: string, goal: string, color: string, onEdit?: () => void, breathe?: boolean, compact?: boolean, completed?: boolean, reduceMotion?: boolean }} props */
export default function FocusDial({ ratio, time, label, goal, color, paused = false, editHint, onEdit = undefined,
  compact = false, breathe = false, completed = false, reduceMotion = false }) {
  const { colors, reduced, isDark } = useTheme();
  const still = reduced || reduceMotion;
  const ink = dialInk(color, isDark);
  const { width, height = 800, fontScale = 1 } = useWindowDimensions();
  const baseSize = compact || height < 740 ? 236 : Math.min(306, Math.round(height * 0.36));
  const size = Math.min(width - 40, Math.round(baseSize * Math.max(1, Math.min(1.12, fontScale))));
  const idle = ratio == null;
  const progress = Math.min(1, Math.max(0, ratio ?? 0));
  const pulse = useSharedValue(0);
  const intensity = useSharedValue(still || idle ? 1 : 0);
  const remaining = useSharedValue(progress);
  const previous = React.useRef(progress);
  const entered = React.useRef(false);
  const preset = idle ? time : null;
  const previousPreset = React.useRef(preset);

  React.useEffect(() => {
    // 仅加时向前延伸，正常倒计时、回前台校准都直接对齐真实余量。
    remaining.value = !still && !compact && progress > previous.current
      ? withTiming(progress, { duration: 400 }) : progress;
    previous.current = progress;
    return () => cancelAnimation(remaining);
  }, [remaining, progress, still, compact]);

  React.useEffect(() => {
    const target = paused ? 0.28 : 1;
    const duration = completed ? 600 : paused ? 300 : entered.current ? 350 : 450;
    if (idle && previousPreset.current !== preset && !still) {
      intensity.value = 0.55;
      intensity.value = withTiming(1, { duration: 220 });
    } else {
      intensity.value = still || idle ? target : withTiming(target, { duration });
    }
    previousPreset.current = preset;
    entered.current = true;
    pulse.value = !still && !paused && breathe
      ? withRepeat(withTiming(1, { duration: motion.breathe }), -1, true)
      : still || idle ? 0 : withTiming(0, { duration: 300 });
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(intensity);
    };
  }, [breathe, completed, paused, still, idle, preset, pulse, intensity]);

  const arc = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - remaining.value),
  }));
  const marker = useAnimatedProps(() => {
    const angle = remaining.value * 2 * Math.PI;
    return { cx: 131 + 120 * Math.sin(angle), cy: 131 - 120 * Math.cos(angle) };
  });
  const glow = useAnimatedStyle(() => ({
    transform: [{ scale: 0.9 + intensity.value * 0.1 + pulse.value * 0.07 }],
    opacity: intensity.value * (1 - pulse.value * 0.32),
  }));
  const finishRing = useAnimatedProps(() => ({
    r: 120 - 102 * intensity.value,
    cy: 131 - 48 * intensity.value,
    strokeOpacity: 0.65 * (1 - intensity.value),
  }));
  const seal = useAnimatedStyle(() => ({
    opacity: intensity.value,
    transform: [{ scale: 0.65 + intensity.value * 0.35 }],
  }));
  const Center = onEdit ? Touch : View;
  const waveWidth = Math.min(width, 540);
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        {!compact && (
          <Svg width={waveWidth} height={size * 0.34} viewBox="0 0 360 110" preserveAspectRatio="none"
            style={{ position: 'absolute', left: (size - waveWidth) / 2, bottom: -size * 0.06 }}>
            <Path d={waves} fill="none" stroke={ink} strokeOpacity={paused ? 0.07 : 0.18} strokeWidth={0.7} />
          </Svg>
        )}
        <Animated.View style={[{ position: 'absolute', top: '-18%', left: '-18%', width: '136%', height: '136%' }, glow]}>
          <Svg width="100%" height="100%">
            <Defs><RadialGradient id="halo" cx="50%" cy="50%" r="50%">
              <Stop offset="0.34" stopColor={color} stopOpacity={0} />
              <Stop offset="0.64" stopColor={color} stopOpacity={idle ? 0.16 : isDark ? 0.44 : 0.24} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </RadialGradient></Defs>
            <Circle cx="50%" cy="50%" r="50%" fill="url(#halo)" />
          </Svg>
        </Animated.View>
        <Svg width={size} height={size} viewBox="0 0 262 262" color={ink}>
          <Defs><LinearGradient id="arc" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0" stopColor={ink} /><Stop offset="1" stopColor={color === colors.accent ? colors.accent : colors.primary2} />
          </LinearGradient></Defs>
          <Circle cx={131} cy={131} r={97} fill={idle ? colors.card : colors.background} />
          {ticks}
          {completed && !still && (
            <AnimatedCircle cx={131} animatedProps={finishRing} stroke={ink} strokeWidth={3} fill="none" />
          )}
          {idle || completed ? (
            <Circle cx={131} cy={131} r={120} stroke={ink} strokeWidth={completed ? 4 : 2} fill="none" />
          ) : (
            <>
              <Circle cx={131} cy={131} r={120} stroke={ink} strokeOpacity={0.18} strokeWidth={4} fill="none" />
              <AnimatedCircle cx={131} cy={131} r={120} stroke="url(#arc)" strokeWidth={6} strokeLinecap="round"
                strokeDasharray={[circumference, circumference]} animatedProps={arc}
                transform="rotate(-90 131 131)" fill="none" />
              <AnimatedCircle animatedProps={marker} r={5.5} fill={ink} stroke={ink} strokeOpacity={0.24} strokeWidth={7} />
            </>
          )}
        </Svg>
      </View>
      <Center accessible accessibilityLiveRegion="none" accessibilityHint={editHint} accessibilityLabel={[label, time, goal].join(', ')}
        accessibilityRole={onEdit ? 'button' : 'text'} onPress={onEdit}
        style={{ alignItems: 'center', width: '68%', gap: 5 }}>
        {completed ? (
          <Animated.View style={seal}>
            <Svg width={36} height={36} viewBox="0 0 36 36">
              <Circle cx={18} cy={18} r={18} fill={colors.travelTint} />
              <Path d="M10 18l5 5 11-11" fill="none" stroke={colors.travel} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Animated.View>
        ) : (
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4} style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>{label}</Text>
        )}
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.12} style={{ fontVariant: ['tabular-nums'], color: colors.textPrimary,
          fontSize: Math.min(compact ? 52 : 64, size * 0.25), letterSpacing: -2, fontWeight: '500', includeFontPadding: false }}>{time}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4} style={{ color: colors.textSecondary, maxWidth: '86%', fontSize: 13, fontVariant: ['tabular-nums'] }}>{goal}</Text>
      </Center>
    </View>
  );
}
