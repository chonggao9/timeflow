const assert = require('node:assert/strict');
const test = require('node:test');
const { buildTripReceipt, buildTripReceiptText } = require('../src/utils/tripReceipt.js');

test('行程小票图片数据和分享文本共用编号、地点、时间与分段', () => {
  const at = (minute) => new Date(2026, 0, 2, 9, minute).getTime();
  const receipt = buildTripReceipt({
    tripId: 'old-ab12345', startTs: at(0), endTs: at(30), mode: 'drive',
    records: [
      { id: 'first', timestamp: at(5), locationName: '未知位置', mode: 'walk' },
      { id: 'last', timestamp: at(25), locationName: '车站', mode: 'bike' },
    ],
  }, 'Unnamed');
  assert.deepEqual(receipt, {
    startTs: at(0),
    serialNo: 'TF-20260102-B12345',
    durationSec: 1800,
    mode: 'drive',
    firstName: 'Unnamed',
    lastName: '车站',
    stops: [
      { id: 'first', placeName: 'Unnamed', time: '09:05', mode: 'bike', legSec: 1200 },
      { id: 'last', placeName: '车站', time: '09:25', mode: undefined, legSec: null },
    ],
  });
  const t = (key, params) => params ? `${key}=${params.n}` : key;
  const text = buildTripReceiptText(receipt, t, 'en', 'Jan 2');
  assert.equal(text, [
    '┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓', '  ✦ TIMEFLOW · receipt.title ✦', '  Jan 2',
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛', '',
    'receipt.departure / receipt.arrival: Unnamed → 车站',
    'receipt.duration: 30 min · receipt.stops=2', '',
    '────────── [途经明细] ──────────', '09:05  Unnamed', '   ↓   20 min · mode.bike 🚲', '09:25  车站',
    '───────────────────────────────', 'receipt.serial: TF-20260102-B12345', '★ receipt.footer ★',
  ].join('\n'));
  assert.equal(buildTripReceiptText(buildTripReceipt({}, 'Unnamed', at(0)), t, 'en', 'Jan 2'), '');
});

test('小票只缩略顶部地址，保留完整长图和可达的操作区', () => {
  const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
  const { createThemeColors, layoutForWidth } = require('../src/theme.js');
  const { translate } = require('../src/i18n/translations.js');
  const jsx = (type, props) => ({ type, props });
  let window, lang, dark;
  const { default: Receipt } = loadWithAdapters('src/components/TripReceiptModal.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useRef: current => ({ current }), useState: value => [value] },
    'react-native': { useWindowDimensions: () => window, StyleSheet: {}, ScrollView: 'scroll', Text: 'text' },
    'react-native-svg': {}, 'react-native-view-shot': {}, 'expo-file-system': {},
    'expo-sharing': {}, 'expo-media-library': {}, 'expo-clipboard': {},
    './Surface': {}, './Controls': { Btn: 'button' }, './ModeIcon': {}, './TouchModal': 'modal',
    '../theme': require('../src/theme.js'),
    '../theme/ThemeContext': { useTheme: () => ({ colors: createThemeColors(dark), layout: layoutForWidth(window.width) }) },
    '../i18n/LanguageContext': { useI18n: () => ({ lang, formatDate: () => '12/18', t: (key, args) => translate(lang, key, args) }) },
    '../utils/stats': require('../src/utils/stats.js'), '../utils/tripReceipt': { buildTripReceipt },
  });
  function nodes(node) {
    if (Array.isArray(node)) return node.flatMap(nodes);
    return node?.props ? [node, ...nodes(node.props.children)] : [];
  }
  for (lang of ['zh', 'en']) for (dark of [true, false]) {
    const address = lang === 'zh' ? '广东省广州市天河区示例街道' : 'Long Example Street, Central District, Building ';
    const records = Array.from({ length: 20 }, (_, i) => ({ id: String(i), timestamp: 60000 * (i + 1), locationName: address + i }));
    const trip = { tripId: 'example', records, mode: 'walk', startTs: 60000, endTs: 1200000 };
    for (const [width, height, fontScale, scrollActions] of [
      [320, 568, 1, false], [390, 844, 1, false], [320, 568, 1.5, true], [390, 844, 1.5, false], [800, 360, 1, true],
    ]) {
      window = { width, height, fontScale };
      const tree = nodes(Receipt({ visible: true, trip }));
      const scroll = tree.find(n => n.type === 'scroll');
      const card = tree.find(n => n.props.collapsable === false);
      const buttons = tree.filter(n => n.type === 'button');
      const secondary = tree.find(n => Array.isArray(n.props.children) && n.props.children.includes(buttons[1]));
      assert.equal(secondary.props.style.flexDirection, width < 360 || fontScale > 1.15 ? 'column' : 'row');
      assert.deepEqual(buttons.map(n => n.props.label), ['receipt.saveLocal', 'receipt.close', 'receipt.share'].map(key => translate(lang, key)));
      for (const button of buttons) {
        assert.equal(nodes(scroll).includes(button), scrollActions);
        assert.ok(!nodes(card).includes(button));
      }
      const texts = nodes(card).filter(n => n.type === 'text');
      const summary = texts.filter(n => n.props.numberOfLines === 1);
      assert.deepEqual(summary.map(n => n.props.accessibilityLabel), [address + 0, address + 19]);
      for (const row of records) {
        assert.ok(texts.some(n => !n.props.numberOfLines && Array.isArray(n.props.children) && n.props.children.includes(row.locationName)));
      }
    }
  }
});
