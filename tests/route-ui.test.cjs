const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const jsx = (type, props) => ({ type, props });
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
function mount(store) {
  const state = [], alerts = [];
  let i;
  const ui = loadWithAdapters('src/components/travel/Routes.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState(value) {
      const k = i++;
      if (!(k in state)) state[k] = typeof value === 'function' ? value() : value;
      return [state[k], v => { state[k] = v; }];
    }, useRef: current => state[i++] ??= { current } },
    'react-native': { Alert: { alert: (...a) => alerts.push(a) }, StyleSheet: { create: x => x } },
    '@shopify/flash-list': {}, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
    '../Controls': { Btn: 'btn', Field: 'field' }, '../Surface': { Touch: 'touch' },
    '../../storage/store': store, '../../backup/schedule': { notifyDataChanged() {} },
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: key => key }) },
    '../../utils/travelRules': require('../src/utils/travelRules.js'), './SegmentModeSheet': 'mode',
  });
  return { alerts, render: (name, props) => { i = 0; return nodes(ui[name](props)); } };
}

test('空闲快捷入口只有具名出发才写记录', async () => {
  const starts = [];
  const recent = { name: '通勤', stops: [{ label: '家' }, { label: '公司' }] };
  const { render } = mount({ listRoutes: async () => [recent] });
  const row = render('RouteRow', { recent, onStart: r => starts.push(r) });
  assert.equal(starts.length, 0);
  row.find(n => n.props.accessibilityLabel === 'route_start').props.onPress();
  assert.deepEqual(starts, [recent]);
});

test('手建路线必填校验、失败保留草稿，重复提交只保存一次', async () => {
  let attempts = 0, closed = 0;
  const initial = { name: '', stops: [{ id: 'a', label: '', arrivalMode: null }, { id: 'b', label: '', arrivalMode: null }] };
  const { render, alerts } = mount({ listRoutes: async () => [], saveRoute: async draft => {
    if (++attempts === 1) throw Error('disk');
    assert.equal(draft.name, '通勤');
    assert.equal(draft.stops[1].arrivalMode, 'bike');
  } });
  const tree = () => render('RouteEditor', { initial, onClose: () => closed++ });
  const submit = () => tree().find(n => n.props.label === 'common.save').props.onPress();
  await submit();
  assert.equal(alerts.at(-1)[0], 'route_required');
  for (const [i, value] of ['通勤', '家', '车站'].entries()) {
    tree().filter(n => n.type === 'field')[i].props.onChangeText(value);
  }
  tree().find(n => n.type === 'touch' && n.props.children.props?.children?.[0] === 'travel_mode').props.onPress();
  tree().find(n => n.type === 'mode').props.onSelectMode('bike');
  await submit();
  assert.equal(alerts.at(-1)[0], 'home.failBody');
  assert.equal(closed, 0);
  await Promise.all([submit(), submit()]);
  assert.equal(attempts, 2);
  assert.equal(closed, 1);
});
