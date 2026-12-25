import React, { useEffect } from 'react';
import Animated, { Easing, Keyframe, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeContext';

function slide(offset) {
  const hidden = { opacity: 0, transform: [{ translateY: offset }] };
  const shown = { opacity: 1, transform: [{ translateY: 0 }] };
  return {
    entering: new Keyframe({ 0: hidden, 100: shown }).duration(200),
    exiting: new Keyframe({ 0: shown, 100: hidden }).duration(150),
  };
}

const above = slide(-8);
const below = slide(8);
const fade = slide(0);

const icon = {
  entering: new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.8 }] },
    100: { opacity: 1, transform: [{ scale: 1 }] },
  }).duration(180),
};

export function FeedbackMotion({ top, stationary, pop, ...props }) {
  const { reduced } = useTheme();
  const motion = pop ? icon : stationary ? fade : top ? above : below;
  return <Animated.View {...props} {...(!reduced && motion)} />;
}

export function UndoTrack({ expiresAt }) {
  const { colors, reduced } = useTheme();
  const progress = useSharedValue(1);
  useEffect(() => {
    if (reduced || !expiresAt) return;
    const duration = Math.max(0, expiresAt - Date.now());
    progress.value = Math.min(1, duration / 5000);
    progress.value = withTiming(0, { duration, easing: Easing.linear });
  }, [expiresAt, progress, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  if (reduced) return null;
  return <Animated.View pointerEvents="none" style={[{
    position: 'absolute', bottom: 0, height: 3, left: 10, right: 10, borderRadius: 2,
    backgroundColor: colors.feedbackAction, transformOrigin: 'left center',
  }, style]} />;
}
