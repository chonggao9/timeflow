const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const constants = { expoConfig: { version: '2.0.0' } };

test('手动检查区分离线、服务错误、无效结果、已最新和新版', async t => {
  const { checkForUpdate } = loadWithAdapters('src/utils/updater.js', {
    'react-native': {}, 'expo-constants': constants,
  });
  global.__DEV__ = true;
  t.after(() => { delete global.__DEV__; });
  let response;
  t.mock.method(global, 'fetch', async () => {
    if (!response) throw Error('offline');
    return response;
  });
  const check = () => checkForUpdate({ manual: true });
  assert.equal(await checkForUpdate(), null);
  await assert.rejects(check(), /UPDATE_NETWORK/);
  response = { ok: false };
  await assert.rejects(check(), /UPDATE_SERVICE/);
  let tag;
  response = { ok: true, json: async () => ({ tag_name: tag }) };
  await assert.rejects(check(), /UPDATE_SERVICE/);
  tag = 'v2.0.0';
  assert.equal(await check(), null);
  tag = 'v2.0.1';
  assert.equal((await check()).latestVersion, '2.0.1');
});

test('个人页切换语言来源更新备份依赖，重新聚焦刷新天数，昵称失败保留输入，检查更新与保存防连点', async () => {
  let cursor, focus, days = 2, writes = 0, checks = 0;
  let isSystem = true, overviewArgs;
  const slots = [];
  const jsx = (type, props) => ({ type, props });
  const { default: Screen } = loadWithAdapters('src/screens/ProfileScreen.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useCallback: fn => fn, useMemo: fn => fn(), useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], value => { slots[i] = value; }];
      },
    },
    'react-native': { StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ width: 320, fontScale: 1.5 }) },
    '@react-navigation/native': { useFocusEffect: fn => { focus = fn; } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@expo/vector-icons': {}, 'expo-constants': constants,
    '../theme': require('../src/theme.js'), '../theme/ThemeContext': { useTheme: () => ({ colors: require('../src/theme.js').createThemeColors(false), layout: {} }) },
    '../components/Page': { usePage: (visible, close) => ({ visible, close }) },
    '../components/ProfileVisuals': { Streak: 'streak', AppearancePreview: 'preview' },
    '../components/Surface': {}, '../components/Controls': { Field: 'field', Btn: 'btn' },
    '../i18n/languages': { languages: [] },
    '../i18n/LanguageContext': { useI18n: () => ({ lang: 'en', isSystem, t: (key, p) => p?.n ?? key }) },
    '../backup/useBackupOverview': { useBackupOverview: (...args) => { overviewArgs = args; return {}; } },
    '../components/backup/BackupStatusCard': {}, './PrivacyAgreement': {}, './DataBackupScreen': {},
    '../utils/location': {}, '../storage/store': { getCheckInStreak: async () => { if (days < 0) throw Error('read'); return days; } },
    '../storage/profile': {
      getProfile: async () => ({ nickname: 'Old' }),
      saveProfile: async p => { if (++writes === 1) throw Error('full'); return p; },
    },
    '../utils/updater': { checkForUpdate: async () => { checks++; throw Error('UPDATE_NETWORK'); } },
  });
  function render() {
    cursor = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props || node.props.visible === false) return;
      nodes.push(node.props);
      visit(node.props.children);
    }
    visit(Screen());
    return nodes;
  }
  render();
  const systemArgs = overviewArgs;
  assert.equal(systemArgs[2], 'system');
  isSystem = false;
  render();
  assert.equal(overviewArgs[2], 'en');
  isSystem = true;
  render();
  assert.deepEqual(overviewArgs, systemArgs);
  cursor = 0;
  const reload = Screen().props.children.find(node => node?.props?.onReload).props.onReload;
  days = -1;
  await assert.rejects(reload(), /read/);
  render();
  for (days of [2, 3]) {
    focus();
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(render().some(p => p.children === days));
    assert.ok(render().some(p => p.label === days && p.children === days));
  }
  const row = () => render().find(p => p.label === 'profile.checkUpdate');
  const check = row().onPress;
  const pending = check();
  assert.equal(row().busy, true);
  await Promise.all([pending, check()]);
  assert.equal(checks, 1);
  assert.equal(row().value, 'profile_networkError');
  render().find(p => p.accessibilityLabel === 'profile.nickname').onPress();
  const field = () => render().find(p => p.label === 'profile.nickname');
  field().onChangeText(' New ');
  const save = () => render().find(p => p.label === 'common.save');
  const submit = save().onPress;
  const first = submit();
  assert.ok(save().loading);
  await Promise.all([first, submit()]);
  assert.equal(writes, 1);
  assert.ok(render().some(p => p.children === 'Old'));
  assert.equal(field().value, ' New ');
  await save().onPress();
  assert.equal(field(), undefined);
  assert.ok(render().some(p => p.children === 'New'));
});
