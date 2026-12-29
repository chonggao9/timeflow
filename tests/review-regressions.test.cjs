const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const engine = require('../src/pomodoro/engine.js');
const { computeFocusMetrics } = require('../src/utils/analytics.js');
const { buildPackage, validatePackage } = require('../src/backup/format.js');

test('到期瞬间暂停仍能结算一次，已耗尽的暂停状态不能重跑整段', () => {
  const session = engine.start(engine.createState({ focusMin: 2 }), 1000);
  assert.equal(engine.pause(session, session.endAt - 1).remainingMs, 1);
  for (const delta of [0, 1, 249]) {
    const now = session.endAt + delta;
    const paused = engine.pause(session, now);
    const done = engine.settle(paused, now);
    assert.equal(done.state.pendingHarvests.length, 1);
    assert.equal(engine.settle(done.state, now).harvested, null);
    const expired = engine.start({ ...session, running: false, remainingMs: 0, endAt: null }, now);
    assert.ok(engine.isEnded(expired, now));
  }
});

test('全部范围日均按首尾本地自然日，包含跨年及夏令时', () => {
  for (const date of [new Date(2026, 0, 1), new Date(2026, 2, 9), new Date(2026, 10, 2)]) {
    const now = date.setHours(0, 5);
    const m = computeFocusMetrics([now - 600000, now].map(timestamp => ({ timestamp, duration: 600 })), 'all', now);
    assert.equal(m.daysCount, 2);
    assert.equal(m.dailyAvgSec, 600);
  }
});

test('导入前校验个人资料 JSON，允许历史空资料', () => {
  for (const raw of ['{bad', '[]', '{"nickname":null}', '{"nickname":{}}', 'null']) {
    assert.equal(validatePackage(buildPackage({}, { timeflow_profile: raw })).ok, false);
  }
  for (const raw of [null, '{}', '{"nickname":"A"}']) {
    assert.equal(validatePackage(buildPackage({}, { timeflow_profile: raw })).ok, true);
  }
});

test('更新检查按构建号排序，非 APK 附件回退详情', async t => {
  global.__DEV__ = false;
  t.after(() => { delete global.__DEV__; });
  const updater = loadWithAdapters('src/utils/updater.js', {
    'react-native': {}, 'expo-constants': { expoConfig: { version: '2.0.0-eas9' } },
  });
  let tag = 'v2.0.0-eas8';
  t.mock.method(global, 'fetch', async () => ({ ok: true, json: async () => ({
    tag_name: tag, html_url: 'details', assets: [{ name: 'notes.txt', browser_download_url: 'txt' }],
  }) }));
  assert.equal(await updater.checkForUpdate(), null);
  tag = 'v2.0.0-eas10';
  assert.equal((await updater.checkForUpdate()).downloadUrl, 'details');
});

test('并发调度及取消行程提醒不遗留旧通知', async () => {
  const pending = new Set();
  let saved, id = 0;
  const api = loadWithAdapters('src/services/tripNotifications.js', {
    'react-native': { Platform: { OS: 'android' } },
    '../storage/store': { getCurrentTripId: async () => 'trip', getTodayRecords: async () => [{ tripId: 'trip', timestamp: Date.now() }] },
    'expo-notifications': {
      getPermissionsAsync: async () => ({ granted: true }),
      setNotificationChannelAsync: async () => {}, AndroidImportance: { DEFAULT: 3 },
      AndroidNotificationPriority: { DEFAULT: 3 }, SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
      scheduleNotificationAsync: async () => { const key = String(++id); pending.add(key); return key; },
      cancelScheduledNotificationAsync: async key => pending.delete(key),
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => saved, setItem: async (_, v) => { saved = v; }, removeItem: async () => { saved = null; },
    },
  });
  await Promise.all([api.scheduleTripReminder('A', 'B'), api.scheduleTripReminder('C', 'D')]);
  assert.equal(pending.size, 1);
  await api.cancelTripReminder();
  assert.equal(pending.size, 0);
});

const react = {
  useRef: current => ({ current }), useCallback: fn => fn, useEffect() {},
  createContext: () => ({}), useState: initial => [initial, () => {}],
};

test('快速暂停再继续时晚到的持久化和暂停提醒都不能生效', async () => {
  const cancelled = [];
  let resolveReminder, resolvePause;
  const { useFocusSession } = loadWithAdapters('src/components/pomodoro/useFocusSession.js', {
    react,
    '../../pomodoro/stateStore': { saveState: async state => state },
    '../../pomodoro/settle': { reconcileEndNotification: state => state.running
      ? { ...state, notifId: 'running' } : new Promise(resolve => { resolvePause = resolve; }) },
    '../../pomodoro/notifications': {
      clearScheduledPauses: async () => {},
      schedulePauseReminder: () => new Promise(resolve => { resolveReminder = resolve; }),
      cancelPauseReminder: id => cancelled.push(id),
    },
  });
  const ref = { current: null };
  const session = useFocusSession(ref, () => ({}));
  const pause = session.persistEngine({ running: false });
  assert.equal(ref.current.running, false);
  const reminder = session.remindIfPaused();
  await new Promise(resolve => setImmediate(resolve));
  session.clearPauseReminder();
  await session.persistEngine({ running: true });
  resolvePause({ running: false });
  resolveReminder('late');
  await Promise.all([pause, reminder]);
  assert.deepEqual(cancelled, ['late']);
  assert.equal(ref.current.notifId, 'running');
});

test('结束行程后刷新失败，撤销等待弹窗取消或重读成功', async () => {
  for (const retry of [false, true]) {
    let reads = 0, buttons, finished = false;
    const { HomeDataProvider } = loadWithAdapters('src/screens/home/HomeData.js', {
      react, 'react/jsx-runtime': { jsx: (_, props) => props },
      'react-native': { Alert: { alert: (_, body, actions) => { buttons = actions; } } },
      '@react-navigation/native': { useFocusEffect() {} },
      '../../i18n/LanguageContext': { useI18n: () => ({ t: key => key }) },
      '../../storage/store': { getCurrentTripId() {}, readHomeSnapshot() {
        if (++reads === 1) throw new Error('offline');
        return { today: [1] };
      } },
    });
    const pending = HomeDataProvider({}).value.loadToday(true, { waitForAlert: true });
    pending.then(() => { finished = true; });
    await new Promise(setImmediate);
    assert.equal(finished, false);
    buttons[retry ? 1 : 0].onPress();
    assert.deepEqual(await pending, retry ? { today: [1] } : { today: [], failed: true });
    assert.equal(reads, retry ? 2 : 1);
  }
});

test('专注已写入但刷新失败时仍确认收获，重试只读不重写', async () => {
  const alerts = [];
  let reads = 0, writes = 0, changes = 0;
  const shared = {
    react, 'react/jsx-runtime': { jsx: (_, props) => props },
    'react-native': { Alert: { alert: (...args) => alerts.push(args) }, Vibration: { vibrate() {} } },
    '@react-navigation/native': { useFocusEffect() {} },
  };
  const lang = { useI18n: () => ({ t: key => key, formatDate: () => '' }) };
  const { HomeDataProvider } = loadWithAdapters('src/screens/home/HomeData.js', {
    ...shared, '../../i18n/LanguageContext': lang,
    '../../storage/store': { getCurrentTripId() {}, readHomeSnapshot() {
      if (++reads === 1) throw new Error('offline');
      return { today: [] };
    } },
  });
  const home = HomeDataProvider({}).value;
  const screen = loadWithAdapters('src/screens/FocusScreen.js', {
    ...shared, '../i18n/LanguageContext': lang, './home/HomeData': { useHomeData: () => home },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0 }) },
    '../theme/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../storage/store': { saveFocusSession: async () => writes++ },
    '../backup/schedule': { notifyDataChanged: () => changes++ },
    '../components/Surface': {}, '@expo/vector-icons': {}, '../components/PomodoroTimer': {}, './home/FirstUseTip': {},
  }).default({ navigation: {}, route: {} });
  assert.equal(await screen.children.onSaveFocus({ sessionId: 'one' }), true);
  assert.equal(alerts[0][0], 'backup_refreshFailed');
  await alerts[0][2][1].onPress();
  assert.deepEqual([reads, writes, changes, alerts.length], [2, 1, 1, 1]);
});

test('损坏的本地资料仅在主动保存后修复', async () => {
  let raw = '{bad';
  const profile = loadWithAdapters('src/storage/profile.js', {
    '../utils/profileData.js': require('../src/utils/profileData.js'),
    './preferenceKeys': { PROFILE_KEY: 'profile' },
    '@react-native-async-storage/async-storage': { getItem: () => raw, setItem: (_, value) => { raw = value; } },
  });
  assert.deepEqual(await profile.getProfile(), { nickname: '' });
  assert.equal(raw, '{bad');
  await profile.saveProfile({ nickname: '小明' });
  assert.equal(JSON.parse(raw).nickname, '小明');
});

test('发版同步版本，仅接受当次返回的唯一匹配产物，上传不完整时保持草稿', async () => {
  const { prepareVersions, artifactUrl, verifySigner, publish } = require('../scripts/release.js');
  const signer = 'a'.repeat(64);
  const cert = 'Signer #1 certificate SHA-256 digest: ' + signer;
  verifySigner(cert, signer);
  assert.throws(() => verifySigner(cert, 'b'.repeat(64)));
  assert.throws(() => verifySigner(cert + '\n' + cert, signer));
  const data = [{ expo: { version: '1.0.0', android: { versionCode: 1 } } }, {}, { packages: { '': {} } }];
  assert.throws(() => prepareVersions(data, 'old'));
  const expo = prepareVersions(data, 'TimeFlow v1.0.1 Release Notes (Google Play - versionCode: 2)', '1.0.1');
  assert.equal(expo.android.versionCode, 2);
  for (const obj of [expo, data[1], data[2], data[2].packages['']]) assert.equal(obj.version, '1.0.1');
  const build = { id: 'one', platform: 'ANDROID', status: 'FINISHED', appVersion: expo.version,
    artifacts: { buildUrl: 'https://example.org/test.apk' } };
  assert.equal(artifactUrl([build], expo.version).href, build.artifacts.buildUrl);
  assert.throws(() => artifactUrl([build, build], expo.version));
  assert.throws(() => artifactUrl([build], '2.0.0'));
  for (const size of [0, 1]) {
    const steps = [];
    const attempt = publish(expo.version, 'notes', 'app.apk', Buffer.from('a'), async (_, opts) => {
      if (Buffer.isBuffer(opts.body)) {
        steps.push('upload');
        return { name: 'app.apk', state: 'uploaded', size };
      }
      const { draft } = JSON.parse(opts.body);
      steps.push(draft);
      return { id: 1, draft };
    });
    if (!size) await assert.rejects(attempt);
    else await attempt;
    assert.deepEqual(steps, size ? [true, 'upload', false] : [true, 'upload']);
  }
});

test('声音尚未加载就暂停时不播放，停止失败仍卸载', async () => {
  let finish, played = 0, unloaded = 0;
  const sounds = Object.fromEntries(['rain', 'forest', 'ocean', 'fire', 'cafe', 'train', 'stream']
    .map(key => ['../../../assets/sounds/' + key + '.mp3', key]));
  const { useAmbientAudio } = loadWithAdapters('src/components/pomodoro/useAmbientAudio.js', {
    react, ...sounds, 'expo-av': { Audio: { Sound: { createAsync: (_, options) => {
      assert.equal(options.shouldPlay, false);
      return new Promise(resolve => { finish = resolve; });
    } } } },
  });
  const audio = useAmbientAudio('rain');
  const pending = audio.playAmbientSound('rain');
  await audio.pauseAmbientSound();
  finish({ sound: {
    async stopAsync() { throw new Error('not playing'); },
    async playAsync() { played++; },
    async unloadAsync() { unloaded++; },
  } });
  await pending;
  assert.deepEqual([played, unloaded], [0, 1]);
});

test('恢复或撤销后重读出行方式，迟到的结果不能覆盖主动选择', async () => {
  let resolve, mode;
  const { HomeDataProvider } = loadWithAdapters('src/screens/home/HomeData.js', {
    react: { ...react, useState: initial => [initial, v => { mode = v; }] },
    'react/jsx-runtime': { jsx: (_, props) => props }, 'react-native': {},
    '@react-navigation/native': {}, '../../i18n/LanguageContext': { useI18n: () => ({}) },
    '../../storage/store': { getLastMode: () => new Promise(done => { resolve = done; }) },
  });
  const home = HomeDataProvider({}).value;
  const first = home.reloadMode();
  resolve('car');
  await first;
  assert.equal(mode, 'car');
  const second = home.reloadMode();
  home.setMode('walk');
  resolve('car');
  await second;
  assert.equal(mode, 'walk');
});

test('隐私状态读写失败均不放行业务，重试同意后才放行', async () => {
  let value, load, readError = true, writeError = true;
  const { usePrivacyConsent } = loadWithAdapters('src/usePrivacyConsent.js', {
    react: { ...react, useEffect: fn => { load = fn; },
      useState: () => [value, next => { value = next; }] },
    '@react-native-async-storage/async-storage': {
      getItem: async () => { if (readError) throw Error('read'); return null; },
      setItem: async (key, saved) => {
        assert.equal(key, 'timeflow_privacy_agreed');
        assert.equal(saved, '1');
        if (writeError) throw Error('write');
      },
    },
  });
  const gate = usePrivacyConsent();
  load();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(value, 'failed');
  readError = false;
  await gate.reload();
  assert.equal(value, 'required');
  await gate.agree();
  assert.equal(value, 'writeFailed');
  writeError = false;
  await gate.agree();
  assert.equal(value, 'agreed');
});

test('恢复弹层打开时回前台不触发行程归档和补位，退出后正常加载', async () => {
  let reads = 0;
  const { HomeDataProvider } = loadWithAdapters('src/screens/home/HomeData.js', {
    react, 'react/jsx-runtime': { jsx: (_, props) => props }, 'react-native': {},
    '@react-navigation/native': {}, '../../i18n/LanguageContext': { useI18n: () => ({}) },
    '../../storage/store': { getCurrentTripId() { reads++; }, readHomeSnapshot: () => ({ today: [1] }) },
  });
  const home = HomeDataProvider({}).value;
  home.restoring.current = true;
  assert.deepEqual((await home.loadToday()).today, []);
  assert.equal(reads, 0);
  home.restoring.current = false;
  assert.deepEqual((await home.loadToday()).today, [1]);
  assert.equal(reads, 1);
});

test('暂停保存失败时提示、保留内存状态并清理旧结束通知', async () => {
  let warned = 0;
  const cancelled = [];
  const { useFocusSession } = loadWithAdapters('src/components/pomodoro/useFocusSession.js', {
    react,
    '../../pomodoro/stateStore': { saveState: async () => { throw Error('full'); } },
    '../../pomodoro/settle': {},
    '../../pomodoro/notifications': { cancelEndNotification: async state => cancelled.push(state.notifId) },
  });
  const ref = { current: null };
  const hook = useFocusSession(ref, () => ({}), () => warned++);
  const paused = { running: false, notifId: null };
  assert.equal(await hook.persistEngine(paused, { running: true, notifId: 'old' }), null);
  assert.equal(warned, 1);
  assert.equal(ref.current, paused);
  assert.deepEqual(cancelled, ['old']);
});
