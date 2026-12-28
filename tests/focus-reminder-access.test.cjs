const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function device() {
  const state = {
    permission: 'granted', exact: true, feedback: 'sound', settings: [],
    channel: { importance: 6, sound: 'default', enableVibrate: true },
  };
  const Platform = { OS: 'android', Version: 33 };
  const native = {
    canScheduleExactAlarms: () => state.exact,
    openSettings: async (...args) => { state.settings.push(args); },
  };
  const expo = {
    AndroidImportance: { NONE: 2, MIN: 3, LOW: 4, HIGH: 6 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    setNotificationHandler() {}, setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({ status: state.permission }),
    getNotificationChannelAsync: async id => { state.checked = id; return state.channel; },
    scheduleNotificationAsync: async request => { state.request = request; return 'scheduled'; },
  };
  const notifications = loadWithAdapters('src/pomodoro/notifications.js', {
    'expo-notifications': expo, '../storage/preferenceKeys': { FOCUS_FEEDBACK_KEY: 'feedback' },
    '../i18n/languages': { systemLang: () => 'zh' },
    '@react-native-async-storage/async-storage': { getItem: async key => key === 'feedback' ? state.feedback : null },
  });
  const access = loadWithAdapters('src/pomodoro/reminderAccess.js', {
    'react-native': { Platform, Linking: { openSettings: async () => state.settings.push('app') } },
    'expo-modules-core': { requireOptionalNativeModule: () => native },
    'expo-notifications': expo, './notifications': notifications,
  });
  return { state, native, Platform, expo, notifications, ...access };
}

test('系统通知、选中渠道与闹钟权限逐项引导，设置跳转失败可回应用详情', async () => {
  const { state, native, Platform, getReminderIssue, openReminderSettings } = device();
  state.permission = 'denied';
  state.channel.importance = 2;
  state.exact = false;
  async function check(key, args) {
    const issue = await getReminderIssue();
    assert.equal(issue.key, 'pomodoro.' + key);
    await openReminderSettings(issue);
    assert.deepEqual(state.settings.pop(), args);
  }
  await check('permBannerDenied', [false, null]);
  assert.equal(state.checked, undefined);
  state.permission = 'granted';
  await check('channelBlocked', [false, 'pomodoro-end-sound']);
  state.channel.importance = 4;
  await check('channelMuted', [false, 'pomodoro-end-sound']);
  state.channel.importance = 6;
  state.channel.sound = null;
  await check('channelMuted', [false, 'pomodoro-end-sound']);
  state.channel.sound = 'custom';
  await check('alarmDelayed', [true, null]);
  native.openSettings = async () => { throw Error('no activity'); };
  await check('alarmDelayed', 'app');
  state.exact = true;
  assert.equal(await getReminderIssue(), null);
  Platform.Version = 30;
  state.exact = false;
  assert.equal(await getReminderIssue(), null);
});

test('排期等待渠道创建，尊重仅振动和静音，检查的渠道与实际排期一致', async () => {
  const { state, expo, notifications, getReminderIssue } = device();
  let ready;
  const pending = new Promise(resolve => { ready = resolve; });
  expo.setNotificationChannelAsync = () => pending;
  state.channel.sound = null;
  state.feedback = 'vibrate';
  const timer = { mode: 'focus', running: true, endAt: Date.now() + 10000 };
  const scheduled = notifications.scheduleEndNotification(timer);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.request, undefined);
  ready();
  assert.equal(await scheduled, 'scheduled');
  assert.equal(await getReminderIssue(), null);
  assert.equal(state.request.trigger.channelId, state.checked);
  assert.equal(state.request.content.sound, false);
  assert.ok(state.request.content.vibrate.length);
  state.channel.enableVibrate = false;
  assert.equal((await getReminderIssue()).key, 'pomodoro.channelNoVibration');
  state.feedback = 'silent';
  state.channel.importance = 4;
  assert.equal(await getReminderIssue(), null);
  await notifications.scheduleEndNotification(timer);
  assert.equal(state.request.trigger.channelId, 'pomodoro-end-silent');
  assert.equal(state.request.trigger.channelId, state.checked);
  assert.equal(state.request.content.sound, false);
  assert.equal(state.request.content.vibrate, undefined);
});

test('原生声明只选用户可控制的精确闹钟权限', () => {
  const { permissions } = require('../app.json').expo.android;
  assert.ok(permissions.includes('android.permission.SCHEDULE_EXACT_ALARM'));
  assert.ok(!permissions.includes('android.permission.USE_EXACT_ALARM'));
});
