import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import Animated, { cancelAnimation, useAnimatedProps, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Circle, Line } from 'react-native-svg';

const Ring = Animated.createAnimatedComponent(Circle);
const Stroke = Animated.createAnimatedComponent(Line);

// 抽屉持有播放状态，地图重挂、地址刷新都不能重复播放。
export function useTrailMotion(arrivalId, locatedId, visible) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [started, onTrailStart] = useState(null);
  const [finished, setFinished] = useState(null);
  const enabled = visible && active;
  const growingId = enabled && arrivalId && arrivalId !== finished && arrivalId === locatedId ? arrivalId : null;
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!enabled && arrivalId) setFinished(arrivalId);
    if (!growingId || growingId !== started) return;
    const timer = setTimeout(() => setFinished(growingId), 580);
    return () => clearTimeout(timer);
  }, [enabled, arrivalId, growingId, started]);
  return { enabled, growingId, onTrailStart, onTrailFailure: setFinished };
}

export function TrailLine({ from, to, colors }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 420 });
    return () => cancelAnimation(progress);
  }, [progress]);
  const end = useAnimatedProps(() => ({
    x2: from.x + (to.x - from.x) * progress.value,
    y2: from.y + (to.y - from.y) * progress.value,
  }));
  return <>
    <Stroke x1={from.x} y1={from.y} x2={from.x} y2={from.y} animatedProps={end} stroke={colors.card} strokeWidth={8} strokeLinecap="round" />
    <Stroke x1={from.x} y1={from.y} x2={from.x} y2={from.y} animatedProps={end} stroke={colors.travel} strokeWidth={4} strokeLinecap="round" />
  </>;
}

export function Station({ x, y, colors, breathe, arriving, onTrailStart }) {
  const glow = useSharedValue(0);
  const ripple = useSharedValue(0);
  useEffect(() => {
    glow.value = breathe ? withRepeat(withTiming(1, { duration: 2600 }), -1, true) : 0;
    return () => cancelAnimation(glow);
  }, [breathe, glow]);
  useEffect(() => {
    ripple.value = 0;
    if (arriving) {
      onTrailStart(arriving);
      ripple.value = withDelay(150, withTiming(1, { duration: 400 }));
    }
    return () => cancelAnimation(ripple);
  }, [arriving, ripple, onTrailStart]);
  const halo = useAnimatedProps(() => ({ r: 15 + glow.value * 4, opacity: 0.18 + glow.value * 0.09 }));
  const wave = useAnimatedProps(() => ({ r: 10 + ripple.value * 21, opacity: 0.65 * (1 - ripple.value) }));
  return <>
    <Ring cx={x} cy={y} animatedProps={halo} fill={colors.travel} />
    {arriving && <Ring cx={x} cy={y} animatedProps={wave} fill="none" stroke={colors.travel} strokeWidth={2} />}
    <Circle cx={x} cy={y} r={10} fill={colors.card} stroke={colors.travel} strokeWidth={2} />
    <Circle cx={x} cy={y} r={6} fill={colors.travel} />
  </>;
}
