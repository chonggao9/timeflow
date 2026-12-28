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
    '../../storage/preferenceKeys': require('../src/storage/preferenceKeys.js'),
    react: {
      useRef: current => slots[i++] ??= { current },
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

test('历史筛选合并连续输入，清空和重置立即生效，不影响记录', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slots = [];
  let cursor, cleanup;
  function render() { cursor = 0; return useHistoryFilters(); }
  const { useHistoryFilters } = loadWithAdapters('src/components/insights/HistoryFilters.js', {
    '../EmptyState': 'empty', '../Search': { SearchField: 'search' },
    ...harness(), '@expo/vector-icons': {}, '../Controls': {},
    react: {
      useState(value) {
        const i = cursor++;
        return [slots[i] ??= value, next => { slots[i] = next; }];
      },
      useEffect(fn, [key]) {
        if (key === slots[2]) return;
        slots[2] = key;
        cleanup?.();
        cleanup = fn();
      },
    },
  });
  const first = render();
  assert.equal(first.active, false);
  first.set({ range: 'week', query: 'Station', kind: 'walk' });
  assert.equal(render().active, true);
  t.mock.timers.tick(100);
  first.set({ ...render().filters, query: 'Station B' });
  assert.equal(render().filters.query, 'Station B');
  t.mock.timers.tick(149);
  assert.equal(render().query, '');
  t.mock.timers.tick(1);
  assert.equal(render().query, 'Station B');
  first.set({ ...render().filters, query: '' });
  assert.equal(render().query, '');
  first.set({ ...render().filters, query: 'C' });
  render().reset();
  assert.deepEqual(render().filters, { range: 'all', query: '', kind: null });
  t.mock.timers.tick(200);
  assert.equal(render().query, '');
});

test('窄屏历史筛选可打开全部选项并保留搜索条件', () => {
  const adapters = harness();
  adapters['react-native'].Keyboard = { dismiss() {} };
  adapters['react-native'].useWindowDimensions = () => ({ width: 320, fontScale: 1.5 });
  const { HistoryFilters } = loadWithAdapters('src/components/insights/HistoryFilters.js', {
    '../EmptyState': 'empty', '../Search': { SearchField: 'search' },
    ...adapters, '@expo/vector-icons': {}, '../Controls': { Dialog: 'dialog' },
  });
  const state = { filters: { range: 'all', query: 'West', kind: null }, set: next => { state.filters = next; } };
  const render = () => HistoryFilters({ state, allKinds: 'All', options: [{ key: 'walk', label: 'Walk' }] });
  render().props.children.find(n => n.type === 'search').props.onChangeText('');
  assert.deepEqual(state.filters, { range: 'all', query: '', kind: null });
  state.filters.query = 'West';
  const row = () => render().props.children.at(-1).props.children;
  assert.equal(row()[0].length, 1);
  row()[1].props.onPress();
  const dialog = row()[2];
  assert.equal(dialog.type, 'dialog');
  const choices = dialog.props.children[0];
  assert.equal(choices.length, 2);
  choices[1].props.onPress();
  assert.deepEqual(state.filters, { range: 'all', query: 'West', kind: 'walk' });
  assert.equal(row()[2].props.visible, false);
});

test('专注撤销条独立于滚动内容，过期移除按钮并原位显示结束时间', () => {
  const adapters = harness();
  adapters['react-native'].ScrollView = 'scroll';
  const { default: Running } = loadWithAdapters('src/components/pomodoro/FocusRunningView.js', {
    ...adapters, '../FeedbackMotion': { FeedbackMotion: 'motion', UndoTrack: 'track' }, '../Feedback': { UndoNotice: 'undo' }, '../Controls': {}, './FocusDial': {},
  });
  let starts = 0;
  const onUndoLayout = () => { starts++; };
  const render = (undoCountdown, isPaused = false) => Running({ endLabel: '预计 10:25 结束', isPaused, colors: {}, insets: { top: 0 }, selectedCategoryMeta: {},
    t: key => key, formatTime: () => '25:00', undoCountdown, onUndoLayout }).props.children;
  const [scroll, footer] = render(5);
  assert.equal(scroll.type, 'scroll');
  assert.equal(starts, 0);
  footer.props.children.props.onLayout({ nativeEvent: { layout: { height: 48 } } });
  assert.equal(starts, 1);
  assert.equal(footer.props.children.props.children[0].type, 'undo');
  assert.equal(footer.props.children.props.children[1].type, 'track');
  const [afterScroll, after] = render(0);
  assert.deepEqual(scroll.props.contentContainerStyle, afterScroll.props.contentContainerStyle);
  assert.deepEqual(footer.props.style, after.props.style);
  assert.ok(!focusNodes(after).some(n => n.type === 'undo'));
  assert.equal(after.props.children.props.children.props.children, '预计 10:25 结束');
  assert.equal(render(0, true)[1].props.children.props.children.props.children, 'pomodoro.pausedLabel');
});

test('统计与回顾独立加载和返回，筛选防覆盖，失败可重试，批量改名核对版本并防重复提交', async () => {
  const slots = [];
  let cursor, onFocus, result, revision = 'v1';
  const placeWrites = [], gate = Promise.withResolvers();
  const writes = [];
  const adapters = harness();
  let pathRuns = 0;
  const saved = { tab: Promise.withResolvers(), range: Promise.withResolvers() };
  const reads = [];
  const effects = [];
  const { default: Screen, TimeReviewScreen } = loadWithAdapters('src/screens/InsightsScreen.js', {
    'react/jsx-runtime': adapters['react/jsx-runtime'],
    react: {
      Fragment: 'fragment', useEffect(fn) { effects.push(fn); }, useCallback: fn => fn, useMemo(fn, deps) {
        const i = cursor++;
        if (!slots[i] || !deps.every((v, j) => Object.is(v, slots[i].deps[j]))) slots[i] = { deps, value: fn() };
        return slots[i].value;
      },
      useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
      },
    },
    'react-native': { ...adapters['react-native'], Alert: { alert() {} }, Modal: 'modal', ActivityIndicator: 'spinner', ScrollView: 'scroll',
      AppState: { addEventListener() {} }, useWindowDimensions: () => ({ width: 320, fontScale: 1.5 }) },
    '@react-navigation/native': { useFocusEffect: fn => { onFocus = fn; } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@react-native-async-storage/async-storage': {
      getItem(key) {
        reads.push(key);
        return saved[key.split('_').at(-1)].promise;
      },
      setItem: async () => {},
    }, '@expo/vector-icons': {},
    '../storage/store': { getDataRevision: async () => revision,
      updateRecord(id, patch) {
        placeWrites.push([id, patch]);
        if (placeWrites.length === 1) return gate.promise;
      },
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
    '../utils/dateUtils': require('../src/utils/dateUtils.js'),
    '../utils/analytics': require('../src/utils/analytics.js'), '../utils/travelInsights': require('../src/utils/travelInsights.js'),
    '../utils/stats': { isPlaceholderName: () => true, computePathStats: rows => {
      if (rows[0]?.tripId === 'perf') {
        pathRuns++;
        return [];
      }
      return rows[0]?.tripId === 'review-t' ? [] : assert.fail('专注页不应计算出行路段');
    } }, '../components/Surface': {},
    '../components/Controls': { Btn: 'btn', Dialog: 'dialog', Field: 'field' }, '../components/insights/FocusInsights': 'focus',
    '../components/insights/TravelInsights': {}, '../components/insights/TravelHistoryModal': {},
    'react-native-reanimated': { View: 'animated' },
    '../components/insights/InsightsMotion': {
      ChoiceLabel: 'text', useIndicator: () => ({ indicator: null, measure() {} }), useContentTransition: () => ({}),
    },
    '../components/insights/TimeReview': 'review', '../components/insights/RangeChip': 'chip',
    '../components/FocusHistoryModal': {}, './RouteMapScreen': {}, '../components/TripReceiptModal': {},
    '../components/Page': { __esModule: true, default: 'page', usePage: (visible, close) => ({ visible, close }) },
    '../components/TripDetailView': 'detail', '../components/travel/Routes': { RouteEditor: 'editor' },
  });
  const render = () => {
    cursor = 0;
    return Screen({}).props.children.flatMap(n => n?.type === 'fragment' ? n.props.children : [n]);
  };
  const content = () => render().find(n => n?.type === 'scroll').props.children.at(-1).props.children;
  assert.equal(content().type, 'spinner');
  effects.splice(0).forEach(fn => fn());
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

  const toolbar = () => render().find(n => n?.type === 'scroll').props.children[0].props.children;
  assert.equal(content().props.reviewEntry, undefined);
  for (const [index, range] of [[0, 'today'], [2, 'month'], [3, 'all'], [1, 'week']]) {
    const strip = toolbar();
    const chips = row => row.props.children.flat().filter(n => n?.type === 'chip');
    assert.equal(strip.props.horizontal, true);
    assert.deepEqual(chips(strip).map(n => n.props.label), ['Today', 'Week', 'Month', 'All']);
    assert.deepEqual(chips(strip).map(n => n.props.accessibilityLabel), ['Today', 'This Week', 'This Month', 'All Time']);
    chips(strip)[index].props.onPress();
    const ranges = toolbar();
    assert.equal(chips(ranges)[index].props.selected, true);
    const offsets = [];
    ranges.props.ref.current = { scrollTo: ({ x }) => offsets.push(x) };
    ranges.props.onLayout({ nativeEvent: { layout: { width: 180 } } });
    chips(ranges)[index].props.onLayout({ nativeEvent: { layout: { x: index * 72, width: 64 } } });
    assert.equal(offsets.at(-1), Math.max(0, index * 72 + 64 - 180));
    assert.equal(render().some(n => n?.type === 'review'), false);
    assert.equal(content().props.range, range);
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
  field().onChangeText('  ');
  await save().onPress();
  assert.equal(field().error, translate('en', 'home.renameEmpty'));
  assert.equal(writes.length, 0);
  field().onChangeText('Study');
  assert.ok(!field().error);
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

  const open = id => render().find(n => n?.props?.onRenameStop).props.onRenameStop({ id });
  open('A');
  await save().onPress();
  assert.equal(field().error, translate('en', 'home.renameEmpty'));
  assert.equal(placeWrites.length, 0);
  field().onChangeText('Station');
  assert.ok(!field().error);
  const confirm = save().onPress;
  const first = confirm();
  await confirm();
  assert.equal(placeWrites.length, 1);
  assert.equal(dialog().busy, true);
  assert.equal(field().editable, false);
  assert.equal(save().loading, true);
  assert.ok(dialog().children[2].props.children.every(n => n.props.disabled));
  dialog().onClose();
  open('B');
  assert.equal(field().value, 'Station');
  gate.reject(Error('disk'));
  await first;
  assert.equal(dialog().busy, false);
  assert.equal(field().value, 'Station');
  await save().onPress();
  assert.deepEqual(placeWrites[1], ['A', { locationName: 'Station' }]);
  assert.equal(dialog(), undefined);
  open('B');
  assert.equal(field().value, '');

  // 十万条记录的同一快照，回前台刷新不重新分组或计算路径。
  const largeSnapshot = Array.from({ length: 100000 }, (_, i) => ({ id: String(i), timestamp: i + 1, tripId: 'perf' }));
  result = { revision: 'large', records: largeSnapshot, focusSessions: [] };
  onFocus();
  await new Promise(resolve => setImmediate(resolve));
  toolbar().props.children.flat().filter(n => n?.type === 'chip')[3].props.onPress();
  render()[0].props.children[3].props.children[0].props.children[2].props.onPress();
  assert.equal(content().props.range, 'all');
  assert.equal(typeof content().props.onStartRenameRecord, 'function');
  const trips = content().props.allTrips;
  assert.equal(pathRuns, 1);
  assert.equal(trips[0].records.length, largeSnapshot.length);
  saved.range.resolve('month');
  saved.tab.resolve('focus');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(reads, ['timeflow_insights_tab', 'timeflow_insights_range']);
  assert.equal(content().props.range, 'all');
  assert.equal(content().props.allTrips, trips);
  onFocus();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(content().props.allTrips, trips);
  assert.equal(pathRuns, 1);

  // 只点过分段时，时间范围仍应恢复，反之亦然。
  for (const switchTab of [true, false]) {
    slots.length = 0;
    effects.length = 0;
    saved.tab = Promise.withResolvers();
    saved.range = Promise.withResolvers();
    render();
    effects.splice(0).forEach(fn => fn());
    onFocus();
    if (switchTab) {
      render()[0].props.children[3].props.children[0].props.children[2].props.onPress();
    } else {
      toolbar().props.children.flat().find(n => n?.type === 'chip').props.onPress();
    }
    saved.range.resolve('month');
    saved.tab.resolve(switchTab ? 'focus' : 'travel');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(content().props.range, switchTab ? 'month' : 'today');
    assert.ok(content().props.allTrips);
  }

  slots.length = 0;
  effects.length = 0;
  reads.length = 0;
  let returned = 0;
  const direct = () => {
    cursor = 0;
    const tree = TimeReviewScreen({ reviewDate: 5, onBack: () => { returned++; } });
    assert.equal(tree.type, 'fragment');
    return tree.props.children;
  };
  const directReview = () => direct().find(n => n?.type === 'review');
  assert.equal(direct().some(n => n?.type === 'scroll' || n?.type === 'page'), false);
  assert.equal(directReview().props.initialPeriod, 'day');
  assert.equal(directReview().props.initialDate, 5);
  effects.splice(0).forEach(fn => fn());
  assert.equal(reads.length, 0);
  const row = { id: 'r', tripId: 'review-t', timestamp: 5, locationName: 'A' };
  const trip = { tripId: row.tripId, records: [row] };
  result = { revision: 'first', records: [row], focusSessions: [{ id: 1 }] };
  onFocus();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(directReview().props.status, 'ready');
  assert.equal(directReview().props.focusSessions[0].id, 1);
  directReview().props.onTrip(trip, 0, 10);
  const detail = () => direct().find(n => n?.type === 'page' && n.props.page.visible)?.props.children.props.children;
  result = { revision: 'new', focusSessions: [], records: [{ ...row, locationName: 'B' }, { ...row, id: 'later', timestamp: 11 }] };
  await directReview().props.refresh();
  assert.equal(detail()?.type, 'detail');
  assert.deepEqual(detail().props.trip.records.map(r => r.locationName), ['B']);
  const draft = { name: 'Draft' };
  detail().props.onEditRoute(draft);
  const editor = () => direct().find(n => n?.type === 'editor');
  result = undefined;
  await directReview().props.refresh();
  assert.equal(editor().props.initial, draft);
  result = { revision: 'deleted', records: [], focusSessions: [] };
  await directReview().props.refresh();
  assert.equal(editor().props.initial, draft);
  assert.notEqual(detail()?.type, 'detail');
  editor().props.onClose();
  direct().find(n => n?.type === 'page' && n.props.page.visible).props.onRequestClose();
  assert.equal(direct().some(n => n?.type === 'page'), false);
  assert.equal(returned, 0);
  result = { revision: 'direct', records: [row], focusSessions: [] };
  await directReview().props.refresh();
  directReview().props.onTrip(trip, 0, 10);
  const directDetail = () => direct().find(n => n?.type === 'page');
  assert.equal(directDetail().props.page.visible, true);
  directDetail().props.onRequestClose();
  assert.equal(directDetail(), undefined);
  assert.equal(directReview().props.initialPeriod, 'day');
  assert.equal(returned, 0);
  directReview().props.onClose();
  assert.equal(returned, 1);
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
      t('pomodoro.saveAndRestBtn', { min: 5 }), t('pomodoro.saveOnlyLink'),
      t('pomodoro.saveAndAnotherBtn', { min: 25 }), t('pomodoro.saveAnother5MinLink'),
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

function focusNodes(node) {
  if (Array.isArray(node)) return node.flatMap(focusNodes);
  return node?.props ? [node, ...focusNodes(node.props.children)] : [];
}

test('结束弹层区分暂停和运行，满一分钟才可进入待保存页', () => {
  const t = (k, args) => translate('zh', k, args);
  const { default: Modal } = loadWithAdapters('src/components/AbandonActionModal.js', {
    ...harness(), './Controls': { Btn: 'btn', Dialog: 'dialog' },
    '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t }) },
  });
  const onContinue = () => {}, onEarlyFinish = () => {};
  for (const isPaused of [true, false]) {
    for (const focusedSec of [59, 60, 720]) {
      const nodes = focusNodes(Modal({ isPaused, focusedSec, onContinue, onEarlyFinish }));
      const buttons = nodes.filter(n => n.type === 'btn').map(n => n.props);
      assert.equal(buttons[0].label, isPaused ? '返回暂停页' : '继续计时');
      assert.equal(buttons[0].onPress, onContinue);
      assert.equal(nodes[0].props.onClose, onContinue);
      assert.equal(buttons.at(-1).variant, 'danger');
      assert.equal(buttons.length, focusedSec >= 60 ? 3 : 2);
      assert.ok(nodes.some(n => String(n.props.children).includes(focusedSec >= 60 ? '尚未保存' : '满 1 分钟')));
      if (focusedSec >= 60) {
        assert.equal(buttons[1].onPress, onEarlyFinish);
        assert.equal(buttons[1].label, '保留 ' + Math.floor(focusedSec / 60) + ' 分钟，下一步');
      }
    }
  }
});

test('提前结束按实际比例展示，旧记录不猜目标，分类可展开，重试锁定四个动作', () => {
  const { default: Harvest } = loadWithAdapters('src/components/pomodoro/FocusHarvestView.js', {
    ...harness(), '../Controls': { Btn: 'button' },
    '../../utils/focusCategories': require('../src/utils/focusCategories.js'), './FocusDial': 'dial',
  });
  let category = 'work';
  const props = { t: (k, args) => translate('zh', k, args), colors: {}, durationMin: 25,
    isPartialHarvest: true, harvestDurationSec: 720, selectedCategoryMeta: { name: '工作' },
    onChangeCategory: key => { category = key; }, onSaveOnly: () => {}, onSaveAndRest: () => {}, shortRestMin: 5 };
  const render = extra => focusNodes(Harvest({ ...props, category, ...extra }));
  const nodes = render({ plannedSec: 1800 });
  assert.equal(nodes.find(n => n.type === 'dial').props.ratio, 0.4);
  assert.ok(!nodes.find(n => n.type === 'dial').props.completed);
  const full = render({ isPartialHarvest: false, reduceMotion: true }).find(n => n.type === 'dial');
  assert.equal(full.props.completed, true);
  assert.equal(full.props.reduceMotion, true);
  assert.equal(full.props.ratio, 1);
  assert.ok(!render().some(n => n.type === 'dial'));
  assert.ok(nodes.some(n => String(n.props.children).includes('只累计时长')));
  const buttons = nodes.filter(n => n.type === 'button');
  assert.equal(buttons.length, 4);
  assert.equal(buttons[0].props.label, '保存并结束');
  assert.equal(buttons[0].props.onPress, props.onSaveOnly);
  assert.equal(buttons[1].props.onPress, props.onSaveAndRest);
  assert.equal(buttons[1].props.variant, 'ghost');
  nodes.find(n => n.type === 'press').props.onPress();
  const choices = render().filter(n => n.props.accessibilityRole === 'radio');
  assert.equal(choices.length, 6);
  choices[1].props.onPress();
  assert.equal(category, 'study');
  assert.ok(!render().some(n => n.props.accessibilityRole === 'radio'));
  for (const [index, savingAction] of ['only', 'rest', 'again', 'five'].entries()) {
    const busy = render({ isSavingRecord: true, savingAction });
    assert.ok(busy.filter(n => ['press','button'].includes(n.type)).every(n => n.props.disabled || n.props.loading));
    assert.deepEqual(busy.filter(n => n.props.loading), [busy.filter(n => n.type === 'button')[index]]);
  }
  assert.ok(render({ saveFailed: true }).some(n => n.props.children === '保存失败，请重试'));
});
