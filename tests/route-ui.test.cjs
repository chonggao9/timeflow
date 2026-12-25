const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const jsx = (type, props) => ({ type, props });
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
function mount(store) {
  const state = [], alerts = [], reveals = [];
  let i;
  const ui = loadWithAdapters('src/components/travel/Routes.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useEffect() {}, useState(value) {
      const k = i++;
      if (!(k in state)) state[k] = typeof value === 'function' ? value() : value;
      return [state[k], v => { state[k] = v; }];
    }, useRef: current => state[i++] ??= { current } },
    'react-native': { Alert: { alert: (...a) => alerts.push(a) }, StyleSheet: { create: x => x } },
    'react-native-gesture-handler': {}, 'react-native-reanimated': { ScrollView: 'scroll' },
    './StopDrag': { StopCard: 'stop', DragHandle: 'handle', useStopDrag: (_, move) => ({
      measure() {}, reveal: id => reveals.push(id), cancel: () => false, gesture: i => to => move(i, to - i),
    }) },
    '@shopify/flash-list': { FlashList: 'list' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
    '../Page': { usePage: (visible, close) => ({ visible, close }) },
    '../EmptyState': 'empty', '../Search': { SearchField: 'search', Highlight: 'highlight' }, '../Controls': { Btn: 'btn', Field: 'field', FieldError: 'error' }, '../Surface': { Touch: 'touch' },
    '../../storage/store': store, '../../backup/schedule': { notifyDataChanged() {} },
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: (key, values) => key === 'route_stop' ? 'Stop ' + values.n : key }) },
    '../../utils/travelRules': require('../src/utils/travelRules.js'), './SegmentModeSheet': 'mode',
  });
  return { alerts, reveals, render: (name, props) => { i = 0; return nodes(ui[name](props)); } };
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
  const { render, alerts, reveals } = mount({ listRoutes: async () => [], saveRoute: async draft => {
    if (++attempts === 1) throw Error('disk');
    assert.equal(draft.name, '通勤');
    assert.equal(draft.stops[1].arrivalMode, 'bike');
  } });
  const tree = () => render('RouteEditor', { initial, onClose: () => closed++ });
  const submit = () => tree().find(n => n.props.label === 'common.save').props.onPress();
  await submit();
  assert.equal(tree().find(n => n.type === 'field').props.error, 'route_missingName');
  assert.equal(tree().filter(n => n.props.error === 'route_missingStop').length, 2);
  assert.deepEqual(reveals, [null]);
  assert.equal(attempts, 0);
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

test('拖动跨站仅更新草稿，新首站清除方式，旧首站移出后补选才能保存', async () => {
  const writes = [];
  const initial = { name: '通勤', stops: ['家', '车站', '公司'].map((label, id) => ({
    id: String(id), label, arrivalMode: [null, 'walk', 'bike'][id],
  })) };
  const { render, alerts, reveals } = mount({ listRoutes: async () => [], saveRoute: async draft => writes.push(draft) });
  const tree = () => render('RouteEditor', { initial, onClose() {} });
  const submit = () => tree().find(n => n.props.label === 'common.save').props.onPress();
  tree().filter(n => n.type === 'handle')[0].props.gesture(2);
  assert.equal(writes.length, 0);
  assert.deepEqual(initial.stops.map(s => s.label), ['家', '车站', '公司']);
  await submit();
  assert.equal(alerts.length, 0);
  assert.deepEqual(reveals, ['0']);
  assert.equal(tree().find(n => n.type === 'error').props.message, 'route_missingMode');
  assert.equal(writes.length, 0);
  tree().find(n => n.type === 'touch' && n.props.children.props?.children?.[0] === 'travel_mode').props.onPress();
  tree().find(n => n.type === 'mode').props.onSelectMode('bus');
  await submit();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].stops.map(s => [s.label, s.arrivalMode]), [['车站', null], ['公司', 'bike'], ['家', 'bus']]);
});

test('常用路线第五条启用搜索，名称和中间站匹配，不改变出发对象', async () => {
  const routes = Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: 'Line ' + i,
    stops: [{ label: '家' }, { label: '站点' + i }, { label: '公司' }] }));
  for (const size of [4, 5]) {
    const { render } = mount({ listRoutes: async () => routes.slice(0, size) });
    let started;
    const tree = () => render('RouteRow', { onStart: r => { started = r; } });
    await tree().find(n => n.type === 'touch').props.onPress();
    const search = tree().find(n => n.type === 'search');
    assert.equal(!!search, size === 5);
    if (!search) continue;
    const list = () => tree().find(n => n.type === 'list').props;
    search.props.onChangeText(' LINE 4 ');
    assert.deepEqual(list().data, [routes[4]]);
    search.props.onChangeText('不存在');
    assert.ok(list().ListEmptyComponent && list().data.length === 0);
    search.props.onChangeText('');
    assert.deepEqual(list().data, routes);
    search.props.onChangeText('站点2');
    assert.deepEqual(list().data, [routes[2]]);
    nodes(list().renderItem({ item: list().data[0] })).find(n => n.type === 'touch').props.onPress();
    assert.equal(started, routes[2]);
    assert.ok(!tree().some(n => n.type === 'list'));
  }
});

test('新增站点只聚焦新输入框，实测后滚动一次，补齐名称和交通方式后清除错误', async () => {
  const initial = { name: '通勤', stops: [{ id: 'a', label: '家' }, { id: 'b', label: '公司', arrivalMode: 'walk' }] };
  const { render, reveals } = mount({});
  const tree = () => render('RouteEditor', { initial });
  tree().find(n => n.props.label === 'route_add').props.onPress();
  const fields = tree().filter(n => n.type === 'field');
  assert.equal(fields.filter(n => n.props.autoFocus).length, 1);
  assert.ok(fields.at(-1).props.autoFocus);
  const last = tree().filter(n => n.type === 'stop').at(-1).props;
  for (let i = 0; i < 2; i++) last.onLayout({ nativeEvent: { layout: { y: 500 } } });
  assert.equal(reveals.length, 1);
  await tree().find(n => n.props.label === 'common.save').props.onPress();
  assert.equal(reveals[0], reveals[1]);
  assert.ok(tree().some(n => n.props.error === 'route_missingStop'));
  tree().filter(n => n.type === 'field').at(-1).props.onChangeText('地铁');
  assert.ok(!tree().some(n => n.props.error));
  tree().find(n => n.type === 'touch' && n.props.children.props?.children?.[0] === 'travel_mode').props.onPress();
  tree().find(n => n.type === 'mode').props.onSelectMode('bus');
  assert.ok(!tree().some(n => n.type === 'error'));
});

test('首次使用常用路线展示单一创建入口，搜索空态清空后恢复原列表', async () => {
  for (const size of [0, 5]) {
    const routes = Array.from({ length: size }, (_, i) => ({ id: String(i), name: '通勤', stops: [{ label: '家' }] }));
    const { render } = mount({ listRoutes: async () => routes });
    const tree = () => render('RouteRow', {});
    await tree().find(n => n.type === 'touch').props.onPress();
    if (size) tree().find(n => n.type === 'search').props.onChangeText('不存在');
    const list = () => tree().find(n => n.type === 'list').props;
    assert.equal(list().data.length, 0);
    const empty = list().ListEmptyComponent.props;
    assert.equal(empty.action, size ? 'search_clear' : 'route_new');
    empty.onPress();
    if (size) assert.deepEqual(list().data, routes);
    else assert.ok(tree().some(n => n.props.initial?.stops.length === 2));
  }
});

test('调整目标不提前增加路线进度，确认到站和撤销按已提交站序更新', () => {
  const { render } = mount({});
  const stops = ['家', '站台', '园区', '公司'].map((label, id) => ({ label, id }));
  function progress(firstPending, nextIndex) {
    const tree = render('RouteRow', { guide: { name: '通勤', stops, firstPending, nextIndex } });
    return tree.find(n => n.props.accessibilityRole === 'button').props.accessibilityLabel;
  }
  assert.match(progress(1, 2), /1 \/ 4.*route_skip/);
  assert.match(progress(3, 3), /3 \/ 4/);
  assert.doesNotMatch(progress(1, 1), /route_skip/);
});

test('路线编辑退出前先确认未保存草稿，再交给页面执行返回', () => {
  let closed = 0;
  const initial = { name: 'A', stops: [{ id: '1', label: 'A' }, { id: '2', label: 'B', arrivalMode: 'walk' }] };
  const { render, alerts } = mount({});
  const tree = () => render('RouteEditor', { initial, onClose: () => closed++ });
  const page = () => tree().find(n => n.props.title === 'route_new');
  assert.equal(page().props.page.visible, true);
  tree().find(n => n.props.label === 'route_name').props.onChangeText('B');
  page().props.onClose();
  assert.equal(closed, 0);
  alerts[0][2][1].onPress();
  assert.equal(closed, 1);
});
