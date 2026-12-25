const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const theme = require('../src/theme.js');
const jsx = (type, props) => ({ type, props });
const runtime = { 'react/jsx-runtime': { jsx, jsxs: jsx } };
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
const react = { useMemo: fn => fn(), useRef: current => ({ current }), useEffect() {} };
const animated = { View: 'animated', useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn, withTiming: x => x };
const PanResponder = { create: config => ({ panHandlers: config }) };

test('回顾翻页排除系统边缘和纵滑，慢拖按宽度、快滑按速度，每次只翻一期', () => {
  const swipe = loadWithAdapters('src/components/insights/useReviewSwipe.js', {
    react, 'react-native': { PanResponder }, 'react-native-reanimated': animated,
  }).default;
  const calls = [];
  const { handlers: h, style } = swipe(400, false, () => calls.push(-1), () => calls.push(1));
  const capture = (x, dx, dy) => h.onMoveShouldSetPanResponderCapture(null, { moveX: x + dx, dx, dy, numberActiveTouches: 1 });
  assert.equal(capture(12, 18, 0), false);
  assert.equal(capture(390, -16, 0), false);
  assert.equal(capture(160, 19, 31), false);
  assert.equal(capture(120, 15, 2), true);
  h.onPanResponderMove(null, { dx: 65 });
  assert.ok(style().transform[0].translateX > 0);
  h.onPanResponderTerminate();
  assert.equal(style().transform[0].translateX, 0);
  h.onPanResponderRelease(null, { dx: 72, dy: 5, vx: 0.1 });
  assert.deepEqual(calls, []);
  h.onPanResponderRelease(null, { dx: 73, dy: 5, vx: 0.1 });
  capture(200, -15, 0);
  h.onPanResponderRelease(null, { dx: -24, dy: 0, vx: -0.8 });
  const last = swipe(400, true, () => calls.push(-1), null);
  last.handlers.onPanResponderMove(null, { dx: 150 });
  assert.equal(last.style().transform[0].translateX, 0);
  last.handlers.onPanResponderRelease(null, { dx: -150, dy: 0, vx: -1 });
  assert.deepEqual(calls, [-1, 1]);
});

test('出行抽屉轻拖回位，快滑或过半吸附，中断后从实际位置接手，取消恢复', () => {
  const fraction = { value: 0.56 };
  const values = [800, 64, false, false];
  const previews = [], completions = [];
  const targets = [];
  const Drawer = loadWithAdapters('src/screens/home/RouteDrawer.js', {
    ...runtime, react: { ...react, useState: () => [values.shift(), values.length ? value => targets.push(value) : value => previews.push(value)] },
    'react-native': { PanResponder, StyleSheet: {} }, 'react-native-svg': {}, '@expo/vector-icons': {},
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24 }) },
    'react-native-reanimated': { ...animated, cancelAnimation() {}, runOnJS: fn => fn, withSpring: (x, config, done) => { completions.push(done); return x; },
      useSharedValue: v => v === false ? { value: false } : fraction },
    '@react-navigation/native': { useIsFocused: () => true }, '../../theme': theme,
    '../../theme/ThemeContext': { useTheme: () => ({ colors: theme.createThemeColors(), layout: {} }) },
    '../../components/Surface': {}, '../../components/travel/TrailMotion': { useTrailMotion: () => ({}) }, '../../components/travel/TripMap': { validPoints: () => [] }, '../../components/ModeIcon': {},
  }).default;
  const h = nodes(Drawer({ t: key => key, summary: [] })).find(n => n.props.onPanResponderGrant).props;
  assert.equal(h.onMoveShouldSetPanResponderCapture(null, { dy: -10, dx: 20 }), false);
  assert.equal(h.onMoveShouldSetPanResponderCapture(null, { dy: -10, dx: 1 }), true);
  h.onPanResponderGrant();
  h.onPanResponderRelease(null, { dy: -10, vy: -0.1 });
  h.onPanResponderRelease(null, { dy: -120, vy: -0.2 });
  h.onPanResponderRelease(null, { dy: -15, vy: -0.7 });
  assert.deepEqual(previews, [false, false]);
  completions[1](true);
  assert.equal(previews.at(-1), false);
  completions[2](true);
  assert.equal(previews.at(-1), true);
  fraction.value = 0.65;
  h.onPanResponderGrant();
  h.onPanResponderMove(null, { dy: -30 });
  assert.ok(Math.abs(fraction.value - 0.7) < 0.001);
  h.onPanResponderTerminate();
  assert.deepEqual(targets, [false, true, true, false]);
  assert.equal(fraction.value, 0.56);
  assert.equal(previews.at(-1), false);
});

test('路线拖动按实测卡片高度让位，边缘滚动计入位移，取消不修改，松手一次移动多站', t => {
  let frame;
  const config = {};
  const gesture = new Proxy({}, { get: (_, name) => value => { config[name] = value; return gesture; } });
  const { useStopDrag } = loadWithAdapters('src/components/travel/StopDrag.js', {
    ...runtime, react: { ...react, useState: x => [x, () => {}] }, 'react-native': {},
    'react-native-gesture-handler': { Gesture: { Pan: () => gesture } }, 'react-native-reanimated': {
      ...animated, useSharedValue: value => ({ value, modify(fn) { this.value = fn(this.value); } }),
      useAnimatedRef: () => ({ current: null }), useAnimatedScrollHandler: fn => fn,
      useFrameCallback: fn => { frame = fn; return { setActive() {} }; },
      measure: () => ({ pageY: 50, height: 300 }), runOnJS: fn => fn,
      scrollTo: (ref, x, y) => ref.current.scrollTo({ y }),
    },
    '@expo/vector-icons': {}, '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
  });
  const changes = [], scrolls = [];
  const drag = useStopDrag([{ id: 1 }, { id: 2 }, { id: 3 }], (...args) => changes.push(args));
  drag.scrollProps.ref.current = { measureInWindow: cb => cb(0, 50, 320, 300), scrollTo: e => scrolls.push(e.y) };
  drag.measure(1, { y: 10, height: 80 });
  drag.measure(2, { y: 102, height: 120 });
  drag.measure(3, { y: 234, height: 100 });
  drag.gesture(0);
  assert.equal(config.activateAfterLongPress, 200);
  assert.equal(config.runOnJS, undefined);
  config.onStart({ absoluteY: 90 });
  config.onUpdate({ translationY: 150, absoluteY: 240 });
  assert.equal(drag.position.value.to, 1);
  config.onFinalize(null, false);
  assert.deepEqual(changes, []);
  config.onStart({ absoluteY: 90 });
  config.onUpdate({ translationY: 230, absoluteY: 320 });
  frame({ timeSincePreviousFrame: 24 });
  assert.deepEqual(scrolls, [8]);
  drag.scrollProps.onScroll({ contentOffset: { y: 8 } });
  assert.equal(drag.displacement.value, 238);
  assert.equal(drag.position.value.to, 2);
  assert.equal(drag.position.value.top, 254);
  config.onFinalize(null, true);
  frame({ timeSincePreviousFrame: 48 });
  assert.deepEqual(scrolls, [8]);
  assert.deepEqual(changes, [[0, 2]]);
  drag.gesture(2);
  config.onStart({ absoluteY: 270 });
  config.onUpdate({ translationY: -250, absoluteY: 20 });
  assert.equal(drag.position.value.to, 0);
  const before = drag.position.value;
  config.onUpdate({ translationY: -260, absoluteY: 10 });
  assert.equal(drag.position.value, before);
  config.onUpdate({ translationY: -160, absoluteY: 110 });
  assert.equal(drag.position.value.to, 1);
  assert.equal(drag.cancel(), true);
  config.onFinalize(null, true);
  assert.deepEqual(changes, [[0, 2]]);
});
