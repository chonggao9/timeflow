import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn, measure, runOnJS, scrollTo, useAnimatedRef, useAnimatedScrollHandler,
  useAnimatedStyle, useFrameCallback, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';

export function useStopDrag(stops, move) {
  const scroll = useAnimatedRef();
  const offset = useSharedValue(0);
  const frames = useRef(new Map());
  const layouts = useSharedValue({});
  const session = useSharedValue(null);
  const finger = useSharedValue(0);
  const translation = useSharedValue(0);
  const displacement = useSharedValue(0);
  const [dragging, setDragging] = useState(false);
  const position = useSharedValue(null);
  const { colors, reduced } = useTheme();
  const ids = stops.map(stop => stop.id);

  function update() {
    'worklet';
    const s = session.value;
    if (!s) return;
    const { rows, from } = s;
    const origin = rows[from];
    const dy = translation.value + offset.value - s.offset;
    displacement.value = dy;
    const center = origin.y + origin.height / 2 + dy;
    // 仅在跨越相邻站点中心时通知其余卡片让位。
    let to = position.value?.to ?? from;
    const middle = i => rows[i].y + rows[i].height / 2;
    while (to > 0 && center <= middle(to > from ? to : to - 1)) to--;
    while (to < rows.length - 1 && center > middle(to < from ? to : to + 1)) to++;
    if (to === position.value?.to) return;
    const top = rows[to].y + (to > from ? rows[to].height - origin.height : 0);
    const gap = rows[1].y - rows[0].y - rows[0].height;
    position.value = { from, to, top, height: origin.height, shift: origin.height + gap };
  }

  const onScroll = useAnimatedScrollHandler(event => {
    offset.value = event.contentOffset.y;
    if (session.value) update();
  });
  const edge = useFrameCallback(({ timeSincePreviousFrame }) => {
    const s = session.value;
    if (!s || !timeSincePreviousFrame) return;
    const direction = finger.value < s.top + 52 ? -1 : finger.value > s.bottom - 52 ? 1 : 0;
    if (!direction) return;
    const next = Math.max(0, offset.value + direction * Math.min(32, timeSincePreviousFrame) / 3);
    if (next !== offset.value) scrollTo(scroll, 0, next, false);
  }, false);
  useEffect(() => {
    edge.setActive(dragging);
  }, [dragging, edge]);

  function finish(from, to) {
    setDragging(false);
    if (from !== to) move(from, to - from);
  }

  const placeholder = useAnimatedStyle(() => {
    const p = position.value;
    return { top: p?.top ?? 0, height: p?.height ?? 0, opacity: p ? 1 : 0 };
  });
  return {
    position, displacement,
    cancel: () => {
      if (!session.value) return false;
      session.value = null;
      position.value = null;
      setDragging(false);
      return true;
    },
    reveal: id => {
      const row = frames.current.get(id);
      scroll.current?.scrollTo({ y: row ? Math.max(0, row.y - 12) : 0, animated: !reduced });
    },
    measure: (id, layout) => {
      frames.current.set(id, layout);
      const { y, height } = layout;
      layouts.modify(rows => {
        'worklet';
        rows['stop:' + id] = { y, height };
        return rows;
      });
    },
    scrollProps: {
      ref: scroll, scrollEnabled: !dragging, scrollEventThrottle: 16, removeClippedSubviews: false, onScroll,
    },
    placeholder: <Animated.View pointerEvents="none" style={[placeholder, {
      position: 'absolute', left: 16, right: 16, borderWidth: 1.5, borderRadius: 16,
      borderStyle: 'dashed', borderColor: colors.travel, backgroundColor: colors.travelTint,
    }]} />,
    gesture: index => Gesture.Pan().activateAfterLongPress(200).maxPointers(1)
      .onStart(e => {
        'worklet';
        if (session.value) return;
        const viewport = measure(scroll);
        const rows = ids.map(id => layouts.value['stop:' + id]);
        if (!viewport || rows.some(row => !row)) return;
        session.value = { from: index, rows, offset: offset.value,
          top: viewport.pageY, bottom: viewport.pageY + viewport.height };
        finger.value = e.absoluteY;
        translation.value = 0;
        update();
        runOnJS(setDragging)(true);
      })
      .onUpdate(e => {
        'worklet';
        if (session.value?.from !== index) return;
        translation.value = e.translationY;
        finger.value = e.absoluteY;
        update();
      })
      .onFinalize((_, success) => {
        'worklet';
        if (session.value?.from !== index) return;
        const to = position.value.to;
        session.value = null;
        position.value = null;
        runOnJS(finish)(index, success ? to : index);
      }),
  };
}

export function StopCard({ position, displacement, index, children, added, ...props }) {
  const { colors, reduced } = useTheme();
  const motion = useAnimatedStyle(() => {
    const p = position.value;
    const active = p?.from === index;
    let shift = 0;
    if (p && index > p.from && index <= p.to) shift = -p.shift;
    if (p && index < p.from && index >= p.to) shift = p.shift;
    const translateY = active ? displacement.value : !p || reduced ? shift : withTiming(shift, { duration: 150 });
    return {
      zIndex: active ? 2 : 0, elevation: active ? 8 : 0,
      transform: [{ translateY }, { scale: reduced ? 1 : withTiming(active ? 1.015 : 1, { duration: 130 }) }],
    };
  });
  return <Animated.View {...props} entering={added && !reduced ? FadeIn.duration(180) : undefined} style={[props.style, { shadowColor: colors.textPrimary }, motion]}>{children}</Animated.View>;
}

export function DragHandle({ gesture, label }) {
  const { colors, reduced } = useTheme();
  return <GestureDetector gesture={gesture}>
    <View accessible accessibilityLabel={label} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="reorder-three-outline" color={colors.textSecondary} size={24} />
    </View>
  </GestureDetector>;
}
