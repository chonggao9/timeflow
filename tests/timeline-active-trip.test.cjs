const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('出行抽屉只结束活动行程，没有活动行程时展示最近一条，方式保存失败保留选择并提示', async () => {
  const notices = [], selections = [];
  const jsx = (type, props) => ({ type, props });
  let colors = require('../src/theme.js').createThemeColors();
  const { default: TravelScene } = loadWithAdapters('src/screens/home/TravelScene.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useMemo: make => make(), useState: initial => [initial, () => {}] },
    'react-native': { Animated: { createAnimatedComponent: c => c }, StyleSheet: { create: s => s } },
    '@expo/vector-icons': {}, 'react-native-svg': {}, './RouteDrawer': 'drawer', '../../utils/dateUtils': require('../src/utils/dateUtils.js'),
    '../../theme': require('../src/theme.js'),
    '../../theme/ThemeContext': { useTheme: () => ({ colors }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: key => key, lang: 'zh' }) },
    '../../components/Surface': {}, '../../components/Timeline': {}, '../../components/travel/SegmentModeSheet': {},
    '../../components/FeedbackMotion': { FeedbackMotion: 'motion' },
    '../../components/Feedback': { useToast: () => ({ show: msg => notices.push(msg) }) },
    '../../storage/store': { setLastMode: async () => { throw Error('disk'); } }, '../../utils/stats': require('../src/utils/stats.js'),
  });
  const ended = [];
  const render = (activeTripId, success = false, loading = false) => TravelScene({
    loading,
    success,
    tripGroups: [{ tripId: 'newer' }, { tripId: 'active' }], activeTripId,
    setMode: value => selections.push(value),
    chargeProgress: { interpolate: () => 0 }, travelDurationSec: 60, onEndTrip: id => ended.push(id),
  }).props;
  const busy = render('active', false, true).actions.props.children[1].props.children.props;
  assert.equal(busy.disabled, true);
  assert.equal(busy.accessibilityState.busy, true);
  assert.equal(busy.accessibilityLabel, 'travel_saving');
  assert.equal(busy.children.at(-1).props.children[1].props.children, 'travel_saving');
  assert.equal(busy.delayLongPress, 650);
  const drawer = render('active');
  await drawer.children[1].props.onSelectMode('bike');
  assert.deepEqual(selections, ['bike']);
  assert.deepEqual(notices, ['travel_modeNotSaved']);
  assert.equal(drawer.active, true);
  assert.equal(drawer.trip.tripId, 'active');
  drawer.onEndTrip();
  assert.deepEqual(ended, ['active']);
  assert.equal(render(null).active, false);
  assert.equal(render(null).trip.tripId, 'newer');
  for (const dark of [false, true]) {
    colors = require('../src/theme.js').createThemeColors(dark);
    for (const success of [true, 'ended']) {
      const button = render('active', success).actions.props.children[1].props.children.props;
      assert.equal(button.disabled, true);
      assert.equal(Object.assign({}, ...button.style).backgroundColor, success === true ? colors.success : colors.textSecondary);
      const [icon, group] = button.children.at(-1).props.children;
      assert.equal(icon.props.pop, true);
      assert.equal(icon.props.children.props.color, colors.onStatus);
      assert.equal(Object.assign({}, ...group.props.children.props.style).color, colors.onStatus);
    }
  }
});

test('窄屏或大字体下长站名可完整换行，状态标签与站名在同一个可换行容器内', () => {
  let dimensions;
  const jsx = (type, props) => ({ type, props });
  const { default: Timeline } = loadWithAdapters('src/components/Timeline.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useMemo: make => make(), useState: initial => [initial, () => {}] },
    'react-native': { StyleSheet: { create: s => s }, useWindowDimensions: () => dimensions },
    '@expo/vector-icons': {}, './Surface': {}, './ModeIcon': {},
    '../theme': require('../src/theme.js'), '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: key => key, lang: 'en' }) },
    '../utils/stats': require('../src/utils/stats.js'), '../utils/dateUtils': require('../src/utils/dateUtils.js'),
    '../utils/travelRules': {},
  });
  function nodes(node) {
    if (Array.isArray(node)) return node.flatMap(nodes);
    return node?.props ? [node, ...nodes(node.props.children)] : [];
  }
  const locationName = 'Guangdong Museum North Entrance';
  const groups = [{ tripId: 'active', startTs: 1, endTs: 1, records: [{ id: 'stop', locationName, timestamp: 1 }] }];
  for (const [width, fontScale, limit] of [[320, 1, undefined], [390, 1.5, undefined], [390, 1, 2]]) {
    dimensions = { width, fontScale };
    const tree = nodes(Timeline({ groups, activeTripId: 'active' }));
    const status = tree.find(n => n.props.children === 'home.tripOngoing');
    const titleRow = tree.find(n => n.props.style?.flexWrap === 'wrap' && nodes(n).includes(status));
    assert.ok(titleRow, '行程状态可换行，避免盖住收起按钮');
    const name = tree.find(n => n.props.children === locationName);
    assert.equal(name.props.numberOfLines, limit);
    const row = tree.find(n => Array.isArray(n.props.children) && n.props.children.includes(name));
    assert.equal(row.props.style.flexWrap, 'wrap');
    assert.ok(nodes(row).some(n => n.props.children === 'home.tripCurrent'));
    const guide = { nextIndex: 2, stops: ['A', 'B', 'C', 'D'].map((label, id) => ({ id, label })) };
    const plan = nodes(Timeline({ groups, activeTripId: 'active', guide })).map(n => n.props.children);
    assert.ok(plan.includes('map.end'));
    assert.ok(plan.includes('route_next'));
    assert.ok(plan.includes('route_stop · D'));
    assert.ok(!plan.includes('route_stop · B'));
    assert.equal(plan.filter(text => text === 'home.tripCurrent').length, 1);
    assert.ok(!tree.some(n => n.props.children === 'map.end'));
  }
});

test('编辑中间站不提供结束，末站草稿未保存时保留输入并阻止结束', () => {
  const jsx = (type, props) => ({ type, props });
  const record = { timestamp: 1000, mode: 'walk', locationName: 'A' };
  const slots = [];
  const calls = [];
  let cursor, initialized;
  const { default: Sheet } = loadWithAdapters('src/components/travel/PointEditSheet.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useEffect(fn) { if (!initialized) fn(); initialized = true; },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
      },
    },
    'react-native': { StyleSheet: { create: s => s }, Alert: { alert: key => calls.push(key) } },
    '@expo/vector-icons': {}, '../Surface': { Touch: 'press' }, '../ModeIcon': {},
    '../Controls': { Field: 'input' }, '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: key => key }) },
    '../../utils/travelRules': require('../src/utils/travelRules.js'),
    '../../utils/stats': require('../src/utils/stats.js'), '../../utils/dateUtils': require('../src/utils/dateUtils.js'),
  });
  function render(last) {
    cursor = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(Sheet({ visible: true, record, isLastActiveStop: last, onEndTrip: () => calls.push('end') }));
    return nodes;
  }
  const button = (last, key) => render(last).find(n => n.type === 'press'
    && [n.props.children].flat().some(child => child?.props?.children === key));
  button(false, 'home.editMore').props.onPress();
  assert.equal(button(false, 'trip.markAsEnd'), undefined);
  button(true, 'trip.markAsEnd').props.onPress();
  const field = () => render(true).find(n => n.type === 'input').props;
  field().onChangeText(' ');
  field().onSubmitEditing();
  assert.equal(field().error, 'home.renameEmpty');
  field().onChangeText('B');
  assert.ok(!field().error);
  button(true, 'trip.markAsEnd').props.onPress();
  assert.equal(field().value, 'B');
  assert.deepEqual(calls, ['end', 'trip_saveFirst']);
});

test('新旧出行仓储均向选择器报告偏好写入失败', async () => {
  for (const make of [require('../src/storage/legacyRepositories.js').legacyTravel,
    require('../src/storage/travelRepository.js').createTravelRepository]) {
    const repo = make({ preferences: { setItem: async () => { throw Error('disk'); } } });
    await assert.rejects(repo.setLastMode('bike'), /disk/);
  }
});
