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

function mountMap(enabled) {
  const { adapters, render, useTheme, useI18n } = harness();
  const { GoogleTripMap: Map, validPoints, routeSegments } = loadWithAdapters('src/components/travel/TripMap.js', {
    ...adapters, 'expo-constants': { expoConfig: { extra: { googleMapsEnabled: enabled } } },
    'react-native-maps': { __esModule: true, default: 'map', Marker: 'pin', Polyline: 'line' },
    '../../theme/ThemeContext': { useTheme }, '../../i18n/LanguageContext': { useI18n },
    '../../utils/dateUtils': { formatLocalTime: () => '09:00' },
    '../../utils/travelRules': { isPlaceholderName: () => true }, '../Surface': { Touch: 'press' },
  });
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
  assert.equal(preview('line').length, 0);
  assert.equal(preview('pin').length, 1);
  assert.equal(preview('map')[0].zoomEnabled, false);
  const detail = render();
  assert.equal(detail('map')[0].zoomEnabled, true);
  assert.equal(detail('line')[0].coordinates.length, 2);
  detail('map')[0].onMapReady();
  t.mock.timers.tick(12000);
  const failed = render();
  assert.equal(failed('diagram').length, 1);
  failed('press')[0].onPress();
  render()('map')[0].onMapLoaded();
  assert.equal(render()('text').length, 0);
  t.mock.timers.tick(13000);
  assert.equal(render()('map').length, 1);
});

test('中英文结束弹窗展示末站和站数，取消不写入，确认只结束当前行程', () => {
  for (const lang of ['zh', 'en']) {
    const { adapters, render, useTheme, useI18n } = harness(lang);
    const calls = [];
    const records = [{ timestamp: 1 }, { timestamp: 2, locationName: '台北站 Taipei Station' }];
    const Screen = loadWithAdapters('src/screens/TravelScreen.js', {
      ...adapters, '../components/Controls': { Dialog: 'dialog', Btn: 'btn' },
      '../components/Surface': { Scene: 'scene' }, '@react-navigation/native': { useIsFocused: () => true },
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
      '../storage/store': { getLastMode: async () => 'walk' }, '../utils/dateUtils': { formatLocalTime: () => '09:00' },
      '../utils/travelRules': { groupTripRecords: () => [{ tripId: 'active', records }], isPlaceholderName: () => false },
      '../utils/travelInsights': { getTimeContextPlaceOptions: () => [] },
      '../theme/ThemeContext': { useTheme }, '../i18n/LanguageContext': { useI18n },
      '../backup/schedule': {}, './RouteMapScreen': {}, '../components/TripReceiptModal': {},
      '../components/BackfillModal': {}, '../components/travel/UndoBar': {}, '../components/travel/PointEditSheet': 'sheet',
      '../components/travel/SegmentModeSheet': {}, '../components/travel/TripRenameModal': {},
      './home/useTripCheckIn': { useTripCheckIn: () => ({ handleDirectEndTrip(id, close) { calls.push(id); close(); } }) },
      './home/TravelScene': 'travel', '../services/quickCheckIn': {}, './home/FirstUseTip': {},
      './home/HomeData': { useHomeData: () => ({ today: records, history: {}, trips: [{ id: 'active', isActive: true }] }) },
    }).default;
    render(Screen)('travel')[0].onEndTrip();
    const open = render(Screen);
    assert.equal(open('dialog')[0].visible, true);
    const text = JSON.stringify(open('text'));
    for (const value of ['台北站 Taipei Station', '09:00', translate(lang, 'map.stops', { n: 2 })]) assert.ok(text.includes(value));
    open('btn')[0].onPress();
    assert.deepEqual(calls, []);
    assert.equal(render(Screen)('dialog').length, 0);
    render(Screen)('sheet')[0].onEndTrip();
    render(Screen)('btn')[1].onPress();
    assert.deepEqual(calls, ['active']);
    assert.equal(render(Screen)('dialog').length, 0);
  }
});
