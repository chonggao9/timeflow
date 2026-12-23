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

test('恢复冲突后保留来源供重新预览，成功后释放来源仍能撤销', async () => {
  const adapters = harness();
  const slots = [];
  let i, effect, attempts = 0, closed = false;
  const source = { pkg: { data: {} }, name: 'local' };
  const props = {
    source, visible: true,
    onReleaseSource(value) {
      assert.equal(value, source);
      props.source = { pkg: null };
    },
    onClose() { closed = true; },
  };
  const { default: Sheet } = loadWithAdapters('src/components/backup/RestoreSheet.js', {
    ...adapters, '@expo/vector-icons': {}, '../Controls': { Btn: 'btn' }, './Buttons': {},
    '../../backup/format': require('../src/backup/format.js'),
    react: {
      useEffect(fn) { effect = fn; },
      useState(initial) {
        const index = i++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], value => {
          slots[index] = typeof value === 'function' ? value(slots[index]) : value;
        }];
      },
    },
    '../../backup/restore': {
      async previewRestore(pkg, active) {
        assert.equal(pkg, source.pkg);
        assert.ok(active());
        return { tables: {} };
      },
      async restoreFromPackage(pkg, mode) {
        assert.equal(mode, 'merge');
        return ++attempts === 1 ? { code: 'CONFLICT' } : { ok: true, safeName: 'safe', safeFingerprint: 'fp' };
      },
      async undoRestore(...args) {
        assert.deepEqual(args, ['safe', 'fp']);
        return { ok: true };
      },
    },
  });
  function button(label) {
    i = 0;
    function find(node) {
      if (Array.isArray(node)) return node.map(find).find(Boolean);
      if (node?.props?.value === 'merge' && label === 'merge') return node.type(node.props).props;
      if (node?.type === 'btn' && node.props.label === translate('en', label)) return node.props;
      if (node?.props) return find(node.props.children);
    }
    return find(Sheet(props));
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(props.source, source);
    button(attempt ? 'restore.confirmMerge' : 'restore.confirmReplace');
    const cleanup = effect();
    assert.ok(button(attempt ? 'restore.confirmMerge' : 'restore.confirmReplace').disabled);
    await Promise.resolve();
    if (!attempt) button('merge').onPress();
    await button('restore.confirmMerge').onPress();
    cleanup();
  }
  assert.equal(props.source.pkg, null);
  button('restore.undo');
  effect();
  assert.ok(!slots.some(value => value?.source === source));
  await button('restore.undo').onPress();
  assert.equal(closed, true);
});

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

test('窄屏历史筛选可打开全部选项并保留搜索条件', () => {
  const adapters = harness();
  adapters['react-native'].useWindowDimensions = () => ({ width: 320, fontScale: 1.5 });
  const { HistoryFilters } = loadWithAdapters('src/components/insights/HistoryFilters.js', {
    ...adapters, '@expo/vector-icons': {}, '../Controls': { Dialog: 'dialog' },
  });
  const state = { filters: { range: 'all', query: 'West', kind: null }, set: next => { state.filters = next; } };
  const render = () => HistoryFilters({ state, allKinds: 'All', options: [{ key: 'walk', label: 'Walk' }] });
  const row = () => render().props.children.at(-1).props.children;
  assert.equal(row()[0].length, 1);
  row()[1].props.onPress();
  const dialog = row()[2];
  assert.equal(dialog.type, 'dialog');
  const choices = dialog.props.children[0];
  assert.equal(choices.length, 2);
  choices[1].props.onPress();
  assert.deepEqual(state.filters, { range: 'all', query: 'West', kind: 'walk' });
  assert.equal(row()[2], false);
});

test('专注撤销条独立于滚动内容，过期后不占空间', () => {
  const adapters = harness();
  adapters['react-native'].ScrollView = 'scroll';
  const { default: Running } = loadWithAdapters('src/components/pomodoro/FocusRunningView.js', {
    ...adapters, '../Feedback': { UndoNotice: 'undo' }, '../Controls': {}, './FocusDial': {},
  });
  const onUndoLayout = () => {};
  const render = undoCountdown => Running({ colors: {}, insets: { top: 0 }, selectedCategoryMeta: {},
    t: key => key, formatTime: () => '25:00', undoCountdown, onUndoLayout }).props.children;
  const [scroll, footer] = render(5);
  assert.equal(scroll.type, 'scroll');
  assert.equal(footer.props.onLayout, onUndoLayout);
  assert.equal(footer.props.children.type, 'undo');
  assert.equal(render(0)[1], false);
});

test('统计失败隐藏旧数值并支持重试，批量改名核对范围、版本和重复提交', async () => {
  const slots = [];
  let cursor, onFocus, result, revision = 'v1';
  const writes = [];
  const adapters = harness();
  const { default: Screen } = loadWithAdapters('src/screens/InsightsScreen.js', {
    'react/jsx-runtime': adapters['react/jsx-runtime'],
    react: {
      useEffect() {}, useCallback: fn => fn, useMemo: fn => fn(),
      useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
      },
    },
    'react-native': { ...adapters['react-native'], ActivityIndicator: 'spinner', ScrollView: 'scroll',
      AppState: { addEventListener() {} }, useWindowDimensions: () => ({ width: 320, fontScale: 1.5 }) },
    '@react-navigation/native': { useFocusEffect: fn => { onFocus = fn; } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@react-native-async-storage/async-storage': {}, '@expo/vector-icons': {},
    '../storage/store': { getDataRevision: async () => revision,
      async renameFocusTask(...args) {
        writes.push(args);
        if (writes.length === 1) throw Error('write failed');
      },
      async readInsightsSnapshot(revision) {
      if (result === undefined) throw Error('read failed');
      if (result === null) assert.equal(revision, 'v1');
      return result;
    } },
    '../theme': require('../src/theme.js'), '../theme/ThemeContext': { useTheme: () => ({ colors: {}, layout: { inset: 12 } }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: (key, params) => translate('en', key, params) }) },
    '../backup/schedule': { notifyDataChanged() {} },
    '../utils/focusRules': require('../src/utils/focusRules.js'),
    '../utils/analytics': require('../src/utils/analytics.js'), '../utils/travelInsights': { filterTravelRecords: () => [] },
    '../utils/stats': { computePathStats: () => assert.fail('专注页不应计算出行路段') }, '../components/Surface': {},
    '../components/Controls': { Btn: 'btn', Dialog: 'dialog', Field: 'field' }, '../components/insights/FocusInsights': 'focus',
    '../components/insights/TravelInsights': {}, '../components/insights/TravelHistoryModal': {},
    '../components/FocusHistoryModal': {}, './RouteMapScreen': {}, '../components/TripReceiptModal': {},
    '../components/TripDetailView': {},
  });
  const render = () => {
    cursor = 0;
    return Screen({}).props.children;
  };
  const content = () => render().find(n => n?.type === 'scroll').props.children.at(-1);
  assert.equal(content().type, 'spinner');
  for (const next of [{ revision: 'v1', focusSessions: [{ id: 1 }], records: [] }, null]) {
    result = undefined;
    onFocus();
    await new Promise(resolve => setImmediate(resolve));
    const [error, retry] = content().props.children;
    assert.equal(error.props.children, translate('en', 'insights_loadFailed'));
    result = next;
    const pending = retry.props.onPress();
    assert.equal(content().type, 'spinner');
    await pending;
    assert.equal(content().type, 'focus');
    assert.equal(content().props.focusSessions[0].id, 1);
  }

  revision = 'v2';
  result = { revision, records: [], focusSessions: [
    { goalName: ' Read ', timestamp: Date.now() }, { goalName: 'Read', timestamp: 1 },
    { goalName: 'Other', timestamp: 1 },
  ] };
  onFocus();
  await new Promise(resolve => setImmediate(resolve));
  content().props.onRenameTask('Read');
  const dialog = () => render().find(n => n?.type === 'dialog' && n.props.visible)?.props;
  const field = () => dialog().children.find(n => n?.type === 'field').props;
  const save = () => dialog().children.at(-1).props.children.at(-1).props;
  assert.equal(save().label, 'Rename 2 sessions');
  assert.ok(dialog().children.some(n => n?.props?.children === '1 session is outside this date range.'));
  field().onChangeText('Study');
  const submit = save().onPress;
  const pending = submit();
  assert.equal(dialog().busy, true);
  await Promise.all([pending, submit()]);
  assert.deepEqual(writes, [['Read', 'Study', 'v2', 2]]);
  assert.equal(field().value, 'Study');
  revision = 'v3';
  result = { ...result, revision, focusSessions: result.focusSessions.slice(0, 1) };
  await save().onPress();
  assert.equal(writes.length, 1);
  assert.equal(save().label, 'Rename 1 session');
  await save().onPress();
  assert.equal(writes.length, 2);
  assert.equal(dialog(), undefined);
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

test('收获界面通过文字提供完成结果和四种保存操作', () => {
  const adapters = harness();
  const { default: Harvest } = loadWithAdapters('src/components/pomodoro/FocusHarvestView.js', {
    ...adapters, '../Controls': { Btn: 'button' },
    '../../utils/focusCategories': { FOCUS_CATEGORIES: [] }, './FocusDial': {},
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
    visit(Harvest({ t, colors: {}, durationMin: 25, harvestDurationSec: 300,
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

test('九种历史占位名切换语言时识别，普通名称保持原样', () => {
  const { isUnnamedFocus } = require('../src/utils/focusRules.js');
  const { translations } = require('../src/i18n/translations.js');
  for (const lang of Object.keys(translations)) {
    const name = translate(lang, 'home.unnamedFocus');
    assert.ok(isUnnamedFocus(name), lang);
    assert.ok(!isUnnamedFocus(name + ' 2'));
  }
});
