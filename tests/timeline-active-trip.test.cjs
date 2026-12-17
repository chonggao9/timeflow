const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('时间线只在活跃行程卡片提供结束按钮', () => {
  const jsx = (type, props) => ({ type, props });
  const { default: Timeline } = loadWithAdapters('src/components/Timeline.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useMemo: (make) => make(), useState: (initial) => [initial, () => {}] },
    'react-native': { View: 'View', Text: 'Text', TouchableOpacity: 'Button', StyleSheet: { create: (styles) => styles } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '../utils/stats': require('../src/utils/stats.js'),
    '../utils/dateUtils': require('../src/utils/dateUtils.js'),
    '../utils/travelRules': require('../src/utils/travelRules.js'),
    '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: (key) => key, lang: 'zh' }) },
    './Surface': { Touch: 'Button' },
    './ModeIcon': 'ModeIcon',
  });
  const group = (tripId, startTs) => ({
    tripId, startTs, endTs: startTs,
    records: [{ id: tripId, timestamp: startTs, locationName: '站点', mode: 'walk' }],
  });
  const groups = [group('newer', 100_000), group('active', 50_000)];
  const ended = [];
  const props = { groups, onEndTrip: (id) => ended.push(id) };

  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (!node?.props) return [];
    const children = node.props.children;
    if (node.type === 'Button' && Array.isArray(children) &&
        children.some((child) => child?.props?.children === 'trip.end')) return [node];
    return buttons(children);
  }

  const matching = buttons(Timeline({ ...props, activeTripId: 'active' }));
  assert.equal(matching.length, 1);
  matching[0].props.onPress();
  assert.deepEqual(ended, ['active']);
  assert.equal(buttons(Timeline({ ...props, activeTripId: 'not-visible' })).length, 0);
});
