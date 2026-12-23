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
    render().find(n => n.type === 'input').props.onChangeText('Code');
    render().filter(n => n.props.accessibilityRole === 'radio')[index].props.onPress();
    assert.deepEqual(changes, []);
  };
  edit();
  render().find(n => n.type === 'dialog' && n.props.visible).props.onClose();
  dial.props.onEdit();
  assert.equal(render().find(n => n.type === 'input').props.value, 'Read');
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
      react: { useState: () => [open, next => { open = next; }] },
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
  const jsx = (type, props) => ({ type, props });
  const { default: Dial } = loadWithAdapters('src/components/pomodoro/FocusDial.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, react: { useEffect: fn => fn() },
    'react-native': { StyleSheet: {}, useWindowDimensions: () => ({ width: 320 }) },
    'react-native-svg': { Circle: 'circle' },
    'react-native-reanimated': {
      useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn(),
      withRepeat: value => { repeats++; return value; }, withTiming: value => { timings++; return value; },
    },
    '../../theme': require('../src/theme.js'), '../Surface': {},
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {}, reduced }) },
  });
  function circles(props) {
    const found = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (node?.type === 'circle') found.push(node.props);
      if (node?.props) visit(node.props.children);
    }
    visit(Dial({ color: '#3A62D8', ...props }));
    return found.filter(c => c.r === 104);
  }
  assert.deepEqual(circles({}).map(c => c.strokeWidth), [2]);
  const arc = circles({ ratio: 0.25, breathe: true }).find(c => c.strokeDasharray);
  assert.equal(arc.strokeDashoffset, arc.strokeDasharray[0] * 0.75);
  assert.equal(repeats, 1);
  circles({ ratio: 0.25, paused: true });
  assert.equal(repeats, 1);
  reduced = true;
  const before = timings;
  circles({ ratio: 0.25, breathe: true });
  assert.equal(timings, before);
  assert.equal(repeats, 1);
});
