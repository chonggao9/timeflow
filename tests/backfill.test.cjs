const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('相邻点补记沿用原行程，改选相对时间后按预览时间自动归组', async (t) => {
  const now = 1900000000000;
  const clock = t.mock.method(Date, 'now', () => now);
  const state = [];
  let index;
  const jsx = (type, props) => ({ type, props });
  const { default: Backfill } = loadWithAdapters('src/components/BackfillModal.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useMemo: fn => fn(),
      useState(initial) {
        const i = index++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], value => { state[i] = value; }];
      },
    },
    'react-native': { StyleSheet: { create: styles => styles } },
    '@expo/vector-icons': {},
    '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: (key, args) => args?.time ?? key }) },
    '../utils/dateUtils': { formatLocalTime: time => String(time) },
    './Surface': { Touch: 'press' }, './Controls': { Btn: 'submit' },
  });
  const initial = { mode: 'walk', timestamp: now - 90000, tripId: 'original' };
  let saved;
  function render() {
    index = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(Backfill({ visible: true, initial, commonPlaces: ['Station'], onSave: data => { saved = data; } }));
    return nodes;
  }
  const submit = () => render().find(node => node.type === 'submit').props;
  assert.equal(submit().label, String(initial.timestamp));
  await submit().onPress();
  assert.deepEqual(saved, { ...initial, locationName: 'Station' });
  render().find(node => node.props.children?.props?.children === 'home.m5Ago').props.onPress();
  const preview = submit().label;
  clock.mock.mockImplementation(() => now + 60000);
  await submit().onPress();
  assert.equal(saved.timestamp, now - 300000);
  assert.equal(String(saved.timestamp), preview);
  assert.equal(saved.tripId, undefined);
});
