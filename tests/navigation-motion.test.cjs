const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('底栏胶囊随实际栏宽和当前索引定位，过渡拉伸，落点恢复', () => {
  const { dockTransform } = loadWithAdapters('src/components/DockMotion.js', {
    react: {}, 'react/jsx-runtime': {}, 'react-native-reanimated': {},
  });
  for (const width of [300, 370, 640]) {
    for (let i = 0; i < 4; i++) {
      const [x, scale] = dockTransform(i, width / 4, 1);
      assert.equal(x.translateX, (i + 0.5) * width / 4 - 26);
      assert.equal(scale.scaleX, 1);
    }
  }
  assert.ok(dockTransform(1.5, 80, 0.5)[1].scaleX > 1);
});

test('全屏详情退出时保留内容，关闭只执行一次，减少动态效果直接关闭', () => {
  let closing = false, present = true, calls = 0, reduced = false;
  const { usePage } = loadWithAdapters('src/components/Page.js', {
    react: { useState: () => [closing, v => { closing = v; }], useEffect: fn => fn() },
    'react-native': {}, 'react/jsx-runtime': {}, 'react-native-reanimated': {},
    '../theme/ThemeContext': { useTheme: () => ({ reduced }) },
    './usePresence': (visible, skip, enter, exit) => {
      assert.deepEqual([visible, skip, enter, exit], [!closing, reduced, 260, 220]);
      return { present };
    },
  });
  const render = () => usePage(true, () => calls++);
  const page = render();
  page.close();
  page.close();
  assert.equal(render().closing, true);
  assert.equal(calls, 0);
  present = false;
  render();
  assert.equal(calls, 1);
  closing = false;
  reduced = true;
  render().close();
  assert.equal(calls, 2);
});

test('首次从我的进入统计向左取景，从专注进入反向，地图和减少动效保持静止', () => {
  const routes = ['Home', 'Travel', 'Insights', 'Profile'].map(name => ({ name, key: name }));
  let index, from, reduced, offset;
  const { Scene } = loadWithAdapters('src/components/Surface.js', {
    react: { useRef: current => ({ current }), useLayoutEffect: run => run() },
    'react/jsx-runtime': { jsx: () => null }, 'react-native-svg': {}, 'react-native': { StyleSheet: { create: s => s } },
    '../theme': {}, '../theme/ThemeContext': { useTheme: () => ({ reduced }) },
    '@react-navigation/native': {
      useRoute: () => routes[index],
      useNavigation: () => ({ getState: () => ({ routes, history: [routes[from], routes[index]] }) }),
      useNavigationState: select => select({ routes, index, history: [routes[from], routes[index]] }),
    },
    'react-native-reanimated': {
      createAnimatedComponent: v => v, useSharedValue: value => (offset = { value }),
      useAnimatedStyle: fn => fn(), withTiming: (_, opts) => { assert.equal(opts.duration, 200); return offset.value; },
    },
  });
  for (const [a, b, skip, expected] of [[3, 2, false, -12], [0, 2, false, 12], [3, 1, false, 0], [0, 3, true, 0]]) {
    from = a; index = b; reduced = skip;
    Scene({});
    assert.equal(offset.value, expected);
  }
});

test('个人页连续天数保留本地化语序和完整读屏文案，无记录不显示虚构天数', () => {
  const jsx = (type, props) => ({ type, props });
  const { Streak } = loadWithAdapters('src/components/ProfileVisuals.js', {
    react: { useRef: current => ({ current }), useLayoutEffect: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { Text: 'text', View: 'view' },
    'react-native-reanimated': {}, 'react-native-svg': {}, '../theme': require('../src/theme.js'),
    '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) }, './insights/RollingValue': 'number',
  });
  const { translate } = require('../src/i18n/translations.js');
  for (const lang of ['zh', 'en', 'ja-JP', 'fr-FR', 'de-DE', 'pt-BR', 'es-ES', 'ko-KR', 'zh-TW']) {
    const label = translate(lang, 'profile.streakDays', { n: 28 });
    const { props } = Streak({ label, children: 28, compact: true });
    assert.equal(props.accessibilityLabel, label);
    assert.equal(props.children[1].props.children, '28');
    assert.equal(props.children.filter(Boolean).map(child => child.props.children).join('').replaceAll(' ', ''), label.replaceAll(' ', ''));
  }
  assert.equal(Streak({ label: '开启探索第一天', children: 0 }).type, 'text');
});

test('一次跨三栏只拉伸一次，反向和落点无额外脉冲', () => {
  const { dockTransform } = loadWithAdapters('src/components/DockMotion.js', {
    react: {}, 'react/jsx-runtime': {}, 'react-native-reanimated': {},
  });
  for (const direction of [1, -1]) {
    const samples = Array.from({ length: 61 }, (_, i) =>
      dockTransform(direction === 1 ? i / 20 : 3 - i / 20, 80, i / 60)[1].scaleX);
    assert.equal(samples.filter((n, i) => n > samples[i - 1] && n > samples[i + 1]).length, 1);
    assert.equal(samples[30], 1.18);
  }
});

test('动态效果监听响应系统变化，过期查询和卸载后的回调不覆盖新值', async () => {
  const queue = [], events = {}, values = [];
  const listen = name => (event, fn) => {
    events[name] = fn;
    return { remove() { delete events[name]; } };
  };
  const { observeMotion } = loadWithAdapters('src/theme/ThemeContext.js', {
    react: { createContext() {} }, 'react/jsx-runtime': {}, 'react-native-reanimated': {},
    'react-native': { AccessibilityInfo: { addEventListener: listen('motion'),
      isReduceMotionEnabled: () => new Promise(resolve => queue.push(resolve)) },
      AppState: { addEventListener: listen('state') } },
    '@react-native-async-storage/async-storage': {}, '../theme': {}, '../storage/preferenceKeys': {},
  });
  const stop = observeMotion(v => values.push(v));
  events.motion(true);
  queue.shift()(false);
  await Promise.resolve();
  assert.deepEqual(values, [true]);
  events.state('active');
  queue.shift()(false);
  await Promise.resolve();
  events.state('active');
  stop();
  queue.shift()(true);
  await Promise.resolve();
  assert.deepEqual(values, [true, false]);
  assert.deepEqual(events, {});
});
