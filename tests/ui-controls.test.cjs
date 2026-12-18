const test = require('node:test');
const assert = require('node:assert/strict');
const { createThemeColors, layoutForWidth } = require('../src/theme.js');

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  return hex.slice(1).match(/../g).reduce((sum, part, i) => {
    const c = parseInt(part, 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
}

function checkContrast(fg, bg) {
  const [low, high] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
  assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `low contrast: ${fg} / ${bg}`);
}

for (const dark of [false, true]) {
  test(`text contrast: Apple / ${dark ? 'dark' : 'light'}`, () => {
    const c = createThemeColors(dark);
    for (const bg of [c.card, c.background, c.surfaceSecondary, c.primaryTint]) {
      for (const fg of [c.textPrimary, c.textSecondary, c.primaryStrong, c.primary]) checkContrast(fg, bg);
    }
    checkContrast(c.onPrimary, c.primary);
    checkContrast(c.onPrimary, c.primaryStrong);
    checkContrast(c.onError, c.err);
    checkContrast(c.onFeedback, c.feedback);
    checkContrast(c.feedbackAction, c.feedback);
    for (const key of ['success', 'err', 'warn', 'info']) {
      checkContrast(c[key], c[key + 'Bg']);
      checkContrast(c[key], c.card);
    }
  });
}

test('Apple defaults, immersive colors and accessible heat levels', () => {
  const light = createThemeColors();
  const dark = createThemeColors(true);
  const running = createThemeColors(true, true);
  assert.deepEqual([light.background, dark.background, running.background], ['#F5F6FA', '#090B10', '#070911']);
  for (const c of [light, dark, running]) {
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

function controls(file, dark = false) {
  const source = fs.readFileSync(require.resolve('../src/components/' + file + '.js'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const colors = createThemeColors(dark);
  const modules = {
    react: { ...require('react'), useRef: current => ({ current }) },
    'react-native': {
      StyleSheet: { create: styles => styles }, Platform: { OS: 'android' },
      KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', ScrollView: 'ScrollView',
      TouchableOpacity: 'TouchableOpacity', Text: 'Text', TextInput: 'TextInput',
      View: 'View', ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable',
    },
    '../Surface': { Touch: 'TouchableOpacity', Gradient: 'Gradient' },
    './Surface': { Touch: 'TouchableOpacity', Gradient: 'Gradient', Sheet: 'Sheet' },
    '../theme': { radius },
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
      const [mask, panel] = modal.props.children.props.children;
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
      metric, selected: 0, onSelect: index => selections.push(index),
      bars: [{ label: 'Mon', count: 2, mins: 25 }, { label: 'Tue', count: 0, mins: 0 }],
    });
    const [summary, row] = chart.props.children;
    assert.equal(summary.props.accessibilityLiveRegion, 'polite');
    const [first, next] = row.props.children;
    const offsets = [];
    row.props.ref.current = { scrollTo: ({ x }) => offsets.push(x) };
    first.props.onLayout({ nativeEvent: { layout: { x: 240, width: 48 } } });
    assert.deepEqual(offsets, [144]);
    assert.equal(next.props.onLayout, undefined);
    checkButton(first.props, metric === 'mins' ? 'Mon, 25 min' : 'Mon, 2 check-ins', 48);
    assert.equal(first.props.accessibilityState.selected, true);
    assert.equal(next.props.accessibilityState.selected, false);
    first.props.onPress();
    next.props.onPress();
    assert.deepEqual(selections, [null, 1]);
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
