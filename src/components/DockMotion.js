import React, { useLayoutEffect, useRef } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export function dockTransform(index, cell, progress) {
  'worklet';
  return [
    { translateX: (index + 0.5) * cell - 26 },
    { scaleX: 1 + 0.18 * Math.sin(Math.PI * progress) },
  ];
}

export function DockIndicator({ index, cell, color, reduced }) {
  const position = useSharedValue(index);
  const progress = useSharedValue(1);
  const previous = useRef(index);
  useLayoutEffect(() => {
    if (reduced || previous.current === index) {
      position.value = index;
      progress.value = 1;
    } else {
      position.value = withTiming(index, { duration: 210 });
      progress.value = 0;
      progress.value = withTiming(1, { duration: 210 });
    }
    previous.current = index;
  }, [index, position, progress, reduced]);
  const style = useAnimatedStyle(() => ({ transform: dockTransform(position.value, cell, progress.value) }));
  return cell > 0 && <Animated.View pointerEvents="none" style={[{
    position: 'absolute', left: 0, top: 2, width: 52, height: 28, borderRadius: 14, backgroundColor: color,
  }, style]} />;
}

export function DockIcon({ name, focused, reduced, children }) {
  const wasActive = useRef(focused);
  const progress = useSharedValue(1);
  useLayoutEffect(() => {
    if (focused && !wasActive.current && !reduced) {
      progress.value = 0;
      progress.value = withTiming(1, { duration: 220 });
    } else progress.value = 1;
    wasActive.current = focused;
  }, [focused, reduced, progress]);
  const style = useAnimatedStyle(() => {
    const pulse = Math.sin(progress.value * Math.PI);
    if (name === 'Home') return { transform: [{ rotate: (pulse * 14) + 'deg' }] };
    if (name === 'Travel') return { transform: [{ translateY: -2 * pulse }] };
    if (name === 'Insights') return { transform: [{ scaleY: 1 + pulse * 0.14 }] };
    return { transform: [{ scale: 1 + pulse * 0.1 }] };
  });
  return <Animated.View style={[{ height: 28, justifyContent: 'center' }, style]}>{children}</Animated.View>;
}
