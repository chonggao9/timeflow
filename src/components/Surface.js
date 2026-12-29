// @ts-check
import React from 'react';
import { StyleSheet, TouchableOpacity, View, PanResponder } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { motion, radius } from '../theme';
import { useTheme } from '../theme/ThemeContext';

/** @param {{children: React.ReactNode, style: import('react-native').StyleProp<import('react-native').ViewStyle>}} props */
export function Scene({ children, style }) {
  return <View style={style}>{children}</View>;
}

export function Gradient({ stops, rounded = 0, diagonal = false }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: rounded, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="fill" x1="0%" y1="0%" x2={diagonal ? '100%' : '0%'} y2="100%">
            <Stop offset="0" stopColor={stops[0]} />
            <Stop offset="1" stopColor={stops[1]} />
          </LinearGradient>
        </Defs>
        <Rect width={100} height={100} fill="url(#fill)" />
      </Svg>
    </View>
  );
}

const AnimatedTouch = Animated.createAnimatedComponent(TouchableOpacity);

/** @param {import('react-native').TouchableOpacityProps & { cardFeedback?: boolean }} props */
export function Touch({ cardFeedback = false, style, onPressIn, onPressOut, accessibilityRole = 'button', ...props }) {
  const { reduced } = useTheme();
  const scale = useSharedValue(1);
  const feedback = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  if (reduced) {
    return <TouchableOpacity accessibilityRole={accessibilityRole} {...props} style={style} onPressIn={onPressIn} onPressOut={onPressOut} />;
  }
  return <AnimatedTouch accessibilityRole={accessibilityRole} activeOpacity={0.88} {...props} style={[style, feedback]}
    onPressIn={event => {
      scale.value = withTiming(cardFeedback ? 0.98 : motion.press, { duration: cardFeedback ? 120 : motion.duration });
      onPressIn?.(event);
    }}
    onPressOut={event => {
      scale.value = cardFeedback ? withTiming(1, { duration: 120 }) : withSpring(1, motion.spring);
      onPressOut?.(event);
    }} />;
}

export function Sheet({ children, onDismiss, busy, style, progress, drag }) {
  const { colors, reduced } = useTheme();
  const height = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({
    opacity: height.value > 0 ? 1 : 0,
    transform: [{ translateY: height.value * (1 - progress.value * (1 - drag.value)) }],
  }));
  const reset = () => { drag.value = reduced ? 0 : withSpring(0, motion.spring); };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !busy && g.dy > 5 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => {
      if (!busy && !reduced) drag.value = Math.max(0, Math.min(1, g.dy / Math.max(1, height.value)));
    },
    onPanResponderRelease: (_, g) => {
      if (!busy && (g.dy > 85 || g.vy > 1)) onDismiss();
      else reset();
    },
    onPanResponderTerminate: reset,
  });
  return (
    <Animated.View onLayout={e => { height.value = Math.max(1, e.nativeEvent.layout.height); }} accessibilityViewIsModal style={[style, colors.shadow.float, animated,
      { maxHeight: '82%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }]}>
      <View {...pan.panHandlers} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
        <View style={{ width: 38, height: 5, borderRadius: radius.full, backgroundColor: colors.divider }} />
      </View>
      {children}
    </Animated.View>
  );
}
