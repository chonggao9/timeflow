const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const theme = require('../src/theme.js');
const colors = theme.createThemeColors();
const jsx = (type, props) => ({ type, props });
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
const animated = {
  createAnimatedComponent: x => x, View: 'animated',
  useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn, withTiming: x => x, withSpring: x => x,
};
const base = {
  'react/jsx-runtime': { jsx, jsxs: jsx }, '@expo/vector-icons': {}, '../theme': theme,
  'react-native': { TextInput: 'input', View: 'view', StyleSheet: { create: x => x },
    PanResponder: { create: panHandlers => ({ panHandlers }) } },
  '../theme/ThemeContext': { useTheme: () => ({ colors }) },
  '../i18n/LanguageContext': { useI18n: () => ({ t: k => k }) },
  'react-native-reanimated': animated,
};

test('弹窗退出期间保留内容，旧退出通知不能关闭新弹窗，减少动态效果时直接切换', () => {
  const generation = { current: 0 }, progress = { value: 0 }, animations = [];
  let mounted = false, cleanup;
  const presence = loadWithAdapters('src/components/usePresence.js', {
    react: { useRef: () => generation, useState: () => [mounted, v => { mounted = v; }],
      useLayoutEffect: fn => { cleanup?.(); cleanup = fn(); } },
    'react-native-reanimated': { runOnJS: fn => fn, useSharedValue: () => progress,
      withTiming: (v, opts, done) => { animations.push({ duration: opts.duration, done }); return v; } },
  }).default;
  const render = (open, reduced = false) => presence(open, reduced, 200, 150).present;
  assert.equal(render(true), true);
  assert.equal(render(false), true);
  render(true);
  animations[1].done(true);
  assert.equal(mounted, true);
  render(false);
  animations[3].done(true);
  assert.equal(mounted, false);
  assert.equal(render(true, true), true);
  assert.equal(progress.value, 1);
  assert.equal(render(false, true), false);
  assert.deepEqual(animations.map(a => a.duration), [200, 150, 200, 150]);
});

test('底部面板根据实测高度同步下拉，短拖回弹、中断复位、忙碌时锁定', () => {
  const { Sheet } = loadWithAdapters('src/components/Surface.js', {
    ...base, react: {}, 'react-native-svg': {}, '@react-navigation/native': {},
  });
  let closed = 0;
  const drag = { value: 0 }, progress = { value: 1 };
  const render = busy => Sheet({ busy, drag, progress, onDismiss: () => closed++ });
  const panel = render(false);
  panel.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
  const h = panel.props.children[0].props;
  const move = dy => h.onPanResponderMove(null, { dy });
  move(60);
  assert.equal(drag.value, 0.15);
  assert.ok(Math.abs(panel.props.style[2]().transform[0].translateY - 60) < 0.01);
  h.onPanResponderRelease(null, { dy: 60, vy: 0 });
  assert.equal(drag.value, 0);
  move(90);
  h.onPanResponderTerminate();
  assert.equal(drag.value, 0);
  assert.equal(closed, 0);
  h.onPanResponderRelease(null, { dy: 86, vy: 0 });
  assert.equal(closed, 1);
  const locked = render(true).props.children[0].props;
  assert.equal(locked.onMoveShouldSetPanResponder(null, { dx: 0, dy: 100 }), false);
  locked.onPanResponderRelease(null, { dy: 120, vy: 2 });
  assert.equal(closed, 1);
});

test('输入框聚焦、错误优先和清空后焦点，密码、禁用、空值不显示清空', () => {
  const calls = [];
  let focused = false;
  const { Field } = loadWithAdapters('src/components/Controls.js', {
    ...base, './Surface': { Touch: 'button' }, './usePresence': {}, './TouchModal':'modal',
    react: { useState: () => [focused, x => { focused = x; }],
      useRef: () => ({ current: { focus: () => calls.push('focus') } }) },
  });
  const render = props => nodes(Field({ value: 'ABC', label: 'name', clearable: true,
    onFocus: () => calls.push('parent'), onChangeText: x => calls.push(x), ...props }));
  const input = props => render(props).find(n => n.type === 'input').props;
  const border = props => input(props).style.at(-1)().borderColor;
  assert.equal(border(), colors.outline);
  input().onFocus();
  assert.equal(border(), colors.primary);
  assert.equal(border({ error: 'invalid' }), colors.err);
  render().find(n => n.type === 'button').props.onPress();
  assert.deepEqual(calls, ['parent', '', 'focus']);
  input().onBlur();
  assert.equal(border(), colors.outline);
  for (const p of [{ secureTextEntry: true }, { editable: false }, { value: '' }, { multiline: true }]) {
    assert.ok(!render(p).some(n => n.type === 'button'));
  }
});
