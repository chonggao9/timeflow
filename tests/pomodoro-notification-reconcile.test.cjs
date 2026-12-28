const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const engine = require('../src/pomodoro/engine.js');
const store = require('../src/pomodoro/stateStore.js');

function fixture(t, syncNotifications) {
  const data = new Map();
  store.__useStorage({
    getItem: async (key) => data.get(key),
    setItem: async (key, value) => data.set(key, value),
  });
  t.after(() => store.__useStorage(null));
  const cancelled = [];
  const notifications = {
    syncNotifications,
    cancelEndNotification: async (state) => { cancelled.push(state.notifId); },
  };
  const api = loadWithAdapters('src/pomodoro/settle.js', {
    './engine.js': engine, './stateStore.js': store, './notifications.js': notifications,
  });
  return { api, cancelled, notifications };
}

test('通知排期晚返回时保留较新状态，并取消本次失效的通知', async (t) => {
  const fx = fixture(t, async (state) => {
    await store.saveState({ ...state, goalName: '更新目标', notifId: 'current' });
    return { ...state, notifId: 'late' };
  });
  const base = await store.saveState(engine.start(engine.createState(), Date.now()));
  const shown = await fx.api.reconcileEndNotification(base);
  assert.equal(shown.goalName, '更新目标');
  assert.equal((await store.loadState()).notifId, 'current');
  assert.deepEqual(fx.cancelled, ['late']);
});

test('有效变换先持久化计时状态，再登记结束通知', async (t) => {
  const fx = fixture(t, async (state) => {
    assert.equal((await store.loadState()).running, true);
    return { ...state, notifId: 'scheduled' };
  });
  const base = await store.saveState(engine.createState());
  const running = await store.saveState(engine.start(base, Date.now()));
  const shown = await fx.api.reconcileEndNotification(running, undefined, base);
  assert.equal(shown.notifId, 'scheduled');
  assert.equal((await store.loadState()).notifId, 'scheduled');
});

test('暂停和延长都会摘下旧通知，后续操作不会误复用过期排期', () => {
  const now = Date.now();
  const running = { ...engine.start(engine.createState(), now), notifId: 'old' };
  const paused = engine.pause(running, now + 1000);
  assert.equal(paused.notifId, null);
  assert.equal(engine.start(paused, now + 2000).notifId, null);

  const extended = engine.addExtraMinutes(running, 5, now + 1000);
  assert.equal(extended.endAt, running.endAt + 300_000);
  assert.equal(extended.notifId, null);
});

function systemQueue(schedule) {
  const pending = new Map([['trip', {}]]);
  const notifications = loadWithAdapters('src/pomodoro/notifications.js', {
    '@react-native-async-storage/async-storage': { getItem: async () => null },
    '../i18n/languages': { systemLang: () => 'zh' }, '../storage/preferenceKeys': {},
    'expo-notifications': {
      SchedulableTriggerInputTypes: { DATE: 'date' }, AndroidImportance: {},
      setNotificationHandler() {}, setNotificationChannelAsync: async () => {},
      scheduleNotificationAsync: schedule || (async request => { pending.set('next', request); return 'next'; }),
      cancelScheduledNotificationAsync: async id => pending.delete(id),
    },
  });
  return { pending, notifications };
}

test('设置返回后用原编号和原截止时间重排，暂停与重排交错时不遗留旧闹钟', async t => {
  const requests = [];
  let pause = false;
  const { notifications } = systemQueue(async request => {
    requests.push(request);
    if (pause) await store.saveState(engine.pause(await store.loadState(), Date.now()));
    return request.identifier;
  });
  const fx = fixture(t, notifications.syncNotifications);
  const running = await store.saveState({ ...engine.start(engine.createState(), Date.now()), notifId: 'original' });
  await fx.api.reconcileEndNotification(running, undefined, null, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].identifier, 'original');
  assert.equal(requests[0].trigger.date.getTime(), running.endAt);
  assert.deepEqual(fx.cancelled, []);
  pause = true;
  const current = await fx.api.reconcileEndNotification(running, undefined, null, true);
  assert.equal(current.running, false);
  assert.deepEqual(fx.cancelled, ['original']);
  await fx.api.reconcileEndNotification({ ...running, endAt: Date.now() - 1 }, undefined, null, true);
  assert.equal(requests.length, 2);
});

test('锁屏到点后系统尚未投递，专注与休息结算和回前台对账均保留一次提醒', async t => {
  const { pending, notifications } = systemQueue();
  const fx = fixture(t, notifications.syncNotifications);
  fx.notifications.cancelEndNotification = notifications.cancelEndNotification;
  const now = Date.now();
  for (const mode of ['focus', 'short', 'long']) {
    const base = engine.switchMode(engine.createState(), mode, now);
    const running = await store.saveState({ ...engine.start(base, now - engine.durationMs(base)), notifId: mode });
    pending.set(mode, {});
    await fx.api.reconcileEndNotification(running);
    assert.ok(pending.has(mode), '跨过截止时间的对账不应撤销提醒');
    const result = await fx.api.settleAndPersist(now);
    assert.ok(pending.has(mode), '自然结算不应撤销提醒');
    const restored = await fx.api.reconcileEndNotification(await store.loadState());
    assert.deepEqual([...pending.keys()], ['trip', mode]);
    assert.equal(result.state.pendingHarvests.length, mode === 'focus' ? 1 : 0);
    assert.equal((await fx.api.settleAndPersist(now + 1)).harvested, null);
    const next = await store.saveState(engine.start(restored, now + 1));
    await fx.api.reconcileEndNotification(next, undefined, restored);
    assert.deepEqual([...pending.keys()], ['trip', 'next']);
    assert.equal(pending.get('next').trigger.date.getTime(), next.endAt);
    pending.delete('next');
  }
});

test('主动暂停、重置和加时仍取消旧截止提醒，保留行程提醒', async () => {
  const { pending, notifications } = systemQueue();
  const now = Date.now();
  const running = { ...engine.start(engine.createState(), now), notifId: 'old' };
  for (const next of [engine.pause(running, now), engine.reset(running, now), engine.addExtraMinutes(running, 5, now)]) {
    pending.set('old', {});
    await notifications.syncNotifications(next, undefined, running);
    assert.deepEqual([...pending.keys()], next.running ? ['trip', 'next'] : ['trip']);
  }
});

test('到期写失败仍保留收获，恢复后只结算一次', async t => {
  const fx = fixture(t, async state => state);
  const running = await store.saveState(engine.start(engine.createState(), Date.now(), 'B'));
  const io = { getItem: async () => JSON.stringify(running), setItem: async () => { throw Error('full'); } };
  store.__useStorage(io);
  const result = await fx.api.settleAndPersist(running.endAt);
  assert.equal(result.pendingWrite, true);
  assert.equal(result.harvested.sessionId, 'B');
  io.setItem = async (_, value) => { io.getItem = async () => value; };
  await store.retryPendingState();
  const again = await fx.api.settleAndPersist(running.endAt + 1);
  assert.equal(again.harvested, null);
  assert.equal(again.state.pendingHarvests.length, 1);
});
