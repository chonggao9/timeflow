import React, { useLayoutEffect, useRef } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';

// Keep measurements above the keyed review list so switching periods can reuse them.
export function useIndicator(selected, segment = false) {
  const { colors, reduced } = useTheme();
  const boxes = useRef({});
  const last = useRef(null);
  const rect = useSharedValue({ left: 0, top: 0, width: 0, height: 0 });
  const style = useAnimatedStyle(() => ({ ...rect.value }));

  function move(key) {
    const box = boxes.current[key];
    if (!box || key !== selected || reduced) return;
    const previous = last.current;
    if (previous?.box === box && previous.key === key) return;
    rect.value = previous ? withTiming(box, { duration: 220 }) : box;
    last.current = { key, box };
  }
  useLayoutEffect(() => { move(selected); }, [selected, reduced]);

  function measure(key, { x, y, width, height }) {
    const h = segment || height > 48 ? height : 32;
    const box = { left: x, top: y + (height - h) / 2, width, height: h };
    const old = boxes.current[key];
    if (old && Object.keys(box).every(k => old[k] === box[k])) return;
    boxes.current[key] = box;
    move(key);
  }

  const indicator = !reduced && (
    <Animated.View pointerEvents="none" accessible={false} style={[{
      position: 'absolute', backgroundColor: colors.primaryTint, borderRadius: segment ? 9 : 99,
    }, segment && { borderWidth: 1, borderColor: colors.primary }, style]} />
  );
  return { indicator, measure };
}

export function ChoiceLabel({ selected, style, children }) {
  const { colors, reduced } = useTheme();
  const color = selected ? colors.primaryStrong : colors.textSecondary;
  const ink = useAnimatedStyle(() => ({ color: reduced ? color : withTiming(color, { duration: 220 }) }));
  return <Animated.Text style={[style, ink]}>{children}</Animated.Text>;
}

export function useContentTransition(value, period) {
  const { reduced } = useTheme();
  const previous = useRef({ value, period });
  const x = useSharedValue(0);
  const opacity = useSharedValue(1);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { value, period };
    if (reduced || before.period !== period) {
      x.value = 0;
      opacity.value = 1;
    } else if (value !== before.value) {
      if (period) {
        x.value = value < before.value ? -12 : 12;
        x.value = withTiming(0, { duration: 200 });
      }
      opacity.value = 0.55;
      opacity.value = withTiming(1, { duration: 180 });
    }
  }, [value, period, reduced, x, opacity]);
  const dateStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], opacity: opacity.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return { dateStyle, contentStyle };
}
