// @ts-check
import React from 'react';
import { StyleSheet, TouchableOpacity, View, PanResponder } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { motion, radius } from '../theme';
import { useTheme } from '../theme/ThemeContext';

/** @param {{children: React.ReactNode, style: import('react-native').StyleProp<import('react-native').ViewStyle>}} props */
export function Scene({ children, style }) {
  const { reduced } = useTheme();
  const focused = useIsFocused();
  const y = useSharedValue(0);
  React.useEffect(() => {
    if (reduced) y.value = 0;
    else y.value = focused ? withSpring(0, motion.spring) : 6;
  }, [focused, reduced, y]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[style, slide]}>
      {children}
    </Animated.View>
  );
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

/** @param {import('react-native').TouchableOpacityProps} props */
export function Touch({ style, onPressIn, onPressOut, accessibilityRole = 'button', ...props }) {
  const { reduced } = useTheme();
  const scale = useSharedValue(1);
  const feedback = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  if (reduced) {
    return <TouchableOpacity accessibilityRole={accessibilityRole} {...props} style={style} onPressIn={onPressIn} onPressOut={onPressOut} />;
  }
  return <AnimatedTouch accessibilityRole={accessibilityRole} activeOpacity={0.88} {...props} style={[style, feedback]}
    onPressIn={event => {
      scale.value = withTiming(motion.press, { duration: motion.duration });
      onPressIn?.(event);
    }}
    onPressOut={event => {
      scale.value = withSpring(1, motion.spring);
      onPressOut?.(event);
    }} />;
}

export function Sheet({ children, onDismiss, busy, style }) {
  const { colors, reduced } = useTheme();
  const y = useSharedValue(reduced ? 0 : motion.sheetOffset);
  React.useEffect(() => { y.value = withSpring(0, motion.spring); }, [y]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !busy && g.dy > 5,
    onPanResponderMove: (_, g) => { y.value = Math.max(0, g.dy); },
    onPanResponderRelease: (_, g) => {
      if (!busy && (g.dy > 85 || g.vy > 1)) onDismiss();
      y.value = withSpring(0, { ...motion.spring, velocity: g.vy * 1000 });
    },
    onPanResponderTerminate: () => { y.value = withSpring(0, motion.spring); },
  });
  return (
    <Animated.View accessibilityViewIsModal style={[style, colors.shadow.float, animated,
      { maxHeight: '82%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }]}>
      <View {...pan.panHandlers} style={{ paddingVertical: 8, alignItems: 'center' }}>
        <View style={{ width: 38, height: 5, borderRadius: radius.full, backgroundColor: colors.divider }} />
      </View>
      {children}
    </Animated.View>
  );
}
