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
