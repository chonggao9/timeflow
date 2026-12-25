const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translate } = require('../src/i18n/translations.js');
const { buildTripReceipt, buildTripReceiptText } = require('../src/utils/tripReceipt.js');
const travel = require('../src/utils/travelInsights.js');
const stats = require('../src/utils/stats.js');
const dates = require('../src/utils/dateUtils.js');
const theme = require('../src/theme.js');
const jsx = (type, props) => ({ type, props });
const t = (key, args) => translate('zh', key, args);
const i18n = { useI18n: () => ({ t, lang: 'zh', formatDate: d => d.toDateString() }) };
const colors = { useTheme: () => ({ colors: {} }) };
const filters = { useHistoryFilters: () => ({ query: '', filters: { range: 'all', query: '', kind: null } }) };

function nodes(n) {
  if (Array.isArray(n)) return n.flatMap(nodes);
  return n?.props ? [n, ...nodes(n.props.children)] : [];
}

function mount(file, dependencies) {
  let cursor;
  const slots = [], alerts = [];
  const Component = loadWithAdapters('src/components/' + file, {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useMemo: fn => fn(), useCallback: fn => fn, useEffect(fn) { if (file === 'insights/TravelHistoryModal.js') fn(); },
      useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
      },
    },
    'react-native': { Keyboard: { dismiss() {} }, StyleSheet: { create: x => x }, Text: 'text', FlatList: 'list',
      useWindowDimensions: () => ({ width: 320, fontScale: 1.5 }), Alert: { alert: (...args) => alerts.push(args) } },
    '@expo/vector-icons': {}, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
    './Page': { usePage: (visible, close) => ({ visible, close }) },
    '../Page': { usePage: (visible, close) => ({ visible, close }) },
    './Surface': { Touch: 'press' }, '../theme/ThemeContext': colors, '../i18n/LanguageContext': i18n,
    '../utils/stats': stats, '../utils/dateUtils': dates, '../theme': theme,
    ...dependencies,
  }).default;
  return { alerts, render(props) { cursor = 0; return nodes(Component({ visible: true, ...props })); } };
}

const stop = (day, seconds, locationName, mode) => ({
  id: day + locationName, tripId: String(day), timestamp: new Date(2025, 0, day, 9).getTime() + seconds * 1000,
  locationName, mode,
});
const route = (day, seconds) => [stop(day, 0, 'A', 'walk'), stop(day, seconds, 'B', 'bike')];
const { render: detail } = mount('TripDetailView.js', { './travel/Routes': { SaveRoute: 'save-route' }, 'react-native-svg': {}, '../utils/travelRules': require('../src/utils/travelRules.js') });
function labels(records, paths = stats.computePathStats(records)) {
  const allTrips = travel.groupTrips(records);
  return detail({ trip: allTrips[0], allTrips, discoveredRoutes: paths })
    .filter(n => n.type === 'text').map(n => [n.props.children].flat().join('')).join('|');
}

test('同方向同方式的两站行程按真实分位数比较，多站和不可比样本不作判断', () => {
  const history = [1, 2, 3, 4].flatMap(day => route(day, 600));
  const rows = [...history, ...route(5, 3600)];
  const paths = stats.computePathStats(rows);
  assert.equal(paths[0].sampleCount, 4);
  assert.match(labels(rows), /偏长.*10分钟.*4/);
  assert.match(labels(route(6, 600), paths), /通常范围内/);
  assert.match(labels(route(6, 120), paths), /偏短/);
  assert.doesNotMatch(labels(route(6, 601), paths), /偏长|偏短|通常范围内/);
  assert.match(labels(route(6, 660), stats.computePathStats([...route(1, 600), ...route(2, 720)])),
    /通常范围内.*10分钟 – 12分钟.*2/);
  const [a, b] = route(6, 600);
  for (const records of [[a, { ...b, mode: 'drive' }], [a, stop(6, 200, 'C', 'bike'), b],
    [{ ...a, locationName: 'B' }, { ...b, locationName: 'A' }]]) {
    assert.doesNotMatch(labels(records, paths), /偏长|偏短|通常范围内|通常耗时一致/);
  }
  assert.doesNotMatch(labels([a, b]), /偏长|偏短|通常范围内/);
});

test('详情、票据与分享按到达站显示路段，单站和短时长不补足一分钟', () => {
  const records = [...route(1, 15), stop(1, 135, 'C', 'drive')];
  assert.match(labels(records), /骑行 不到1分钟.*自驾 2分钟/);
  const receipt = buildTripReceipt(travel.groupTrips(records)[0], '?');
  assert.equal(receipt.mode, 'bike');
  assert.equal(buildTripReceipt({ records }, '?').mode, 'bike');
  assert.deepEqual(receipt.stops.slice(0, 2).map(s => s.mode), ['bike', 'drive']);
  assert.match(buildTripReceiptText(receipt, t, 'zh', ''), /不到1分钟 · 骑行[\s\S]*2分钟 · 自驾/);
  const missing = buildTripReceipt({ records: [records[0], { ...records[1], mode: undefined }] }, '?');
  assert.equal(missing.stops[0].mode, undefined);
  assert.equal(missing.mode, undefined);
  assert.doesNotMatch(labels([records[0], { ...records[1], mode: undefined }]), /步行|骑行|mode\./);
  assert.doesNotMatch(buildTripReceiptText(missing, t, 'zh', ''), /步行|骑行|mode\./);
  for (const rows of [[records[0]], route(2, 0)]) {
    assert.match(labels(rows), /耗时\|0分钟.*0分钟/);
    assert.doesNotMatch(labels(rows), /1分钟/);
    assert.match(buildTripReceiptText(buildTripReceipt({ records: rows }, '?'), t, 'zh', ''), /0分钟/);
  }
});

test('出行历史详情跟随新快照，普通及旧版行程消失时退回列表', () => {
  let kind = null, query = '', aggregations = 0;
  const { render } = mount('insights/TravelHistoryModal.js', {
    'react-native-reanimated': { View: 'animated', useAnimatedStyle: fn => fn() },
    '../usePresence': visible => ({ present: visible, progress: { value: visible ? 1 : 0 } }),
    '../Search': { Highlight: 'highlight' }, '../Surface': { Touch: 'press' }, './HistoryFilters': {
      HistoryFilters: 'filters', HistoryEmpty: 'empty', useHistoryFilters: () => ({ query, filters: { range: 'all', query, kind } }),
    }, '@shopify/flash-list': { FlashList: 'list' },
    '../../theme/ThemeContext': colors, '../../i18n/LanguageContext': i18n, '../../utils/travelInsights': travel,
    '../../utils/stats': { ...stats, computePathStats(rows) { aggregations++; return stats.computePathStats(rows); } },
    '../../utils/dateUtils': dates, '../../theme': theme, '../ModeIcon': {},
    '../../utils/travelRules': require('../src/utils/travelRules.js'), '../TripDetailView': 'detail',
  });
  const guided = route(1, 59.6);
  guided[0].id = require('../src/utils/travelRules.js').ROUTE_ORIGIN_PREFIX + guided[0].id;
  kind = 'walk';
  assert.equal(render({ records: guided }).find(n => n.type === 'empty').props.hasRecords, true);
  kind = 'bike';
  assert.equal(render({ records: guided }).find(n => n.type === 'list').props.data.length, 2);
  kind = null;
  assert.equal(travel.groupTrips(guided.slice(0, 1))[0].mode, undefined);
  assert.equal(buildTripReceipt({ records: guided }, '?').durationSec, 59.6);
  query = ' a ';
  const results = () => render({ records: [...route(1, 60), ...route(2, 60)] });
  assert.equal(results().find(n => n.type === 'filters').props.count, 2);
  const filtered = results().find(n => n.type === 'list').props;
  assert.equal(filtered.keyboardShouldPersistTaps, 'handled');
  assert.equal(filtered.data.length, 4);
  assert.equal(aggregations, 0);
  filtered.renderItem({ item: filtered.data[1] }).props.onPress();
  filtered.renderItem({ item: filtered.data[3] }).props.onPress();
  assert.equal(results().find(n => n.type === 'detail').props.trip.tripId, filtered.data[1].trip.tripId);
  assert.equal(aggregations, 1);
  assert.ok(results().some(n => n.type === 'list'));
  assert.equal(results().find(n => n.props.pointerEvents === 'none').props.importantForAccessibility, 'no-hide-descendants');
  results().find(n => n.type === 'detail').props.onClose();
  assert.equal(results().find(n => n.type === 'list').props.extraData, query);
  assert.ok(!results().some(n => n.type === 'detail'));
  query = '';
  const beforeSinglePoint = aggregations;
  for (const tripId of ['new', null]) {
    const row = { ...stop(3, 0, 'A', 'walk'), tripId, locationName: null };
    const list = render({ records: [row] }).find(n => n.type === 'list').props;
    list.renderItem({ item: list.data[1] }).props.onPress();
    const records = [{ ...row, locationName: '公司' }];
    const current = render({ records }).find(n => n.type === 'detail').props.trip;
    assert.equal(current.records[0].locationName, '公司');
    assert.equal(aggregations, beforeSinglePoint);
    assert.ok(render({ records: route(1, 600) }).some(n => n.type === 'list'));
  }
});

test('专注历史保存与删除互斥，提交中不能关闭，失败保留草稿可重试', async () => {
  const { render, alerts } = mount('FocusHistoryModal.js', {
    './Controls': { Btn: 'btn', Field: 'input', Dialog: 'dialog' }, './Search': { Highlight: 'highlight' }, './insights/HistoryFilters': filters,
    '../utils/focusRules': require('../src/utils/focusRules.js'), '../utils/focusCategories': require('../src/utils/focusCategories.js'),
    '../storage/store': {},
  });
  for (const action of ['save', 'delete']) {
    let calls = 0;
    const wait = Promise.withResolvers();
    const write = () => ++calls === 1 ? wait.promise : Promise.resolve();
    const screen = () => render({ onUpdateFocusSession: write, onDeleteFocusSession: write });
    const props = type => screen().find(n => n.type === type).props;
    const button = key => screen().find(n => n.type === 'btn' && n.props.label === t('common.' + key)).props;
    const item = { id: 'one', timestamp: Date.now(), duration: 120, goalName: 'Read', category: 'work' };
    assert.equal(props('list').keyboardShouldPersistTaps, 'handled');
    nodes(props('list').renderItem({ item, index: 0 })).find(n => n.type === 'press').props.onPress();
    props('input').onChangeText('Study');
    const submit = () => {
      if (action === 'save') return button(action).onPress;
      button(action).onPress();
      return alerts.at(-1)[2][1].onPress;
    };
    const run = submit();
    const first = run(), second = run();
    assert.equal(calls, 1);
    assert.equal(props('dialog').busy, true);
    assert.equal(button(action).loading, true);
    assert.equal(button(action === 'save' ? 'delete' : 'save').disabled, true);
    props('dialog').onClose();
    wait.reject(Error('write failed'));
    await Promise.all([first, second]);
    assert.equal(props('input').value, 'Study');
    assert.equal(props('dialog').visible, true);
    await submit()();
    assert.equal(calls, 2);
    assert.equal(props('dialog').visible, false);
  }
});
