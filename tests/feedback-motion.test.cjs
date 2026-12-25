const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const jsx = (type, props) => ({ type, props });
const base = { 'react/jsx-runtime': { jsx, jsxs: jsx } };
const theme = { colors: { shadow: {} }, reduced: false };
const context = { useTheme: () => theme };

test('连续轻提示原位更新图标与文本，不截获触摸，最后一条展示三秒', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let msg;
  const timer = {};
  const { useToast } = loadWithAdapters('src/components/Feedback.js', {
    ...base, 'react-native': {}, '@expo/vector-icons': {}, './Surface': {}, './FeedbackMotion': { FeedbackMotion: 'motion' },
    '../theme/ThemeContext': context, '../i18n/LanguageContext': {},
    react: { useState: () => [msg, next => { msg = next; }], useRef: () => timer, useEffect() {}, useCallback: fn => fn },
  });
  for (const [tone, icon] of [['success', 'checkmark-circle-outline'], ['warning', 'alert-circle-outline'], ['error', 'close-circle-outline']]) {
    useToast().show(tone, tone);
    t.mock.timers.tick(2999);
    const { node } = useToast();
    assert.equal(node.props.pointerEvents, 'none');
    const [symbol, text] = node.props.children.props.children;
    assert.equal(symbol.props.name, icon);
    assert.equal(text.props.children, tone);
  }
  t.mock.timers.tick(1);
  assert.equal(useToast().node, null);
});

test('出行撤销按实际剩余时间收起，与动画结束无关，切回前台检查过期', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 4000 });
  let cleanup, resume;
  const { default: Bar } = loadWithAdapters('src/components/travel/UndoBar.js', {
    ...base, '../Feedback': {}, '../FeedbackMotion': {}, '../../theme/ThemeContext': context,
    react: { useEffect: fn => { cleanup = fn(); } },
    'react-native': { AppState: { addEventListener(_, fn) { resume = fn; return { remove() {} }; } } },
  });
  const onDismiss = t.mock.fn();
  const render = expiresAt => Bar({ visible: true, expiresAt, onDismiss });
  assert.equal(render(5000).props.children[1].props.expiresAt, 5000);
  t.mock.timers.tick(999);
  assert.equal(onDismiss.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(onDismiss.mock.callCount(), 1);
  cleanup();
  render(10000);
  t.mock.timers.setTime(11000);
  resume('active');
  assert.equal(onDismiss.mock.callCount(), 2);
  cleanup();
  assert.equal(render(10000), null);
  cleanup();
});

test('消息方向、撤销比例与系统减少动态效果', t => {
  t.mock.method(Date, 'now', () => 2500);
  const values = [];
  class Keyframe {
    constructor(frames) { this.frames = frames; }
    duration(ms) { this.ms = ms; return this; }
  }
  const { FeedbackMotion, UndoTrack } = loadWithAdapters('src/components/FeedbackMotion.js', {
    ...base, '../theme/ThemeContext': context, react: { useEffect: fn => fn() },
    'react-native-reanimated': {
      Keyframe, Easing: {}, useSharedValue: () => ({ set value(v) { values.push(v); } }),
      useAnimatedStyle() {}, withTiming: (to, config) => [to, config.duration],
    },
  });
  for (const [props, offset] of [[{ top: true }, -8], [{}, 8], [{ stationary: true }, 0]]) {
    const { entering, exiting } = FeedbackMotion(props).props;
    assert.equal(entering.frames[0].transform[0].translateY, offset);
    assert.equal(exiting.frames[100].transform[0].translateY, offset);
    assert.deepEqual([entering.ms, exiting.ms], [200, 150]);
  }
  UndoTrack({ expiresAt: 5000 });
  assert.deepEqual(values, [0.5, [0, 2500]]);
  theme.reduced = true;
  t.after(() => { theme.reduced = false; });
  assert.equal(UndoTrack({ expiresAt: 5000 }), null);
  assert.deepEqual(values, [0.5, [0, 2500]]);
  assert.deepEqual(FeedbackMotion({ pop: true, children: 'saved' }).props, { children: 'saved' });
});
