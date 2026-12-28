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

test('个人页资料刷新和设置反馈、统计与回顾入口防连点及离页清理', async () => {
  let cursor, focus, days = 2, writes = 0, checks = 0;
  let isSystem = true, overviewArgs;
  let dimensions = { width: 320, fontScale: 1.5 };
  const slots = [];
  const jsx = (type, props) => ({ type, props });
  const destinations = [];
  const navigation = { navigate: (...args) => destinations.push(args) };
  const { default: Screen } = loadWithAdapters('src/screens/ProfileScreen.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useCallback: fn => fn, useMemo: fn => fn(), useRef: current => slots[cursor++] ??= { current },
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
      },
    },
    'react-native': { StyleSheet: { create: styles => styles }, useWindowDimensions: () => dimensions },
    '@react-navigation/native': { useFocusEffect: fn => { focus = fn; } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@expo/vector-icons': {}, 'expo-constants': constants,
    '../theme': require('../src/theme.js'), '../theme/ThemeContext': { useTheme: () => ({ colors: require('../src/theme.js').createThemeColors(false), layout: {} }) },
    '../components/Page': { __esModule: true, default: 'page', usePage: (visible, close) => ({ visible, close }) },
    '../components/ProfileVisuals': { Streak: 'streak', AppearancePreview: 'preview' },
    '../components/Surface': { Touch: 'touch' }, '../components/Controls': { Field: 'field', Btn: 'btn', Dialog: 'dialog' },
    '../i18n/languages': { languages: [] },
    '../i18n/LanguageContext': { useI18n: () => ({ lang: 'en', isSystem, t: (key, p) => p?.n ?? key }) },
    '../backup/useBackupOverview': { useBackupOverview: (...args) => { overviewArgs = args; return {}; } },
    '../components/backup/BackupStatusCard': 'backup-status', './HabitsScreen':'habits', './PrivacyAgreement': {}, './DataBackupScreen': {}, './InsightsScreen': { __esModule: true, default: 'insights', TimeReviewScreen: 'review' },
    '../utils/location': {}, '../storage/store': { getCheckInStreak: async () => { if (days < 0) throw Error('read'); return days; } },
    '../storage/profile': {
      getProfile: async () => ({ nickname: 'Old' }),
      saveProfile: async p => { if (++writes === 1) throw Error('full'); return p; },
    },
    '../utils/updater': { checkForUpdate: async () => { checks++; throw Error('UPDATE_NETWORK'); } },
  });
  function renderEntries() {
    cursor = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props || node.props.visible === false || node.props.page?.visible === false) return;
      if (typeof node.type === 'function' && node.type.name === 'StatisticsPage') return visit(node.type(node.props));
      nodes.push(node);
      visit(node.props.children);
    }
    visit(Screen({ navigation }));
    return nodes;
  }
  const render = () => renderEntries().map(node => node.props);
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

  const press = label => render().find(p => p.label === label || p.accessibilityLabel === label).onPress;
  const orderedEntries = renderEntries()
    .map(node => node.type === 'backup-status' ? node.type : node.props.label || node.props.accessibilityLabel)
    .filter(label => ['backup-status', 'tab.insights', 'review_title', 'today_habits'].includes(label));
  assert.deepEqual(orderedEntries, ['backup-status', 'tab.insights', 'review_title', 'today_habits']);
  for (const [width, fontScale, direction] of [[390, 1, 'row'], [320, 1, 'column'], [390, 1.5, 'column']]) {
    dimensions = { width, fontScale };
    const group = render().find(p => Array.isArray(p.children) && p.children[0]?.props?.accessibilityLabel === 'tab.insights');
    assert.ok(group);
    assert.equal(Object.assign({}, ...[group.style].flat()).flexDirection, direction);
    assert.deepEqual(group.children.map(n => n.props.accessibilityLabel), ['tab.insights', 'review_title']);
    for (const entry of group.children) {
      assert.equal(entry.type, 'touch');
      assert.equal(entry.props.accessibilityRole, 'button');
      assert.ok(entry.props.cardFeedback);
      assert.ok(Object.assign({}, ...[entry.props.style].flat()).minHeight >= 48);
    }
  }
  const statistics = press('tab.insights');
  const review = press('review_title');
  const visible = type => renderEntries().filter(node => node.type === type);

  press('today_habits')();
  statistics();
  assert.equal(visible('habits').length, 1);
  assert.equal(visible('insights').length, 0);
  visible('habits')[0].props.onClose();
  assert.equal(visible('habits').length, 0);
  review();
  statistics();
  review();
  assert.equal(visible('page').length, 0, '时间回顾直达由自身呈现，不挂载统计弹层');
  assert.equal(visible('insights').length, 0);
  assert.equal(visible('review').length, 1);
  visible('review')[0].props.onBack();
  assert.equal(visible('review').length, 0);
  assert.equal(visible('insights').length, 0);

  statistics();
  review();
  assert.equal(visible('page').length, 1);
  assert.equal(visible('insights').length, 1);
  assert.equal(visible('review').length, 0);
  visible('page')[0].props.onRequestClose();
  assert.equal(visible('insights').length, 0);

  const blur = focus();
  review();
  blur();
  assert.equal(visible('review').length, 0);
  assert.equal(visible('insights').length, 0);
  focus();
  statistics();
  visible('insights')[0].props.navigation.navigate('Travel');
  assert.equal(visible('insights').length, 0);
  assert.deepEqual(destinations, [['Travel']]);
  assert.equal(typeof press('profile.language'), 'function');
  for (const [first, second] of [
    ['today_habits','profile.language'], ['profile.language','today_habits'],
    ['profile.language','theme.appearanceSection'], ['theme.appearanceSection','profile.language'],
    ['profile.privacy','profile.nickname'], ['profile.locationDebug','review_title'],
  ]) {
    const actions = [press(first), press(second)];
    actions[0]();
    actions[1]();
    const layers = renderEntries().filter(n => ['page','dialog','habits','review'].includes(n.type));
    assert.equal(layers.length, 1, first + ' / ' + second);
    const layer = layers[0];
    if (first === 'today_habits') assert.equal(layer.type, 'habits');
    if (first === 'profile.privacy') assert.equal(layer.type, 'page');
    if (first === 'profile.language') assert.ok(render().some(p => p.children === 'profile.languageTitle'));
    if (first === 'theme.appearanceSection') assert.ok(render().some(p => p.children === first));
    const close = layer.props.onClose ?? layer.props.onRequestClose;
    close();
    assert.equal(renderEntries().filter(n => ['page','dialog','habits','review'].includes(n.type)).length, 0);
    press('today_habits')();
    close();
    assert.equal(visible('habits').length, 1, '旧关闭回调不能清空新入口');
    visible('habits')[0].props.onClose();
  }
});
