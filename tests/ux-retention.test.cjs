const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translate } = require('../src/i18n/translations.js');

const jsx = (type, props) => ({ type, props });
function harness() {
  let state;
  return {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState: initial => [state ?? initial, value => { state = value; }] },
    '../Surface': { Touch: 'press' }, '../../components/Surface': { Touch: 'press' },
    'react-native': { StyleSheet: { create: styles => styles }, TouchableOpacity: 'press' },
    '../../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ t: key => translate('en', key) }) },
  };
}

test('历史筛选一键恢复全部，不影响记录', () => {
  const { useHistoryFilters } = loadWithAdapters('src/components/insights/HistoryFilters.js', {
    ...harness(), '@expo/vector-icons': {}, '../Controls': {},
  });
  const first = useHistoryFilters();
  assert.equal(first.active, false);
  first.set({ range: 'week', query: 'Station', kind: 'walk' });
  assert.equal(useHistoryFilters().active, true);
  useHistoryFilters().reset();
  assert.deepEqual(useHistoryFilters().filters, { range: 'all', query: '', kind: null });
});

test('未访问的页签不消耗提示，跳过和重进不重复展示，两项任务独立', async () => {
  const seen = new Map();
  const storage = { async getItem(key) { return seen.get(key); }, async setItem(key, value) { seen.set(key, value); } };
  async function mount(task, focused) {
    const adapters = harness();
    let effect;
    adapters.react.useEffect = fn => { effect = fn; };
    const { default: Tip } = loadWithAdapters('src/screens/home/FirstUseTip.js', {
      ...adapters, '@react-navigation/native': { useIsFocused: () => focused },
      '@react-native-async-storage/async-storage': storage,
    });
    const render = () => Tip({ task });
    render();
    effect();
    await new Promise(resolve => setImmediate(resolve));
    return render;
  }
  assert.equal((await mount('focus', false))(), null);
  assert.equal(seen.size, 0);
  const page = await mount('focus', true);
  const skip = page().props.children.find(child => child.type === 'press');
  skip.props.onPress();
  assert.equal(page(), null);
  assert.equal((await mount('focus', true))(), null);
  assert.ok((await mount('travel', true))());
});

test('系统专注占位名随语言展示，保留用户自己的任务名', () => {
  const { isUnnamedFocus } = require('../src/utils/focusRules.js');
  for (const name of ['未命名专注', 'Unnamed Focus', 'Unnamed focus', null]) {
    assert.equal(isUnnamedFocus(name), true);
  }
  assert.equal(isUnnamedFocus('Unnamed Focus notes'), false);
});

test('减少动效时仍通过文字提供完成结果和四种保存操作', () => {
  const adapters = harness();
  adapters['react-native'].Animated = {};
  const { default: Harvest } = loadWithAdapters('src/components/pomodoro/FocusHarvestView.js', {
    ...adapters, 'react-native-reanimated': {}, '../Controls': { Btn: 'button' },
    '../../utils/focusCategories': { FOCUS_CATEGORIES: [] }, './TomatoVisual': {}, './FocusDial': {},
  });
  for (const lang of ['en', 'zh']) {
    const t = (key, params) => translate(lang, key, params);
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(Harvest({ t, reduceMotion: true, colors: {}, durationMin: 25, harvestDurationSec: 300,
      todayCount: 1, shortRestMin: 5, isSavingRecord: false }));
    assert.ok(nodes.some(node => node.props.children === t('pomodoro.harvestTitle')));
    assert.ok(nodes.some(node => node.props.children === t('pomodoro.harvestSub', { n: 2, min: 5, cat: '' })));
    assert.deepEqual(nodes.filter(node => node.type === 'button').map(node => node.props.label), [
      t('pomodoro.saveAndRestBtn', { min: 5 }), t('pomodoro.saveAndAnotherBtn', { min: 25 }),
      t('pomodoro.saveOnlyLink'), t('pomodoro.saveAnother5MinLink'),
    ]);
  }
});

test('仅修改专注分类不改任务名，清空任务名不写入分类文案', () => {
  const { focusEditPatch } = require('../src/utils/focusRules.js');
  for (const goalName of [null, '未命名专注', 'Unnamed Focus', ' Reading ']) {
    const original = { goalName, category: 'study' };
    const name = goalName === ' Reading ' ? 'Reading' : '';
    assert.deepEqual(focusEditPatch(original, 'work', name), { category: 'work' });
  }
  const original = { goalName: 'Reading', category: 'study' };
  assert.deepEqual(focusEditPatch(original, 'study', '   '), { goalName: null });
  assert.deepEqual(focusEditPatch(original, 'study', ' Writing '), { goalName: 'Writing' });
  assert.deepEqual(focusEditPatch(original, 'study', 'Reading'), {});
});
