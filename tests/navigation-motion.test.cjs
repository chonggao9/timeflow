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

test('系统返回先取消本窗口未松开的手势，正常抬手和窗口卸载后不重复处理', () => {
  const events = [], queued = [], handlers = {};
  const jsx = (type, props) => ({ type, props });
  let cleanup;
  const gesture = {
    onTouchesDown(fn) { handlers.down = fn; return this; },
    onTouchesUp(fn) { handlers.up = fn; return this; },
    onFinalize(fn) { handlers.finalize = fn; return this; },
  };
  const {default: TouchModal} = loadWithAdapters('src/components/TouchModal.js', {
    react: { useMemo: fn => fn(), useRef: current => ({current}), useLayoutEffect: fn => {cleanup=fn();} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Modal:'modal', View:'view', StyleSheet:{create:x=>x} },
    'react-native-gesture-handler': { Gesture:{Manual:()=>gesture}, State:{ACTIVE:4,END:5} },
    'react-native-reanimated': {
      useSharedValue: value=>({value}), runOnUI: fn=>fn, runOnJS: fn=>()=>queued.push(fn),
      setGestureState: (tag,state)=>events.push([tag,state]),
    },
  });
  const modal=TouchModal({visible:true,onRequestClose:()=>events.push('close')});
  handlers.down({handlerTag:73});
  handlers.up({numberOfTouches:1},{fail:()=>assert.fail('仍有一指未松开')});
  modal.props.onRequestClose();
  modal.props.onRequestClose();
  queued.splice(0).forEach(fn=>fn());
  assert.deepEqual(events.splice(0),[[73,4],[73,5],'close']);
  handlers.down({handlerTag:74});
  handlers.up({numberOfTouches:0},{fail:()=>handlers.finalize()});
  modal.props.onRequestClose();
  queued.splice(0).forEach(fn=>fn());
  assert.deepEqual(events.splice(0),['close']);
  modal.props.onRequestClose();
  cleanup();
  queued.splice(0).forEach(fn=>fn());
  assert.deepEqual(events,[]);
});

test('业务页面统一使用 TouchModal，不直接挂载原生 Modal', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const raw = fs.globSync(['App.js', 'src/**/*.js'], { cwd: root })
    .filter(file => file.replace(/\\/g, '/') !== 'src/components/TouchModal.js')
    .filter(file => /<Modal\b/.test(fs.readFileSync(path.join(root, file), 'utf8')));
  assert.deepEqual(raw, []);
});

test('全屏详情退出时保留内容，关闭只执行一次，减少动态效果直接关闭', () => {
  let closing = false, present = true, calls = 0, reduced = false;
  const { usePage } = loadWithAdapters('src/components/Page.js', {
    react: { useState: () => [closing, v => { closing = v; }], useEffect: fn => fn() },
    'react-native': {}, 'react/jsx-runtime': {}, 'react-native-reanimated': {}, './TouchModal':'modal',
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

test('全屏页、弹窗和底部面板退出时，窗口和内容都不接管新手势', () => {
  const jsx = (type, props) => ({ type, props });
  const presence = loadWithAdapters('src/components/usePresence.js', { react: {}, 'react-native-reanimated': {} });
  const adapters = {
    react: { useRef: current => ({ current }), useLayoutEffect() {} }, './TouchModal':'modal',
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      Modal: 'modal', View: 'view', Platform: { OS: 'android' },
      StyleSheet: { create: styles => styles, absoluteFill: { position: 'absolute' } },
      useWindowDimensions: () => ({ width: 360 }),
    },
    'react-native-reanimated': {
      createAnimatedComponent: component => component,
      useAnimatedStyle: () => ({}), useSharedValue: value => ({ value }),
    },
    '../theme/ThemeContext': { useTheme: () => ({ colors: { shadow: {} }, layout: {} }) },
    './usePresence': { __esModule: true, ...presence, default: () => ({ present: true }) },
    '../theme': require('../src/theme.js'), './Surface': {}, '@expo/vector-icons': {}, '../i18n/LanguageContext': {},
  };
  const { default: Page } = loadWithAdapters('src/components/Page.js', adapters);
  const { Dialog } = loadWithAdapters('src/components/Controls.js', adapters);
  for (const render of [
    closing => Page({ page: { visible: true, closing } }),
    closing => Dialog({ visible: !closing }),
    closing => Dialog({ visible: !closing, sheet: true }),
  ]) {
    const [content, guard] = render(true).props.children;
    assert.equal(content.props.pointerEvents, 'none');
    assert.equal(guard.props.collapsable, false);
    assert.equal(guard.props.accessible, false);
    let stopped = false;
    const claimed = guard.props.onStartShouldSetResponderCapture({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true, 'Modal 不能在退出时成为响应者');
    assert.equal(claimed, false, '退出中的拦截层也不能成为响应者');
    const [reopened, overlay] = render(false).props.children;
    assert.equal(reopened.props.pointerEvents, 'auto');
    assert.ok(!overlay);
  }
});

test('退出动效没有完成回调时释放弹层，重新打开不被旧退出关闭', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let mounted = true, cleanup, animationEnd;
  const generation = { current: 0 }, progress = { value: 1 };
  const { default: usePresence } = loadWithAdapters('src/components/usePresence.js', {
    react: {
      useState: () => [mounted, value => { mounted = value; }],
      useRef: () => generation,
      useLayoutEffect: run => { cleanup?.(); cleanup = run(); },
    },
    'react-native-reanimated': {
      runOnJS: fn => fn,
      useSharedValue: () => progress,
      withTiming: (value, _options, callback) => {
        animationEnd = callback;
        return value;
      },
    },
  });
  const render = visible => usePresence(visible, false, 260, 220);
  assert.equal(render(true).present, true);
  assert.equal(render(false).present, true);
  animationEnd(false);
  t.mock.timers.tick(400);
  assert.equal(render(false).present, false);
  render(true);
  render(false);
  const oldEnd = animationEnd;
  render(true);
  oldEnd(true);
  t.mock.timers.tick(400);
  assert.equal(mounted, true);
  cleanup();
});

test('四个主页双向切换与重复点击时，正文原位显示，背景和内容不淡入', () => {
  const routes = ['Today', 'Home', 'Travel', 'Profile'].map(name => ({ name, key: name }));
  let index, from, reduced, offset;
  const { Scene } = loadWithAdapters('src/components/Surface.js', {
    react: { useRef: current => ({ current }), useLayoutEffect: run => run() },
    'react/jsx-runtime': { jsx: (type, props) => props }, 'react-native-svg': {}, 'react-native': { View: 'view' },
    '../theme': {}, '../theme/ThemeContext': { useTheme: () => ({ reduced }) },
    '@react-navigation/native': {
      useRoute: () => routes[index],
      useNavigation: () => ({ getState: () => ({ routes, history: [routes[from], routes[index]] }) }),
      useNavigationState: select => select({ routes, index, history: [routes[from], routes[index]] }),
    },
    'react-native-reanimated': {
      createAnimatedComponent: v => v, useSharedValue: value => (offset = { value }),
      // 停在动画起点，避免只检查回到原位后的样式。
      useAnimatedStyle: fn => fn(), withTiming: () => offset.value,
    },
  });
  const { createThemeColors } = require('../src/theme.js');
  for (reduced of [false, true]) for (const dark of [false, true]) {
    const style = { flex: 1, backgroundColor: createThemeColors(dark).background, paddingTop: 24 };
    for (from of routes.keys()) for (index of routes.keys()) {
      const children = routes[index].name;
      const page = Scene({ style, children });
      const { transform = [], opacity = 1, ...layout } = Object.assign({}, ...[page.style].flat());
      const shift = transform.find(item => 'translateX' in item)?.translateX ?? 0;
      assert.deepEqual([shift, opacity], [0, 1], routes[from].name + ' → ' + children);
      assert.deepEqual(layout, style);
      assert.equal(page.children, children);
    }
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
