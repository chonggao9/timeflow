const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translate } = require('../src/i18n/translations.js');
const keys = require('../src/storage/preferenceKeys.js');
const format = require('../src/backup/format.js');
const jsx = (type, props) => ({ type, props });
const t = (key, params) => translate('zh', key, params);
const lang = { useI18n: () => ({ t, lang: 'zh', reloadLanguage: async () => {} }) };
const theme = { useTheme: () => ({ colors: {}, reloadTheme: async () => {} }) };
const controls = { Btn: 'btn', Dialog: 'dialog', Field: 'field' };

function nodes(n) {
  if (Array.isArray(n)) return n.flatMap(nodes);
  return n?.props ? [n, ...nodes(n.props.children)] : [];
}

function mount(file, adapters, props = {}, name = 'default') {
  let cursor;
  const slots = [], effects = [];
  const Component = loadWithAdapters('src/' + file + '.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      createContext: () => ({ Provider: 'provider' }), useCallback: fn => fn, useMemo: fn => fn(),
      useRef: current => slots[cursor++] ??= { current }, useEffect: fn => effects.push(fn),
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
      },
    },
    'react-native': { StyleSheet: { create: s => s }, Platform: { OS: 'android' }, Modal: 'modal',
      Text: 'text', useWindowDimensions: () => ({ width: 320 }), useColorScheme: () => 'light' },
    '@expo/vector-icons': {}, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
    '../components/Page': { __esModule: true, default: 'page', usePage: (visible, close) => ({ visible, close }) },
    '../components/Surface': {}, '../components/Controls': controls, '../i18n/LanguageContext': lang,
    '../theme/ThemeContext': theme, '../theme': require('../src/theme.js'), '../storage/preferenceKeys': keys,
    ...adapters,
  })[name];
  function render() {
    cursor = effects.length = 0;
    return nodes(Component({ visible: true, ...props }));
  }
  const get = type => render().find(n => n.type === type)?.props;
  const button = key => render().find(n => n.props.label === t(key))?.props;
  return { render, get, button, effects };
}

test('恢复连点只执行一次，恢复和撤销遇忙均可原地重试，完成页列出三类总数', async () => {
  let restores = 0, undos = 0, closed = 0;
  const counts = { records: 0, trips: 0, focus: 1 };
  const pkg = format.buildPackage({}, { [keys.LANG_KEY]: 'en' }, { createdAt: '2025-01-01T00:00:00Z' });
  const props = { source: { pkg, fromFile: true }, onClose: () => closed++,
    onReleaseSource() { props.source = { pkg: null }; } };
  const { render, effects, get, button } = mount('components/backup/RestoreSheet', {
    '../Surface': {}, '../../theme/ThemeContext': theme, '../../i18n/LanguageContext': lang,
    '../../storage/preferenceKeys': keys, '../../backup/format': format, '../Controls': controls,
    './Buttons': { CountTiles: 'tiles', SheetTitle: 'title', SafeNote: 'note' },
    '../../backup/restore': {
      previewRestore: async () => ({ tables: {}, prefs: {} }),
      async restoreFromPackage(value, mode) {
        assert.equal(value, pkg);
        assert.equal(mode, 'merge');
        return ++restores === 1 ? { code: 'BUSY' } : { ok: true, safeName: 'safe', safeFingerprint: 'fp', newCounts: counts };
      },
      async undoRestore(name, fp) {
        assert.deepEqual([name, fp], ['safe', 'fp']);
        return ++undos === 1 ? { code: 'BUSY' } : { ok: true };
      },
    },
  }, props);
  render();
  effects[0]();
  await Promise.resolve();
  assert.match(get('title').sub, /2025/);
  const changed = t('backup_changedPrefs', { names: t('profile.language') });
  assert.ok(render().some(n => n.props.children === changed));
  const merge = render().find(n => n.props.value === 'merge');
  merge.type(merge.props).props.onPress();
  assert.ok(!render().some(n => n.props.children === changed));
  const start = button('restore.confirmMerge').onPress;
  const first = start();
  assert.equal(get('dialog').busy, true);
  get('dialog').onClose();
  assert.equal(closed, 0);
  await Promise.all([first, start()]);
  assert.equal(restores, 1);
  assert.equal(props.source.pkg, pkg);
  assert.ok(render().some(n => n.props.children === t('restore.busy')));
  await button('restore.confirmMerge').onPress();
  assert.ok(render().some(n => n.props.children === t('restore.currentTotals')));
  assert.deepEqual(get('tiles').counts, counts);
  const undo = button('restore.undo').onPress;
  const pending = undo();
  assert.equal(button('common.done').disabled, true);
  button('common.done').onPress();
  await Promise.all([pending, undo()]);
  assert.equal(undos, 1);
  assert.equal(closed, 0);
  assert.ok(render().some(n => n.props.children === t('restore.busy')));
  await button('restore.undo').onPress();
  assert.equal(closed, 1);
});

test('清空确认只提交一次，安全副本状态和撤销清理失败均说明已完成的动作', async () => {
  const messages = [];
  let writes = 0;
  const { button, get } = mount('screens/DataBackupScreen', {
    'expo-sharing': {}, 'expo-document-picker': {}, 'expo-file-system': {},
    '../backup/files': {}, '../backup/hash': {}, '../backup/format': format, '../backup/plan': require('../src/backup/plan.js'),
    '../services/habitReminders': { async syncHabitReminders() { return true; } },
    '../backup/backup': {}, '../backup/csv': {}, '../backup/state': {}, '../services/tripNotifications': { scheduleTripReminder() {} },
    './home/HomeData': { useRestoreRefresh: () => async () => {} },
    '../backup/restore': { async clearWithBackup(revision) {
      assert.equal(revision, 'r1');
      if (++writes === 1) return { code: 'BUSY' };
      if (writes === 2) return { code: 'RESTORE_FAIL' };
      return { ok: true, warning: 'STATE_FAIL' };
    } },
    '../components/backup/HeroCard': {}, '../components/backup/VersionList': {}, '../components/backup/VersionDetailSheet': {},
    '../components/backup/RestoreSheet': 'restore', '../components/backup/ImportSheet': 'import',
    '../components/backup/ClearConfirmModal': 'clear', '../components/backup/util': {}, './CloudCopyScreen': {},
    '../components/Feedback': { useToast: () => ({ show: message => messages.push(message) }) },
  }, { overview: { state: {}, versions: [], revision: 'r1', counts: { records: 0, trips: 0, focus: 1 }, refresh: async () => {} },
    onReload: async () => {} });
  button('backup_more').onPress();
  button('dataBackup.clearAll').onPress();
  const confirm = get('clear').onConfirm;
  const first = confirm();
  assert.equal(get('clear').busy, true);
  await Promise.all([first, confirm()]);
  assert.equal(writes, 1);
  assert.deepEqual(messages, [t('restore.busy')]);
  button('dataBackup.clearAll').onPress();
  await get('clear').onConfirm();
  assert.match(messages.at(-1), /清空失败/);
  button('dataBackup.clearAll').onPress();
  await get('clear').onConfirm();
  assert.match(messages.at(-1), /已清空.*状态/);
  get('import').onProceed({ pkg: format.buildPackage({}) });
  get('restore').onUndoToast('DELETE_FAIL');
  assert.match(messages.at(-1), /已撤销.*安全副本/);
});

test('云端保存和关闭期间锁定输入、测试及返回，失败保留草稿可重试', async () => {
  for (const action of ['cloud.saveOn', 'cloud.disable']) {
    let calls = 0, closed = 0;
    const events = [], gate = Promise.withResolvers();
    const write = () => ++calls === 1 ? gate.promise : Promise.resolve();
    const { render, get, button } = mount('screens/CloudCopyScreen', {
      '../backup/state': { useBackupState: () => ({ cloudEnabled: true }), updateBackupState: write },
      '../backup/cloud': { testConnection: async () => ({ ok: true }), saveCloudConfig: write },
    }, { onChanged: event => events.push(event), onClose: () => closed++ });
    const fields = () => render().filter(n => n.type === 'field');
    fields().forEach(n => n.props.onChangeText('sample'));
    await button('cloud.test').onPress();
    const submit = button(action).onPress;
    const a = submit(), b = submit();
    assert.equal(calls, 1);
    assert.ok(fields().every(n => n.props.editable === false));
    assert.ok(button('cloud.test').disabled);
    get('page').onRequestClose();
    assert.equal(closed, 0);
    gate.reject(Error('offline'));
    await Promise.all([a, b]);
    assert.ok(fields().every(n => n.props.value === 'sample'));
    assert.equal(closed, 0);
    assert.ok(!button(action).disabled);
    await button(action).onPress();
    assert.equal(closed, 1);
    assert.deepEqual(events, [action === 'cloud.saveOn' ? 'enabled' : 'disabled']);
  }
});

test('语言和外观手动选择与恢复跟随系统均在写入成功后才生效', async () => {
  let fail = true;
  const write = async () => { if (fail) throw Error('disk'); };
  const storage = { setItem: write, removeItem: write };
  for (const [file, provider, setter, key, initial, choice] of [
    ['i18n/LanguageContext', 'LanguageProvider', 'setLang', 'lang', 'zh', 'en'],
    ['theme/ThemeContext', 'ThemeProvider', 'setTheme', 'mode', 'system', 'dark'],
  ]) {
    const { get } = mount(file, {
      '@react-native-async-storage/async-storage': storage, './translations': { translate },
      './languages': { systemLang: () => 'zh', languages: ['zh', 'en'] },
      'react-native-reanimated': { useReducedMotion: () => false },
    }, {}, provider);
    const value = () => get('provider').value;
    for (const [next, before, after] of [[choice, initial, choice], ['system', choice, initial]]) {
      fail = true;
      await assert.rejects(value()[setter](next), /disk/);
      assert.equal(value()[key], before);
      fail = false;
      await value()[setter](next);
      assert.equal(value()[key], after);
    }
  }
});

test('手动备份同帧连点只提交一次，忙碌状态持续到完成，之后允许重试', async () => {
  const gate = Promise.withResolvers(), slots = [];
  let cursor, calls = 0;
  const { useBackupOverview } = loadWithAdapters('src/backup/useBackupOverview.js', {
    react: {
      useCallback: fn => fn, useEffect() {}, useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
      },
    },
    'react-native': {}, '@react-navigation/native': { useFocusEffect() {} },
    './state': { useBackupState: () => ({}) },
    './backup': { readBackupOverview: async () => ({}),
      runBackup: async () => ++calls === 1 ? gate.promise : { status: 'busy' } },
  });
  const render = () => { cursor = 0; return useBackupOverview(false, '', 'zh', 'system'); };
  const { start } = render();
  const pending = start();
  await start();
  assert.equal(calls, 1);
  assert.equal(render().state.running, true);
  assert.equal(render().state.feedback, null);
  gate.resolve({ status: 'done' });
  await pending;
  assert.equal(render().state.running, false);
  assert.equal(render().state.feedback, 'dataBackup.toastDone');
  await render().start();
  assert.equal(render().state.feedback, 'restore.busy');
});
