const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const theme = require('../src/theme.js');
const { translate } = require('../src/i18n/translations.js');
const jsx = (type, props) => ({ type, props });
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
const i18n = { useI18n: () => ({ lang: 'en', t: (key, args) => translate('en', key, args) }) };
const base = {
  'react/jsx-runtime': { jsx, jsxs: jsx }, '@expo/vector-icons': {},
  'react-native': { Text: 'text', View: 'view', StyleSheet: { create: x => x },
    PanResponder: { create: panHandlers => ({ panHandlers }) }, useWindowDimensions: () => ({ width: 360 }) },
  '../Surface': { Touch: 'press' }, '../../theme': theme, '../../i18n/LanguageContext': i18n,
  '../../theme/ThemeContext': { useTheme: () => ({ colors: theme.createThemeColors() }) },
};

test('搜索字面高亮保留大小写和特殊字符，清空仅发送空查询', () => {
  const { Highlight, SearchField } = loadWithAdapters('src/components/Search.js', {
    ...base, react: { useState: () => [true, () => {}] }, './Surface': { Touch: 'press' },
    './Controls': { Field: 'field' }, '../i18n/LanguageContext': i18n, '../theme/ThemeContext': base['../../theme/ThemeContext'],
  });
  for (const term of ['[a]+', '(a).*', '$^', 'a|a', '公园', 'a?']) {
    const text = term.toUpperCase() + ' / ' + term;
    const parts = Highlight({ text, query: ' ' + term + ' ' });
    assert.equal(parts.map(p => p?.props?.children ?? p).join(''), text);
    assert.equal(nodes(parts).length, 2);
  }
  const changes = [];
  const render = value => nodes(SearchField({ value, onChangeText: q => changes.push(q) }));
  const field = render('foo').find(n => n.type === 'field').props;
  assert.equal(field.clearable, true);
  assert.equal(field.clearLabel, 'Clear search');
  field.onChangeText('');
  assert.deepEqual(changes, ['']);
});

test('月历摘要跟随日期和指标，空日沿用明细空态，今天可与选中态共存', () => {
  const Calendar = loadWithAdapters('src/components/insights/CalendarHeatmap.js', { ...base, react: {} }).default;
  const today = { dateStr: '2026-12-24', dayOfMonth: 24, isCurrentMonth: true, isToday: true, value: 17, level: 2, records: [{}] };
  const empty = { ...today, dateStr: '2026-12-25', dayOfMonth: 25, value: 0, records: [], isToday: false };
  let selected = today;
  const render = type => nodes(Calendar({ data: { rows: [[today, empty]] }, selectedDateStr: selected.dateStr,
    type, onSelectDay: day => { selected = day; } }));
  const summary = type => render(type).find(n => n.props.accessibilityLiveRegion === 'polite');
  assert.match(summary('focus').props.children.join(''), /2026-12-24.*17 min/);
  assert.match(summary('travel').props.children.join(''), /17 check-ins/);
  const [first, next] = render('focus').filter(n => n.type === 'press');
  assert.ok(first.props.accessibilityState.selected && first.props.cardFeedback && first.props.children[1]);
  const colors = theme.createThemeColors();
  const cells = render('travel').filter(n => n.type === 'press');
  for (const cell of [first, cells[0]]) {
    assert.equal(Object.assign({}, ...cell.props.children.at(-1).props.style).borderColor, colors.onPrimary);
  }
  assert.equal(Object.assign({}, ...cells[0].props.style).backgroundColor, colors.travel);
  next.props.onPress();
  assert.equal(selected, empty);
  const unselected = render('travel').find(n => n.type === 'press');
  assert.equal(Object.assign({}, ...unselected.props.style).backgroundColor, colors.travelHeat[2]);
  assert.equal(summary('focus'), undefined);
});

for (const reduced of [false, true]) test('高频路线手势、取消、按钮循环和单页隐藏，减少动态效果=' + reduced, () => {
  const slots = [];
  let i, animations = 0;
  const ref = current => slots[i++] ??= { current };
  const Pager = loadWithAdapters('src/components/insights/RoutePager.js', {
    ...base, '../../theme/ThemeContext': { useTheme: () => ({ colors: {}, reduced }) },
    react: { useMemo: fn => fn(), useRef: ref, useState: value => {
      const slot = ref(value);
      return [slot.current, x => { slot.current = x; }];
    } },
    'react-native-reanimated': { View: 'track', cancelAnimation() {}, useSharedValue: value => slots[i++] ??= { value },
      useAnimatedStyle: fn => fn, withTiming: (x, opts) => { animations++; assert.equal(opts.duration, 280); return x; } },
  }).default;
  const render = (routes = ['a', 'b', 'c', 'd']) => { i = 0; return Pager({ routes, children: route => route }); };
  assert.equal(render(['a']), 'a');
  render().props.onLayout({ nativeEvent: { layout: { width: 300 } } });
  const button = () => nodes(render()).find(n => n.type === 'press').props;
  const h = render().props;
  const capture = (x, dx, dy) => h.onMoveShouldSetPanResponderCapture(null, { moveX: x + dx, dx, dy, numberActiveTouches: 1 });
  assert.equal(capture(14, 40, 0), false);
  assert.equal(capture(180, 40, 50), false);
  assert.equal(capture(180, -20, 0), true);
  h.onPanResponderGrant();
  h.onPanResponderMove(null, { dx: -80 });
  assert.equal(h.children[0].props.style[1]().transform[0].translateX < 0, !reduced);
  h.onPanResponderTerminate();
  assert.match(button().accessibilityLabel, /1\/4$/);
  h.onPanResponderGrant();
  h.onPanResponderRelease(null, { dx: -10, dy: 0, vx: -0.7 });
  assert.match(button().accessibilityLabel, /2\/4$/);
  button().onPress();
  button().onPress();
  assert.match(button().accessibilityLabel, /4\/4$/);
  button().onPress();
  assert.match(button().accessibilityLabel, /1\/4$/);
  assert.equal(animations > 0, !reduced);
});
