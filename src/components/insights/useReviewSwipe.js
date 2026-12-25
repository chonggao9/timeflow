import { useMemo, useRef } from 'react';
import { PanResponder } from 'react-native';
import { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';

export default function useReviewSwipe(width, reduced, previous, next) {
  const offset = useSharedValue(0);
  const actions = useRef(null);
  actions.current = { previous, next };
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: reduced ? 0 : offset.value }] }));
  const pan = useMemo(() => {
    // PanResponder 获得响应权时会把 dx 清零，保留判定方向时已经滑过的距离。
    let initial = 0;
    const reset = () => { offset.value = reduced ? 0 : withTiming(0, { duration: 160 }); };
    const action = dx => dx > 0 ? actions.current.previous : actions.current.next;
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        initial = g.dx;
        const x = g.moveX - g.dx;
        return g.numberActiveTouches === 1 && x > 24 && x < width - 24 &&
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.6 * Math.abs(g.dy);
      },
      onPanResponderMove: (_, { dx }) => {
        dx += initial;
        if (!reduced) offset.value = Math.sign(dx) * Math.min(44, Math.abs(dx) * (action(dx) ? 0.32 : 0.08));
      },
      onPanResponderRelease: (_, { dx, dy, vx }) => {
        dx += initial;
        reset();
        if (Math.abs(dx) > 1.4 * Math.abs(dy) &&
          (Math.abs(dx) >= width * 0.22 || (Math.abs(dx) >= 28 && Math.sign(dx) * vx >= 0.55))) {
          action(dx)?.();
        }
      },
      onPanResponderTerminate: reset,
    });
  }, [width, reduced, offset]);
  return { handlers: previous || next ? pan.panHandlers : {}, style };
}
