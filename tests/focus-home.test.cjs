const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeFocus, computeFocusMetrics } = require('../src/utils/analytics.js');
const { translate } = require('../src/i18n/translations.js');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('首页与统计共用累计规则，提前结束只计时长', () => {
  const rows = [{ duration: 120, timestamp: 1 }, { partial: 1, duration: 90, timestamp: 2 }];
  const summary = summarizeFocus(rows);
  assert.equal(summary.completedPomodoros, 1);
  assert.equal(summary.totalDurationSec, 210);
  assert.equal(summarizeFocus([]).totalDurationSec, 0);
  assert.equal(computeFocusMetrics(rows).pomodoroCount, summary.completedPomodoros);
  assert.equal(translate('en', 'insights.rangeTotalPomodoros', { n: 1 }), '1 Pomodoro in total');
});

test('四个常用时长、更多预设与自定义输入共享 2–120 分钟范围', () => {
  const state = [];
  let cursor;
  const jsx = (type, props) => ({ type, props });
  const selected = [];
  const { default: Idle } = loadWithAdapters('src/components/pomodoro/FocusIdleView.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    } },
    'react-native': {
      StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ height: 600, width: 320 }),
      TouchableOpacity: 'press', Text: 'text',
    },
    'react-native-reanimated': {}, 'react-native-gesture-handler': {}, '@expo/vector-icons': {},
    '../Controls': { Btn: 'btn', Field: 'field', Dialog: 'dialog' },
    '../../utils/focusCategories': {}, '../../pomodoro/engine': require('../src/pomodoro/engine.js'),
    './TomatoVisual': {},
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
    visit(Idle({ colors: {}, t: (key, params) => translate('en', key, params), durationMin: 37,
      todayCount: 0, goalName: '', onSelectDuration: value => selected.push(value) }));
    return nodes;
  }
  const minutes = () => render().filter(n => n.type === 'press' && /^\d+ min$/.test(n.props.accessibilityLabel))
    .map(n => parseInt(n.props.accessibilityLabel, 10));
  const press = label => render().find(n => n.type === 'press' && n.props.children?.props?.children === label).props.onPress();
  assert.deepEqual(minutes(), [5, 15, 25, 45]);
  assert.ok(render().some(n => n.props.children === '37:00'));
  press('More');
  assert.deepEqual(minutes().sort((a, b) => a - b), [2, 5, 10, 15, 20, 25, 30, 45, 60, 90, 120]);
  press(2);
  press(120);
  press(translate('en', 'pomodoro.custom'));
  for (const input of ['1', '121', '2.5', '37']) {
    render().find(n => n.type === 'field').props.onChangeText(input);
    render().find(n => n.props.label === translate('en', 'common.confirm')).props.onPress();
  }
  assert.deepEqual(selected, [2, 120, 37]);
});
