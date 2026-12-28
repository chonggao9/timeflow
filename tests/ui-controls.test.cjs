const test = require('node:test');
const assert = require('node:assert/strict');
const { createThemeColors, dialInk, layoutForWidth } = require('../src/theme.js');

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  return hex.slice(1).match(/../g).reduce((sum, part, i) => {
    const c = parseInt(part, 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
}

function overlay(fg, bg, opacity) {
  return '#' + bg.slice(1).replace(/../g, (hex, i) =>
    Math.round(parseInt(hex, 16) * (1 - opacity) + parseInt(fg.slice(i + 1, i + 3), 16) * opacity)
      .toString(16).padStart(2, '0'));
}

function checkContrast(fg, bg) {
  const [low, high] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
  assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `low contrast: ${fg} / ${bg}`);
}

for (const dark of [false, true]) {
  test(`暖纸与暮蓝 · ${dark ? '深色' : '浅色'} 的正文、状态、表盘与品牌色`, () => {
    const c = createThemeColors(dark);
    assert.deepEqual([c.background, c.card, c.surfaceSecondary], dark
      ? ['#191F2B', '#242D3B', '#303A49'] : ['#F1EFEA', '#FAF8F4', '#E9E7E2']);
    assert.deepEqual(c.gradient, ['#2B50EC', '#4F46E5']);
    for (const bg of [c.success, c.textSecondary, c.warn]) checkContrast(c.onStatus, bg);
    for (const bg of [c.card, c.travelTint, c.background]) checkContrast(c.travel, bg);
    checkContrast(c.textSecondary, c.travelTint);
    for (const [fg, bg] of [[c.blue, c.track], [c.primary, c.track], [c.travel, c.track],
      [c.outline, c.surfaceSecondary], [c.blue, c.land], [c.accent, c.land]]) {
      const [low, high] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
      assert.ok((high + 0.05) / (low + 0.05) >= 3, fg + ' / ' + bg);
    }
    for (const bg of c.wash) checkContrast(c.textSecondary, bg);
    for (const stop of c.gradient) checkContrast(c.white, overlay(c.charge, stop, 0.35));
    assert.equal(c.panel.backgroundColor, c.card);
    assert.equal(c.glass, c.card);
    const running = createThemeColors(dark, true);
    assert.equal(running.background, dark ? '#151C28' : c.background);
    for (const bg of [c.card, c.background, running.background, c.surfaceSecondary, c.primaryTint]) {
      for (const fg of [c.textPrimary, c.textSecondary, c.primaryStrong, c.primary]) checkContrast(fg, bg);
    }
    for (const key of ['success', 'err', 'warn', 'info']) {
      checkContrast(c[key], c[key + 'Bg']);
      checkContrast(c[key], c.card);
    }
    checkContrast(c.onPrimary, c.primary);
    checkContrast(c.onError, c.err);
    checkContrast(c.feedbackAction, c.feedback);
    const categories = require('../src/utils/focusCategories.js').FOCUS_CATEGORIES;
    for (const { color } of [...categories, { color: c.accent }]) {
      const ink = dialInk(color, dark);
      for (const bg of [c.card, c.background, running.background]) {
        const halo = overlay(color, bg, 0.17);
        const track = overlay(c.textPrimary, halo, 0.06);
        for (const stroke of [ink, color === c.accent ? c.accent : c.primary2]) {
          const [low, high] = [luminance(stroke), luminance(track)].sort((a, b) => a - b);
          assert.ok((high + 0.05) / (low + 0.05) >= 3, stroke + ' / ' + track);
        }
      }
    }
  });

  test(`text contrast: TimeFlow / ${dark ? 'dark' : 'light'}`, () => {
    const c = createThemeColors(dark);
    for (const bg of [c.card, c.background, c.surfaceSecondary, c.primaryTint]) {
      for (const fg of [c.textPrimary, c.textSecondary, c.primaryStrong, c.primary]) checkContrast(fg, bg);
    }
    checkContrast(c.onPrimary, c.primary);
    checkContrast(c.onPrimary, c.primaryStrong);
    checkContrast(c.onPrimary, c.success);
    checkContrast(c.onError, c.err);
    checkContrast(c.onFeedback, c.feedback);
    checkContrast(c.feedbackAction, c.feedback);
    for (const key of ['success', 'err', 'warn', 'info']) {
      checkContrast(c[key], c[key + 'Bg']);
      checkContrast(c[key], c.card);
    }
  });
}

test('显示密度变化期间弹层以实测根视图为上限，尺寸同步后解除限制', () => {
  const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
  let width = 480;
  const { ThemeProvider } = loadWithAdapters('src/theme/ThemeContext.js', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    react: { ...require('react'), useEffect() {}, useMemo: fn => fn(), useCallback: fn => fn,
      useState: value => [value, () => {}] },
    'react-native': { useColorScheme: () => 'light', useWindowDimensions: () => ({ width }) },
    'react-native-reanimated': { useReducedMotion: () => false },
    '@react-native-async-storage/async-storage': {},
    '../theme': require('../src/theme.js'), '../storage/preferenceKeys': require('../src/storage/preferenceKeys.js'),
  });
  const render = viewport => ThemeProvider({ viewport }).props.value;
  assert.equal(render().modalBounds, undefined);
  const small = { width: 320, height: 640 };
  assert.deepEqual(render(small).modalBounds, { maxWidth: 320, maxHeight: 640 });
  assert.equal(render(small).layout, layoutForWidth(320));
  width = 320;
  assert.equal(render(small).modalBounds, undefined);
  assert.equal(render({ width: 600, height: 900 }).modalBounds, undefined);
});

test('专注沉浸效果遵循手动外观和系统变化，不改写偏好', async () => {
  const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
  let scheme = 'light', cursor;
  const state = [], writes = [];
  const { ThemeProvider } = loadWithAdapters('src/theme/ThemeContext.js', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    react: {
      ...require('react'), useEffect() {}, useMemo: fn => fn(), useCallback: fn => fn,
      useState(initial) {
        const i = cursor++;
        state[i] ??= initial;
        return [state[i], value => { state[i] = value; }];
      },
    },
    'react-native': { useColorScheme: () => scheme, useWindowDimensions: () => ({ width: 320 }) },
    'react-native-reanimated': { useReducedMotion: () => false },
    '@react-native-async-storage/async-storage': {
      setItem: (_, value) => writes.push(value), removeItem: () => writes.push('system'),
    },
    '../theme': require('../src/theme.js'), '../storage/preferenceKeys': require('../src/storage/preferenceKeys.js'),
  });
  const render = () => {
    cursor = 0;
    return ThemeProvider({}).props.value;
  };
  const check = dark => {
    const { isDark, colors } = render();
    assert.equal(isDark, dark);
    assert.equal(colors.background, dark ? '#151C28' : '#F1EFEA');
  };
  render().setImmersive(true);
  check(false);
  scheme = 'dark';
  check(true);
  await render().setTheme('light');
  check(false);
  scheme = 'light';
  await render().setTheme('dark');
  check(true);
  render().setImmersive(false);
  assert.equal(render().colors.background, '#191F2B');
  assert.deepEqual(writes, ['light', 'dark']);
  assert.deepEqual(createThemeColors(false, true), createThemeColors(false));
});

test('TimeFlow defaults, immersive colors and accessible heat levels', () => {
  const light = createThemeColors();
  const dark = createThemeColors(true);
  const running = createThemeColors(true, true);
  assert.deepEqual([light.background, dark.background, running.background], ['#F1EFEA', '#191F2B', '#151C28']);
  for (const c of [light, dark, running]) {
    c.travelHeat.forEach((bg, level) => checkContrast(level >= 3 ? c.onPrimary : c.textPrimary, bg));
    checkContrast(c.onPrimary, c.travel);
    checkContrast(c.onPrimary, c.primaryStrong);
    for (const [tint, ink] of [[c.travelTint, c.travel], [c.primaryTint, c.primaryStrong]]) {
      for (const bg of [c.card, tint]) {
        checkContrast(c.textPrimary, overlay(ink, bg, 0.1));
        checkContrast(ink, overlay(ink, bg, 0.1));
      }
    }
    c.heat.forEach((bg, level) => checkContrast(level >= 3 ? c.onPrimary : c.textPrimary, bg));
    for (const bg of [c.background, c.card, c.surfaceSecondary, c.primaryTint]) {
      for (const fg of [c.textPrimary, c.textSecondary, c.primaryStrong]) checkContrast(fg, bg);
    }
  }
});

test('旧皮肤值可随备份往返，不再提供界面切换标志', () => {
  const { buildPackage, validatePackage } = require('../src/backup/format.js');
  const { SKIN_KEY, THEME_KEY } = require('../src/storage/preferenceKeys.js');
  const prefs = { [SKIN_KEY]: 'coral', [THEME_KEY]: 'dark' };
  const result = validatePackage(JSON.stringify(buildPackage({}, prefs)));
  assert.deepEqual(result.pkg.data.prefs, prefs);
  assert.equal('apple' in createThemeColors(), false);
});

// Transpile the real JSX. Only native hosts and context hooks are replaced.
const fs = require('node:fs');
const ts = require('typescript');
const { radius } = require('../src/theme.js');

function controls(file, dark = false, window = { width: 375, fontScale: 1 }) {
  const source = fs.readFileSync(require.resolve('../src/components/' + file + '.js'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const colors = createThemeColors(dark);
  const modules = {
    react: { ...require('react'), useRef: current => ({ current }), useState: x => [x, () => {}], useLayoutEffect() {} },
    './usePresence': visible => ({ present: visible, progress: { value: 1 } }), './TouchModal':'Modal',
    'react-native': {
      useWindowDimensions: () => window,
      StyleSheet: { create: styles => styles }, Platform: { OS: 'android' },
      KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', ScrollView: 'ScrollView',
      TouchableOpacity: 'TouchableOpacity', Text: 'Text', TextInput: 'TextInput',
      View: 'View', ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable',
    },
    './FeedbackMotion': {},
    'react-native-reanimated': { createAnimatedComponent: c => c, ScrollView: 'ScrollView', View: 'animated', Text: 'AnimatedText', FadeIn: { duration: () => null },
      useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn, useAnimatedScrollHandler: fn => fn, withTiming: x => x },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path', Circle: 'Circle' },
    './RollingValue': 'RollingValue',
    '../Surface': { Touch: 'TouchableOpacity', Gradient: 'Gradient' },
    './Surface': { Touch: 'TouchableOpacity', Gradient: 'Gradient', Sheet: 'Sheet' },
    '../theme': { radius }, '../../theme': { radius }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '../../theme/ThemeContext': { useTheme: () => ({ colors, layout: layoutForWidth(375) }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: (key, params) => params ? params.n + ' check-ins' : 'min' }) },
    '../theme/ThemeContext': { useTheme: () => ({ colors, layout: layoutForWidth(375) }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: key => key }) },
  };
  const exports = {};
  new Function('require', 'exports', outputText)(id => modules[id], exports);
  return exports;
}

function checkButton(props, label, height) {
  const style = Object.assign({}, ...[props.style].flat());
  assert.ok(style.minWidth >= 48 && style.minHeight >= height, 'touch size');
  assert.equal(style.height, undefined);
  assert.equal(props.accessibilityRole, 'button');
  assert.equal(props.accessibilityLabel, label);
}

test('shared buttons retain contrast, labels, touch size and loading state', () => {
  for (const dark of [true, false]) {
    const { Btn } = controls('Controls', dark);
    for (const variant of ['primary', 'ghost', 'danger', 'dangerFill']) {
      for (const disabled of [false, true]) {
        const { props } = Btn({ label: 'Save', variant, disabled });
        checkButton(props, 'Save', 48);
        assert.equal(Object.assign({}, ...props.style).minHeight, 48);
        assert.equal(props.accessibilityState.disabled, disabled);
        const bg = Object.assign({}, ...props.style).backgroundColor;
        const layers = props.children.props.children;
        if (Array.isArray(layers)) {
          const [gradient, shade, text] = layers;
          const fg = Object.assign({}, ...text.props.style).color;
          const rgba = shade.props.style[1].backgroundColor.match(/[\d.]+/g).map(Number);
          for (const stop of gradient.props.stops) {
            const mixed = stop.slice(1).replace(/../g, (hex, i) =>
              Math.round(parseInt(hex, 16) * (1 - rgba[3]) + rgba[i / 2] * rgba[3]).toString(16).padStart(2, '0'));
            checkContrast(fg, '#' + mixed);
          }
        } else {
          const fg = Object.assign({}, ...props.children.props.style).color;
          checkContrast(fg, bg === 'transparent' ? createThemeColors(dark).card : bg);
        }
      }
    }
    const loading = Btn({ label: 'Save', loading: true }).props;
    checkButton(loading, 'Save', 48);
    assert.equal(Object.assign({}, ...loading.style).minHeight, 48);
    assert.equal(loading.disabled, true);
    assert.deepEqual(loading.accessibilityState, { disabled: true, busy: true });
  }
});

test('text fields preserve native editing options and modal back respects busy state', () => {
  const { Field, Dialog } = controls('Controls');
  const field = Field({ label: 'Password', secureTextEntry: true }).props;
  assert.equal(field.accessibilityLabel, 'Password');
  assert.equal(field.secureTextEntry, true);
  assert.ok(Object.assign({}, ...field.style).minHeight >= 48);
  for (const sheet of [false, true]) {
    let closed = 0;
    for (const busy of [true, false]) {
      const modal = Dialog({ sheet, busy, visible: true, onClose: () => closed++ });
      modal.props.onRequestClose();
      assert.equal(closed, busy ? 0 : 1);
      const [content, guard] = modal.props.children;
      assert.ok(!guard);
      const [mask, panel] = content.props.children;
      assert.equal(mask.props.disabled, busy);
      assert.equal(mask.props.accessible, false);
      assert.equal(panel.props.children.type, 'ScrollView');
      assert.equal(panel.props.children.props.contentContainerStyle.padding, 16);
      if (!sheet) assert.equal(panel.props.style[0].maxHeight, '85%');
    }
  }
});

test('undo is reachable, actionable and rejects undersized or unlabelled controls', () => {
  const { UndoNotice } = controls('Feedback');
  let called = 0;
  const [message, button] = UndoNotice({ message: 'Saved', onUndo: () => called++ }).props.children;
  assert.equal(message.props.accessibilityLiveRegion, 'polite');
  assert.equal(message.props.numberOfLines, undefined);
  checkButton(button.props, 'common.undo', 48);
  button.props.onPress();
  assert.equal(called, 1);
  assert.throws(() => checkButton({ ...button.props, style: { minWidth: 48, minHeight: 44 } }, 'common.undo', 48), /touch size/);
  assert.throws(() => checkButton({ ...button.props, accessibilityLabel: undefined }, 'common.undo', 48), assert.AssertionError);
  assert.throws(() => checkContrast('#FFFFFF', '#FF7A6E'), /low contrast/);
});

test('trend columns report units, selection and drilldown index for both metrics', () => {
  const TrendBars = controls('insights/TrendBars').default;
  for (const metric of ['mins', 'count']) {
    const selections = [];
    const chart = TrendBars({
      metric, shownCharts: new Set(), selected: 0, onSelect: index => selections.push(index),
      bars: [{ label: 'Mon', count: 2, mins: 25 }, { label: 'Tue', count: 0, mins: 0 }],
    });
    const [summary, row] = chart.props.children;
    const bubble = summary.props.children[1];
    assert.equal(bubble.props.children.props.accessibilityLiveRegion, 'polite');
    assert.equal(bubble.props.style[0].position, 'absolute');
    const [first, next] = row.props.children;
    const offsets = [];
    row.props.ref.current = { scrollTo: ({ x }) => offsets.push(x) };
    first.props.onLayout({ nativeEvent: { layout: { x: 240, width: 48 } } });
    assert.deepEqual(offsets, [144]);
    next.props.onLayout({ nativeEvent: { layout: { x: 288, width: 48 } } });
    assert.deepEqual(offsets, [144]);
    chart.props.onLayout({ nativeEvent: { layout: { width: 180 } } });
    bubble.props.onLayout({ nativeEvent: { layout: { width: 100 } } });
    const position = bubble.props.style[2];
    for (const [x, left] of [[144, 70], [110, 80], [250, 0]]) {
      row.props.onScroll({ contentOffset: { x } });
      assert.equal(position().transform[0].translateX, left);
    }
    row.props.onScroll({ contentOffset: { x: 280 } });
    assert.equal(position().opacity, 0);
    checkButton(first.props, metric === 'mins' ? 'Mon, 25 min' : 'Mon, 2 check-ins', 48);
    assert.equal(first.props.accessibilityState.selected, true);
    const selectedStyle = Object.assign({}, ...first.props.style);
    assert.equal(selectedStyle.borderColor, metric === 'mins' ? createThemeColors().primary : createThemeColors().travel);
    assert.ok(selectedStyle.borderWidth >= 1);
    assert.equal(Object.assign({}, ...next.props.style).borderColor, 'transparent');
    assert.equal(next.props.accessibilityState.selected, false);
    first.props.onPress();
    next.props.onPress();
    assert.deepEqual(selections, [null, 1]);
  }
});

test('统计标题可换行，窄屏和大字显示单列', () => {
  for (const [width, fontScale, direction] of [[320, 1, 'column'], [320, 1.5, 'column'], [393, 1.5, 'column'], [393, 1, 'row'], [600, 1, 'row']]) {
    const { default: Bento } = controls('insights/Bento', false, { width, fontScale });
    for (const travel of [true, false]) {
      const data = ['Duration', 'Count', 'Other'].map(label => [label, '10h 35m', 'detail', 'time-outline']);
      const [gradient, art, lead, row] = Bento({ items: data, travel, amounts: [38100] }).props.children;
      const c = createThemeColors();
      assert.deepEqual(gradient.props.stops, [travel ? c.travelTint : c.primaryTint, c.card]);
      assert.equal(art.props.pointerEvents, 'none');
      assert.equal(row.props.style.flexDirection, direction);
      assert.equal(row.props.children.length, 2);
      assert.equal(lead.props.accessibilityLabel, 'Duration, 10h 35m, detail');
      for (const card of [lead, ...row.props.children]) {
        assert.equal(card.props.children[0].props.children[1].props.numberOfLines, undefined);
        const value = card.props.children[1].props;
        assert.ok(value.style.fontSize >= (card === lead ? 36 : 21));
        assert.equal(value.unitSize, card === lead ? 17 : undefined);
      }
    }
  }
});

test('窗口宽度跨过 360 和 400 dp 时调整间距，标题与列表字号保持一致', () => {
  const { typography } = require('../src/theme.js');
  assert.deepEqual(typography.pageTitle, { fontSize: 22, fontWeight: '600' });
  assert.deepEqual(typography.row, { fontSize: 14, fontWeight: '500' });
  for (const [width, inset, gap] of [
    [320, 12, 10], [359, 12, 10], [360, 16, 12], [399, 16, 12], [400, 18, 14],
  ]) {
    assert.deepEqual(layoutForWidth(width), { inset, gap });
  }
});

test('趋势柱延迟每列 24ms，封顶 144ms，400ms 到顶，减少动画直接显示', () => {
  const { barScale } = controls('insights/TrendBars');
  assert.equal(barScale(0, 0), 0);
  assert.equal(barScale(24, 1), 0);
  assert.ok(barScale(200, 1) > 0 && barScale(200, 1) < barScale(200, 0));
  assert.equal(barScale(400, 0), 1);
  assert.equal(barScale(544, 60), 1);
  assert.equal(barScale(0, 2, true), 1);
});
