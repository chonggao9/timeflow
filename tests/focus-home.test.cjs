const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeFocus, computeFocusMetrics } = require('../src/utils/analytics.js');
const { translate } = require('../src/i18n/translations.js');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('提醒说明的系统返回只关闭弹窗，明确选择跳过授权才开始', () => {
  const source = require('node:fs').readFileSync('src/components/PomodoroTimer.js', 'utf8');
  assert.match(source, /visible=\{focused && showPermDialog\} onClose=\{\(\) => setShowPermDialog\(false\)\}/);
  assert.match(source, /label=\{t\('pomodoro.permLater'\)\} onPress=\{handleDismissPermAndStart\}/);
  assert.match(source, /handleDismissPermAndStart = useCallback\(\(\) => \{\s*setShowPermDialog\(false\);\s*executeStartFocus\(\);/);
});

test('首页与统计共用累计规则，提前结束只计时长', () => {
  const rows = [{ duration: 120, timestamp: 1 }, { partial: 1, duration: 90, timestamp: 2 }];
  const summary = summarizeFocus(rows);
  assert.equal(summary.completedPomodoros, 1);
  assert.equal(summary.totalDurationSec, 210);
  assert.equal(summarizeFocus([]).totalDurationSec, 0);
  assert.equal(computeFocusMetrics(rows).completedPomodoros, summary.completedPomodoros);
  assert.equal(translate('en', 'insights.rangeTotalPomodoros', { n: 1 }), '1 Pomodoro in total');
});

test('专注首页时长范围 2–120 分钟，历史入口唯一，目标与分类仅在完成时应用', () => {
  const state = [];
  let cursor;
  const jsx = (type, props) => ({ type, props });
  const selected = [];
  const changes = [];
  const openHistory = () => changes.push('history');
  const { default: Idle } = loadWithAdapters('src/components/pomodoro/FocusIdleView.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useEffect() {}, useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    } },
    'react-native': {
      StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ height: 600, width: 320 }),
      TouchableOpacity: 'press', Text: 'text', TextInput: 'input',
    },
    'react-native-reanimated': {}, 'react-native-gesture-handler': {}, '@expo/vector-icons': {},
    '../Controls': { Btn: 'btn', Field: 'field', Dialog: 'dialog' },
    '../../utils/focusRules': require('../src/utils/focusRules.js'),
    '../../utils/focusCategories': require('../src/utils/focusCategories.js'), '../../pomodoro/engine': require('../src/pomodoro/engine.js'),
    '../../theme': require('../src/theme.js'),
    './FocusDial': { default: 'dial', __esModule: true }, '../Surface': { Touch: 'press' },
  });
  function render() {
    cursor = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      if (node.type !== 'dialog' || node.props.visible) visit(node.props.children);
    }
    visit(Idle({ colors: {}, selectedCategoryMeta: { color: '#3A62D8', name: 'Work' }, t: (key, params) => translate('en', key, params), durationMin: 37,
      todayCount: 0, goalName: 'Read', category: 'work', onOpenHistory: openHistory,
      onChangeGoal: goal => changes.push(goal), onSelectCategory: key => changes.push(key), onSelectDuration: value => selected.push(value) }));
    return nodes;
  }
  const minutes = () => render().filter(n => n.type === 'press' && /^\d+ min$/.test(n.props.accessibilityLabel))
    .map(n => parseInt(n.props.accessibilityLabel, 10));
  const presets = render().filter(n => n.type === 'press' && n.props.accessibilityState?.selected != null);
  assert.deepEqual(presets.map(n => n.props.children[0].props.children), [5, 15, 25, 45, 37]);
  presets.at(-1).props.onPress();
  assert.deepEqual(minutes(), [2, 10, 20, 30, 60, 90, 120]);
  for (const min of [2, 120]) {
    render().find(n => n.props.accessibilityLabel === min + ' min').props.onPress();
    presets.at(-1).props.onPress();
  }
  for (const input of ['1', '121', '2.5', '37']) {
    render().find(n => n.type === 'field').props.onChangeText(input);
    render().find(n => n.props.label === translate('en', 'common.confirm')).props.onPress();
  }
  assert.deepEqual(selected, [2, 120, 37]);
  const dial = render().find(n => n.type === 'dial');
  assert.equal(dial.props.time, '37:00');
  assert.equal(dial.props.ratio, undefined);
  assert.match(dial.props.goal, /[0-9]{2}:[0-9]{2}/);
  assert.equal(render().filter(n => n.props.children === 'Read').length, 1);
  const [unit, arrow] = presets.at(-1).props.children[1].props.children;
  assert.equal(unit.props.children, 'min');
  assert.equal(arrow.props.name, 'chevron-down');
  dial.props.onEdit();
  assert.equal(render().filter(n => n.props.accessibilityRole === 'radio').length, 6);
  assert.equal(render().filter(n => n.props.onPress === openHistory).length, 1);
  const categories = require('../src/utils/focusCategories.js').FOCUS_CATEGORIES;
  const index = categories.findIndex(c => c.key !== 'work');
  const edit = () => {
    render().find(n => n.type === 'field' && n.props.clearable).props.onChangeText('Code');
    render().filter(n => n.props.accessibilityRole === 'radio')[index].props.onPress();
    assert.deepEqual(changes, []);
  };
  edit();
  render().find(n => n.type === 'dialog' && n.props.visible).props.onClose();
  dial.props.onEdit();
  assert.equal(render().find(n => n.type === 'field' && n.props.clearable).props.value, 'Read');
  edit();
  render().find(n => n.props.label === translate('en', 'common.done')).props.onPress();
  assert.deepEqual(changes, ['Code', categories[index].key]);
});

test('背景声音显示八个本地化名称，小屏或大字切换两列，关闭不误选', () => {
  const jsx = (type, props) => ({ type, props });
  for (const [lang, width, fontScale, columns] of [
    ['zh', 360, 1, 4], ['en', 390, 1, 4], ['zh', 320, 1, 2], ['en', 390, 1.5, 2],
  ]) {
    let open = false;
    const selected = [];
    const { default: Picker } = loadWithAdapters('src/components/pomodoro/AmbientPicker.js', {
      'react/jsx-runtime': { jsx, jsxs: jsx },
      react: { useState: () => [open, next => { open = next; }], useEffect() {} },
      'react-native': { StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ width, fontScale }) },
      '@expo/vector-icons': {}, '../Surface': { Touch: 'press' }, '../Controls': { Dialog: 'dialog' },
      '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
      '../../i18n/LanguageContext': { useI18n: () => ({ t: key => translate(lang, key) }) },
    });
    const render = () => Picker({ value: 'rain', onSelect: key => selected.push(key) }).props.children;
    render()[0].props.onPress();
    const dialog = render()[1].props;
    assert.equal(dialog.visible, true);
    const rows = dialog.children[1].filter(Boolean);
    assert.ok(rows.every(row => row.props.children.length === columns));
    const items = rows.flatMap(row => row.props.children.map(item => item.props));
    assert.deepEqual(items.map(item => item.children[2].props.children), lang === 'zh'
      ? ['无声', '咖啡厅', '雨声', '海浪', '森林', '篝火', '火车', '溪流']
      : ['Mute', 'Café', 'Rain', 'Waves', 'Forest', 'Campfire', 'Train', 'Stream']);
    assert.deepEqual(items.filter(item => item.accessibilityState.checked).map(item => item.accessibilityLabel),
      [lang === 'zh' ? '雨声' : 'Rain']);
    dialog.onClose();
    assert.equal(open, false);
    assert.deepEqual(selected, []);
    render()[0].props.onPress();
    items[7].onPress();
    assert.deepEqual(selected, ['stream']);
    assert.equal(open, false);
  }
});

test('预计结束时间按本地时钟计算，跨日后重新判断明天', () => {
  const { focusEndLabel } = require('../src/utils/focusRules.js');
  const t = (key, params) => translate('zh', key, params);
  const now = new Date(2026, 11, 31, 23, 30).getTime();
  assert.equal(focusEndLabel(t, now, now + 25 * 60000), '预计 23:55 结束');
  assert.equal(focusEndLabel(t, now, now + 30 * 60000), '预计明天 00:00 结束');
  const end = now + 120 * 60000;
  assert.equal(focusEndLabel(t, now, end), '预计明天 01:30 结束');
  assert.equal(focusEndLabel(t, now + 31 * 60000, end), '预计 01:30 结束');
});

test('休息期间提示不轮播，减少动态效果时关闭呼吸，保留跳过', () => {
  const jsx = (type, props) => ({ type, props });
  const { default: Rest } = loadWithAdapters('src/components/pomodoro/FocusRestView.js', {
    react: {}, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': {},
    '../Controls': { Btn: 'btn' }, './FocusDial': 'dial',
  });
  const skip = () => {};
  const render = restTimeLeftSec => Rest({ t: k => k, colors: {}, insets: { top: 0 }, totalSec: 300,
    restTimeLeftSec, formatTime: String, reduceMotion: true, onSkipRest: skip, tipIndex: 1 }).props.children;
  assert.equal(render(300)[1].props.children, 'pomodoro.restTipLookFar');
  assert.equal(render(1)[1].props.children, render(300)[1].props.children);
  assert.equal(render(300)[0].props.breathe, false);
  assert.equal(render(300)[2].props.children.props.onPress, skip);
});

test('待机细环无进度指针，运行显示剩余比例，暂停或减少动态效果停止呼吸', () => {
  let reduced = false, repeats = 0, timings = 0;
  const durations = [];
  let refs = [], slot = 0;
  const jsx = (type, props) => ({ type, props });
  const { default: Dial } = loadWithAdapters('src/components/pomodoro/FocusDial.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, react: { useEffect: fn => fn(), useRef: current => refs[slot++] ??= { current } },
    'react-native': { StyleSheet: {}, useWindowDimensions: () => ({ width: 320 }) },
    'react-native-svg': { Circle: 'circle', Path: 'path' },
    'react-native-reanimated': {
      createAnimatedComponent: type => type, useAnimatedProps: fn => fn(),
      useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn(),
      withRepeat: value => { repeats++; return value; }, withTiming: (value, opts) => { timings++; durations.push(opts.duration); return value; },
    },
    '../../theme': require('../src/theme.js'), '../Surface': {},
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {}, reduced }) },
  });
  function circles(props, update = false) {
    slot = 0;
    if (!update) refs = [];
    const found = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (node?.type === 'circle') found.push(node.props);
      if (node?.props) visit(node.props.children);
    }
    visit(Dial({ color: '#3A62D8', ...props }));
    return found.map(c => ({ ...c, ...c.animatedProps }));
  }
  assert.deepEqual(circles({}).filter(c => c.r === 120).map(c => c.strokeWidth), [2]);
  circles({ time: '45:00' }, true);
  assert.ok(durations.includes(220));
  const arc = circles({ ratio: 0.25, breathe: true }).find(c => c.strokeDasharray);
  assert.equal(arc.strokeDashoffset, arc.strokeDasharray[0] * 0.75);
  assert.equal(repeats, 1);
  const extended = circles({ ratio: 0.5, paused: true }, true);
  assert.equal(extended.find(c => c.strokeDasharray).strokeDashoffset, arc.strokeDasharray[0] / 2);
  assert.equal(extended.find(c => c.r === 5.5).cy, 251);
  assert.ok(durations.includes(400));
  assert.equal(circles({ ratio: 0, paused: true }).find(c => c.r === 5.5).cy, 11);
  assert.equal(repeats, 1);
  assert.ok(durations.includes(4000));
  assert.ok(durations.includes(450));
  circles({ ratio: 0.25, breathe: true }, true);
  assert.ok(durations.includes(350));
  assert.ok(durations.includes(300));
  const complete = circles({ ratio: 1, completed: true });
  assert.ok(complete.some(c => c.r === 18 && c.cy === 18));
  assert.ok(!complete.some(c => c.strokeDasharray || c.r === 5.5));
  assert.ok(complete.some(c => c.r === 18 && c.strokeOpacity === 0));
  assert.ok(durations.includes(600));
  const before = timings;
  const beforeRepeats = repeats;
  circles({ ratio: 0.5, reduceMotion: true, breathe: true });
  assert.equal(timings, before);
  reduced = true;
  circles({ ratio: 0.25, breathe: true });
  assert.equal(timings, before);
  assert.equal(repeats, beforeRepeats);
});

test('专注待机页自定义时长、目标编辑与背景声音共用互斥槽，不叠开弹层', () => {
  const jsx = (type, props) => ({ type, props });
  const state = [];
  let cursor;
  let owner = null;
  const acquireSheet = name => {
    if (owner && owner !== name) return false;
    owner = name;
    return true;
  };
  const releaseSheet = name => {
    if (owner === name) owner = null;
  };
  const { default: Idle } = loadWithAdapters('src/components/pomodoro/FocusIdleView.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useEffect() {},
      useState(initial) {
        const i = cursor++;
        if (!(i in state)) state[i] = initial;
        return [state[i], value => { state[i] = value; }];
      },
    },
    'react-native': { StyleSheet: { create: s => s }, useWindowDimensions: () => ({ height: 700, width: 390 }) },
    'react-native-reanimated': {}, 'react-native-gesture-handler': {}, '@expo/vector-icons': {},
    '../Controls': { Btn: 'btn', Field: 'field', Dialog: 'dialog' },
    '../../utils/focusRules': require('../src/utils/focusRules.js'),
    '../../utils/focusCategories': require('../src/utils/focusCategories.js'),
    '../../pomodoro/engine': require('../src/pomodoro/engine.js'),
    '../../theme': require('../src/theme.js'),
    './FocusDial': { default: 'dial', __esModule: true }, '../Surface': { Touch: 'press' },
  });
  let ambientOpen = false;
  const { default: Picker } = loadWithAdapters('src/components/pomodoro/AmbientPicker.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useEffect() {}, useState: () => [ambientOpen, v => { ambientOpen = v; }] },
    'react-native': { StyleSheet: { create: s => s }, useWindowDimensions: () => ({ width: 390, fontScale: 1 }) },
    '@expo/vector-icons': {}, '../Surface': { Touch: 'press' }, '../Controls': { Dialog: 'dialog' },
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: k => translate('zh', k) }) },
  });
  function renderIdle() {
    cursor = 0;
    const nodes = [];
    const visit = n => {
      if (Array.isArray(n)) return n.forEach(visit);
      if (!n?.props) return;
      nodes.push(n);
      visit(n.props.children);
    };
    visit(Idle({
      colors: {}, selectedCategoryMeta: { color: '#3A62D8', name: '工作' },
      t: (k, p) => translate('zh', k, p), durationMin: 25, todayCount: 0,
      goalName: '阅读', category: 'work', onOpenHistory() {},
      onChangeGoal() {}, onSelectCategory() {}, onSelectDuration() {},
      acquireSheet, releaseSheet,
    }));
    return nodes;
  }
  const renderAmbient = () => Picker({ value: 'none', onSelect() {}, acquireSheet, releaseSheet }).props.children;
  const dialogs = () => renderIdle().filter(n => n.type === 'dialog').map(n => n.props.visible);

  // 打开自定义时长后，目标编辑和背景声音均被拒绝。
  const more = () => renderIdle().find(n => n.type === 'press' && n.props.accessibilityLabel === translate('zh', 'focus_more'));
  more().props.onPress();
  renderIdle().find(n => n.type === 'dial').props.onEdit();
  renderAmbient()[0].props.onPress();
  assert.deepEqual(dialogs(), [false, true]);
  assert.equal(renderAmbient()[1].props.visible, false);

  // 关闭自定义时长后，背景声音打开，此时目标编辑与自定义时长均被拒绝。
  renderIdle().filter(n => n.type === 'dialog')[1].props.onClose();
  renderAmbient()[0].props.onPress();
  renderIdle().find(n => n.type === 'dial').props.onEdit();
  more().props.onPress();
  assert.deepEqual(dialogs(), [false, false]);
  assert.equal(renderAmbient()[1].props.visible, true);

  // 关闭背景声音后，目标编辑可正常打开。
  renderAmbient()[1].props.onClose();
  renderIdle().find(n => n.type === 'dial').props.onEdit();
  assert.deepEqual(dialogs(), [true, false]);
});
