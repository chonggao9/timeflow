const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const jsx = (type, props) => ({ type, props });
const runtime = { 'react/jsx-runtime': { jsx, jsxs: jsx } };
const { digitChange } = loadWithAdapters('src/components/insights/RollingValue.js', {
  ...runtime, react: {}, 'react-native': {}, '../../theme/ThemeContext': {},
});

test('滚动按实际时长确定方向，按单位和位数对齐，跨小时保留未变化的分钟个位', () => {
  const up = digitChange({ text: '35m', amount: 2100 }, { text: '1h 25m', amount: 5100 });
  assert.equal(up.direction, 1);
  assert.equal(up.previous[0], '');
  assert.equal(up.previous[3], '3');
  assert.equal(up.previous[4], '5');
  assert.equal(up.previous[1], undefined);
  const down = digitChange({ text: '2小时05分', amount: 7500 }, { text: '55分钟', amount: 3300 });
  assert.equal(down.direction, -1);
  assert.equal(down.previous[1], '5');
  assert.deepEqual(digitChange({ text: '9', amount: 9 }, { text: '19', amount: 19 }).previous, ['', '9']);
});

test('初次展示、无数据、单点和相同读数直接显示最终结果', () => {
  const minute = { text: '1m', amount: 61 };
  for (const other of [undefined, { text: '—' }, { text: '仅一个打卡点', amount: null }, { text: '1m', amount: 70 }]) {
    assert.equal(digitChange(other, minute), null);
    if (other) assert.equal(digitChange(minute, other), null);
  }
});

function motion(reduced = false) {
  const calls = [], refs = [], writes = [];
  let cursor = 0;
  const ref = current => refs[cursor++] ??= { current };
  const hooks = loadWithAdapters('src/components/insights/InsightsMotion.js', {
    ...runtime,
    react: { useLayoutEffect: fn => fn(), useRef: ref },
    '../../theme/ThemeContext': { useTheme: () => ({ reduced, colors: {} }) },
    'react-native-reanimated': {
      View: 'view', useAnimatedStyle: fn => fn,
      useSharedValue: initial => ref({
        get value() { return initial; },
        set value(v) { writes.push(v); initial = v; },
      }).current,
      withTiming(value, { duration }) { calls.push([value, duration]); return value; },
    },
  });
  return {
    calls, writes,
    indicator(key, segment) { cursor = 0; return hooks.useIndicator(key, segment); },
    transition(value, period) { cursor = 0; return hooks.useContentTransition(value, period); },
  };
}

test('筛选胶囊使用实际宽度、位置和换行高度，快速切换以最后一次为准', () => {
  const m = motion();
  const row = m.indicator('today');
  row.measure('today', { x: 0, y: 0, width: 48, height: 48 });
  row.measure('week', { x: 54, y: 0, width: 80, height: 48 });
  row.measure('all', { x: 0, y: 56, width: 105, height: 64 });
  assert.equal(m.calls.length, 0);
  m.indicator('week');
  m.indicator('all');
  m.indicator('all');
  assert.deepEqual(m.calls, [
    [{ left: 54, top: 8, width: 80, height: 32 }, 220],
    [{ left: 0, top: 56, width: 105, height: 64 }, 220],
  ]);
  assert.equal(row.indicator.props.pointerEvents, 'none');
});

test('上期从左进入，下期从右进入，跨日周模式不误触发，切换专注与出行只淡入', () => {
  for (const period of ['day', 'week']) {
    const m = motion();
    m.transition(20, period);
    m.transition(13, period);
    m.transition(20, period);
    m.transition(12, period === 'day' ? 'week' : 'day');
    assert.deepEqual(m.writes.filter(x => Math.abs(x) === 12), [-12, 12]);
    assert.deepEqual(m.calls, [[0, 200], [1, 180], [0, 200], [1, 180]]);
  }
  const m = motion();
  m.transition('focus');
  m.transition('travel');
  assert.deepEqual(m.calls, [[1, 180]]);
});

test('减少动态效果下无滑动层，日期与内容始终处在最终位置', () => {
  const m = motion(true);
  m.transition(12, 'day');
  const styles = m.transition(10, 'day');
  assert.equal(styles.dateStyle().transform[0].translateX, 0);
  assert.equal(styles.contentStyle().opacity, 1);
  assert.deepEqual(m.calls, []);
  assert.equal(motion(true).indicator('week').indicator, false);
});

test('趋势首次入场，切回同一范围不重播，换范围可重新入场，明细按选择切换', () => {
  const times = [];
  let reduced = false;
  const adapters = {
    ...runtime, react: { useRef: current => ({ current }), useLayoutEffect: fn => fn() },
    'react-native': { StyleSheet: { create: x => x } },
    'react-native-reanimated': {
      Easing: { linear: x => x }, FadeIn: { duration: n => n },
      useAnimatedScrollHandler: fn => fn, useAnimatedStyle: fn => fn,
      useSharedValue: value => ({ value }),
      withTiming(value, { duration }) { times.push(duration); return value; },
    },
    '../../theme/ThemeContext': { useTheme: () => ({ reduced, colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: key => key }) },
    '../Surface': {}, '@expo/vector-icons': {}, '../../theme': { typography: {} },
    '../../utils/stats': {}, '../../utils/dateUtils': {}, '../../utils/focusCategories': {}, '../ModeIcon': {},
  };
  const Chart = loadWithAdapters('src/components/insights/TrendBars.js', adapters).default;
  const List = loadWithAdapters('src/components/insights/ChartDrilldownList.js', adapters).default;
  const shownCharts = new Set();
  const chart = (metric, history = shownCharts) => Chart({ metric, shownCharts: history, bars: [{ count: 1, mins: 3 }] });
  chart('mins');
  chart('count');
  chart('mins');
  chart('mins', new Set());
  assert.deepEqual(times, [544, 544, 544]);
  List({ selection: 0 });
  assert.equal(times.pop(), 220);
  reduced = true;
  chart('mins', new Set());
  const list = List({ selection: '2026-12-25' });
  assert.deepEqual(list.props.style[1](), { opacity: 1, transform: [{ translateY: 0 }] });
  assert.deepEqual(times, [544, 544, 544]);
});
