const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translate } = require('../src/i18n/translations.js');

function harness(lang = 'zh') {
  const state = [];
  const cleanups = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const adapters = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useMemo: fn => fn(), useRef: current => ({ current }),
      useState(initial) {
        const i = cursor++;
        if (!(i in state)) state[i] = initial;
        return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v; }];
      },
      useEffect(fn) { cleanups.push(fn()); },
    },
    'react-native': { View: 'view', Text: 'text', StyleSheet: { create: x => x } },
  };
  function render(fn) {
    cursor = 0;
    cleanups.splice(0).forEach(clean => clean?.());
    const nodes = [];
    function visit(n) {
      if (Array.isArray(n)) return n.forEach(visit);
      if (!n?.props) return;
      nodes.push(n);
      visit(n.props.children);
    }
    visit(fn());
    return type => nodes.filter(n => n.type === type).map(n => n.props);
  }
  return { adapters, render, useTheme: () => ({ colors: {}, isDark: lang === 'en' }),
    useI18n: () => ({ t: (key, params) => translate(lang, key, params) }) };
}

function mountMap(enabled, raw = false) {
  const { adapters, render, useTheme, useI18n } = harness();
  const module = loadWithAdapters('src/components/travel/TripMap.js', {
    ...adapters, 'react-native-svg': {}, './TrailMotion': {}, 'expo-constants': { expoConfig: { extra: { googleMapsEnabled: enabled } } },
    'react-native-maps': { __esModule: true, default: 'map', Marker: 'pin', Polyline: 'line' },
    '../../theme/ThemeContext': { useTheme }, '../../i18n/LanguageContext': { useI18n },
    '../../utils/dateUtils': { formatLocalTime: () => '09:00' },
    '../../utils/travelRules': { isPlaceholderName: () => true }, '../Surface': { Touch: 'press' },
  });
  if (raw) return module;
  const { GoogleTripMap: Map, validPoints, routeSegments } = module;
  const sparse = validPoints([{ lat: 0, lng: 0 }, { lat: 90.1, lng: 0 }, { lat: null, lng: 1 },
    { lat: 23, lng: 181 }, { lat: 1, lng: 2 }]);
  assert.equal(sparse.length, 2);
  assert.deepEqual(routeSegments(sparse, sparse), []);
  assert.deepEqual(sparse.map(p => p.stopIndex), [0, 4]);
  const points = validPoints([{ lat: 0, lng: 0 }, { lat: 1, lng: 2 }]);
  return (preview = false) => render(() => Map({ points: preview ? points.slice(0, 1) : points,
    preview, children: { type: 'diagram', props: {} } }));
}

test('无密钥只显示本地路线，不挂载 Google Maps', () => {
  const nodes = mountMap(false)();
  assert.equal(nodes('map').length, 0);
  assert.equal(nodes('diagram').length, 1);
  assert.equal(nodes('text')[0].children, translate('zh', 'map.missing'));
});

test('预览单点不连线，详情可缩放，原生就绪未加载仍超时，重试成功后保留地图', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const render = mountMap(true);
  const preview = render(true);
  assert.equal(preview('diagram').length, 1);
  assert.equal(preview('line').length, 0);
  assert.equal(preview('pin').length, 1);
  assert.equal(preview('map')[0].zoomEnabled, false);
  const detail = render();
  assert.equal(detail('diagram').length, 0);
  assert.equal(detail('map')[0].zoomEnabled, true);
  assert.equal(detail('line')[0].coordinates.length, 2);
  detail('map')[0].onMapReady();
  t.mock.timers.tick(12000);
  const failed = render();
  assert.equal(failed('diagram').length, 1);
  failed('press')[0].onPress();
  render()('map')[0].onMapLoaded();
  assert.equal(render()('text').length, 0);
  assert.equal(render(true)('diagram').length, 0);
  t.mock.timers.tick(13000);
  assert.equal(render()('map').length, 1);
});

function mountTravel(lang, checkin = {}, sample) {
  const { adapters, render, useTheme, useI18n } = harness(lang);
  const calls = [];
  const records = sample || [{ tripId: 'active', timestamp: 1 }, { id: 'stop', tripId: 'active', timestamp: 2, locationName: '台北站 Taipei Station' }];
  const Screen = loadWithAdapters('src/screens/TravelScreen.js', {
    ...adapters, '../components/Controls': { Dialog: 'dialog', Btn: 'btn' },
    '@expo/vector-icons': { Ionicons: 'icon' }, '../components/FeedbackMotion': { FeedbackMotion: 'motion' },
    '../components/Surface': { Scene: 'scene', Touch: 'touch' }, '@react-navigation/native': { useIsFocused: () => true },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24 }) },
    '../storage/store': { getLastMode: async () => 'walk' }, '../utils/dateUtils': { formatLocalTime: () => '09:00' },
    '../utils/travelRules': require('../src/utils/travelRules.js'),
    '../utils/travelInsights': { getTimeContextPlaceOptions: () => [] },
    '../theme/ThemeContext': { useTheme }, '../i18n/LanguageContext': { useI18n },
    '../backup/schedule': {}, './RouteMapScreen': 'map', '../components/TripReceiptModal': 'receipt',
    '../components/BackfillModal': 'backfill', '../components/travel/UndoBar': 'undo', '../components/travel/PointEditSheet': 'sheet',
    '../components/travel/SegmentModeSheet': 'segment', '../components/travel/TripRenameModal': 'rename',
    './home/useTripCheckIn': { useTripCheckIn: () => ({ ...checkin, handleDirectEndTrip(id, close) { calls.push(id); close(); } }) },
    '../components/travel/Routes': { RouteRow: 'routes' }, './home/TravelScene': 'travel', '../services/quickCheckIn': { makeRecordId: () => 'bf-1' }, './home/FirstUseTip': {},
    './home/HomeData': { useHomeData: () => ({ today: records, history: {}, trips: [{ id: 'active', isActive: true }] }) },
  }).default;
  return { render, Screen, calls };
}

test('打卡等待定位、超时和收起时行程页顶部不位移，保留撤销和重试', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const checkin = {
    handleCheckinPress() {
      checkin.locationRecordId = 'stop';
      checkin.locStatus = 'pending';
      checkin.undoAction = { expiresAt: 5000 };
    },
    clearLocation() { checkin.locStatus = null; },
    handleLocBarPress: t.mock.fn(),
  };
  const { render, Screen } = mountTravel('zh', checkin);
  function checkTop() {
    const nodes = render(Screen);
    const children = nodes('scene')[0].children.filter(Boolean);
    assert.equal(children[0].type, 'travel');
    if (checkin.locStatus) {
      const notices = children[0].props.children.filter(Boolean);
      assert.deepEqual(notices.map(n => n.type), ['motion', 'undo']);
      assert.equal(notices[0].props.children.type, 'touch');
      assert.equal(notices[1].props.expiresAt, checkin.undoAction.expiresAt);
    }
    return nodes;
  }
  checkTop()('travel')[0].onCheckinPress();
  const pending = checkTop();
  assert.equal(pending('touch')[0].disabled, true);
  assert.equal(pending('undo')[0].visible, true);
  t.mock.timers.tick(4000);
  assert.equal(checkTop()('touch').length, 1);
  checkin.locStatus = 'timeout';
  const retry = checkTop()('touch')[0];
  assert.equal(retry.disabled, false);
  assert.equal(retry.children[0].props.name, 'refresh');
  retry.onPress();
  assert.equal(checkin.handleLocBarPress.mock.callCount(), 1);
  t.mock.timers.tick(3000);
  assert.equal(checkTop()('touch').length, 0);
});

test('中英文结束弹窗展示末站和站数，取消不写入，确认只结束当前行程', () => {
  for (const lang of ['zh', 'en']) {
    const { render, Screen, calls } = mountTravel(lang);
    render(Screen)('travel')[0].onEndTrip();
    const open = render(Screen);
    assert.equal(open('dialog')[0].visible, true);
    const text = JSON.stringify(open('text'));
    for (const value of ['台北站 Taipei Station', '09:00', translate(lang, 'map.stops', { n: 2 })]) assert.ok(text.includes(value));
    open('btn')[0].onPress();
    assert.deepEqual(calls, []);
    assert.equal(render(Screen)('dialog')[0].visible, false);
    render(Screen)('sheet')[0].onEndTrip();
    render(Screen)('btn')[1].onPress();
    assert.deepEqual(calls, ['active']);
    assert.equal(render(Screen)('dialog')[0].visible, false);
  }
});

test('今日出行按趟相加，剔除早晚通勤之间的空档', () => {
  const sample = [8, 8.5, 18, 18.5].map((hour, i) => ({ timestamp: hour * 3600000, tripId: i < 2 ? 'a' : 'b' }));
  const { render, Screen } = mountTravel('zh', {}, sample);
  assert.equal(render(Screen)('travel')[0].travelDurationSec, 3600);
});

test('仅当前打卡回填坐标时生长最后一段，断点、撤销和旧记录不连线', () => {
  const { splitTrail } = mountMap(true, true);
  const points = [{ stopIndex: 0, id: 'a' }, { stopIndex: 1, id: 'b' }];
  const coords = [1, 2];
  assert.deepEqual(splitTrail(points, coords, 'b'), { fixed: [], growing: [1, 2] });
  assert.deepEqual(splitTrail(points, coords, null), { fixed: [[1, 2]], growing: null });
  assert.deepEqual(splitTrail(points, coords, 'a'), { fixed: [[1, 2]], growing: null });
  points[1].stopIndex = 2;
  assert.deepEqual(splitTrail(points, coords, 'b'), { fixed: [], growing: null });
  assert.deepEqual(splitTrail(points.slice(0, 1), [1], 'b'), { fixed: [], growing: null });
});

test('慢定位只在坐标就绪时播放一次，撤销、切页、减少动态效果及后台中止后不重播', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let cursor, onState, start;
  const slots = [];
  const { useTrailMotion } = loadWithAdapters('src/components/travel/TrailMotion.js', {
    'react/jsx-runtime': {}, 'react-native-svg': {},
    'react-native-reanimated': { createAnimatedComponent: x => x },
    'react-native': { AppState: { currentState: 'active', addEventListener(_, fn) { onState = fn; return { remove() {} }; } } },
    react: {
      useState(value) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = value;
        return [slots[i], v => { slots[i] = v; }];
      },
      useRef: current => slots[cursor++] ??= { current },
      useEffect(fn, deps) {
        const i = cursor++;
        if (slots[i] && deps.every((v, j) => slots[i].deps[j] === v)) return;
        slots[i]?.cleanup?.();
        slots[i] = { deps, cleanup: fn() };
      },
    },
  });
  const render = (id, last = id, visible = true) => {
    cursor = 0;
    const motion = useTrailMotion(id, last, visible);
    start = motion.onTrailStart;
    return motion.growingId;
  };
  assert.equal(render('b', null), null);
  t.mock.timers.tick(10000);
  assert.equal(render('b'), 'b');
  t.mock.timers.tick(900);
  assert.equal(render('b'), 'b');
  start('b');
  assert.equal(render('b'), 'b');
  t.mock.timers.tick(550);
  assert.equal(render('b'), 'b');
  t.mock.timers.tick(50);
  assert.equal(render('b'), null);
  assert.equal(render('c'), 'c');
  assert.equal(render(null, 'b'), null);
  assert.equal(render('d', 'd', false), null);
  assert.equal(render('d'), null);
  assert.equal(render('e'), 'e');
  onState('background');
  assert.equal(render('e'), null);
  onState('active');
  assert.equal(render('e'), null);
});

test('出行页同级入口互斥不叠开，保留打卡点编辑到结束确认的父子层级', () => {
  const { render, Screen, calls } = mountTravel('zh');
  const travel = () => render(Screen)('travel')[0];
  // 1. 先点出行方式，再快速点补记与行程重命名，只保留出行方式。
  travel().onModesChange(true);
  travel().onOpenBackfill();
  travel().onRenameTrip({ tripId: 'active' });
  let nodes = render(Screen);
  assert.equal(nodes('travel')[0].modesOpen, true);
  assert.equal(nodes('backfill').length, 0);
  assert.equal(nodes('rename')[0].visible, false);
  nodes('travel')[0].onModesChange(false);
  assert.equal(render(Screen)('travel')[0].modesOpen, false);

  // 2. 先点补记，再快速点出行方式、地图和小票，只保留补记。
  travel().onOpenBackfill();
  travel().onModesChange(true);
  travel().onShowMap({ tripId: 'active', records: [] });
  travel().onShowReceipt({ tripId: 'active', records: [] });
  nodes = render(Screen);
  assert.equal(nodes('backfill').length, 1);
  assert.equal(nodes('travel')[0].modesOpen, false);
  assert.equal(nodes('map').length, 0);
  assert.equal(nodes('receipt').length, 0);
  nodes('backfill')[0].onClose();
  assert.equal(render(Screen)('backfill').length, 0);

  // 3. 打卡点编辑内打开结束确认是合法父子层级；取消回到编辑，确认后两层同关。
  travel().onRenamePoint({ id: 'stop', timestamp: 2 });
  travel().onModesChange(true);
  nodes = render(Screen);
  assert.equal(nodes('sheet')[0].visible, true);
  assert.equal(nodes('travel')[0].modesOpen, false);
  nodes('sheet')[0].onEndTrip();
  nodes = render(Screen);
  assert.equal(nodes('sheet')[0].visible, true);
  assert.equal(nodes('dialog')[0].visible, true);
  nodes('btn')[0].onPress();
  nodes = render(Screen);
  assert.equal(nodes('sheet')[0].visible, true);
  assert.equal(nodes('dialog')[0].visible, false);
  nodes('sheet')[0].onEndTrip();
  render(Screen)('btn')[1].onPress();
  assert.deepEqual(calls, ['active']);
  nodes = render(Screen);
  assert.equal(nodes('sheet')[0].visible, false);
  assert.equal(nodes('dialog')[0].visible, false);
});
