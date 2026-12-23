const assert = require('node:assert/strict');
const test = require('node:test');
const { createState, LEGACY_ACTIVE_KEY } = require('../src/pomodoro/engine.js');
const { __useStorage, STATE_KEY, loadState, saveState, saveStateCAS } = require('../src/pomodoro/stateStore.js');

function fakeStorage(t) {
  const records = new Map();
  const adapter = {
    records,
    readFails: false,
    writeFails: false,
    writes: 0,
    async getItem(key) {
      if (adapter.readFails) throw new Error('read failed');
      return records.get(key);
    },
    async setItem(key, raw) {
      if (adapter.writeFails) throw new Error('write failed');
      records.set(key, raw);
      adapter.writes++;
    },
  };
  __useStorage(adapter);
  t.after(() => __useStorage(null));
  return adapter;
}

test('首次读取所得版本跨时钟变化，仍可比较后首次写入', async (t) => {
  fakeStorage(t);
  const clock = t.mock.method(Date, 'now', () => 1_798_000_000_000);
  const original = await loadState();
  clock.mock.mockImplementation(() => 1_798_000_000_001);

  const first = await saveStateCAS(original.updatedAt, (current) => ({ ...current, goalName: '首次目标' }));
  assert.equal(first.ok, true);
  assert.equal((await loadState()).goalName, '首次目标');
});

test('同一运行时并发比较只提交一次，版本独立于毫秒精度及回拨', async (t) => {
  const adapter = fakeStorage(t);
  const now = 1_798_000_000_000;
  const clock = t.mock.method(Date, 'now', () => now);
  const base = await saveState(createState({ now }));

  const [a, b] = await Promise.all([
    saveStateCAS(base.updatedAt, (s) => ({ ...s, goalName: '第一个' })),
    saveStateCAS(base.updatedAt, (s) => ({ ...s, goalName: '过期变换' })),
  ]);
  assert.deepEqual([a.ok, b.ok], [true, false]);
  assert.equal(b.state.goalName, '第一个');
  assert.ok(a.state.updatedAt > base.updatedAt);
  assert.equal(adapter.writes, 2);

  clock.mock.mockImplementation(() => now - 1000);
  const next = await saveStateCAS(a.state.updatedAt, (s) => ({ ...s, goalName: '回拨后' }));
  assert.equal(next.ok, true);
  assert.ok(next.state.updatedAt > a.state.updatedAt);
});

test('读写失败时 CAS 不报告提交，存储恢复后可以重试', async (t) => {
  const adapter = fakeStorage(t);
  const base = await saveState(createState({ now: Date.now() }));
  const update = (s) => ({ ...s, goalName: '重试目标' });
  adapter.readFails = true;
  assert.equal((await saveStateCAS(base.updatedAt, update)).ok, false);
  adapter.readFails = false;
  adapter.writeFails = true;
  const failed = await saveStateCAS(base.updatedAt, update);
  assert.equal(failed.ok, false);
  assert.equal(failed.state.updatedAt, base.updatedAt);
  adapter.writeFails = false;
  assert.equal((await saveStateCAS(base.updatedAt, update)).ok, true);
});

test('并发读取旧番茄状态只迁移一次，两者读取到实际落盘版本', async (t) => {
  const adapter = fakeStorage(t);
  const now = Date.now();
  adapter.records.set(LEGACY_ACTIVE_KEY, JSON.stringify({
    phase: 'paused', startTs: now - 1000, totalDurationSec: 1500, goalName: '旧目标',
  }));
  const [a, b] = await Promise.all([loadState(now), loadState(now)]);
  assert.equal(a.goalName, '旧目标');
  assert.equal(a.updatedAt, b.updatedAt);
  assert.equal(a.updatedAt, JSON.parse(adapter.records.get(STATE_KEY)).updatedAt);
  assert.equal(adapter.writes, 1);
  assert.ok(adapter.records.has(LEGACY_ACTIVE_KEY));
});

test('显式写入失败保留最新内存会话，重试后可重启恢复', async t => {
  const storage = fakeStorage(t);
  const { retryPendingState } = require('../src/pomodoro/stateStore.js');
  const { start } = require('../src/pomodoro/engine.js');
  const running = start(createState(), Date.now(), 'B');
  storage.writeFails = true;
  await assert.rejects(saveState(running));
  assert.equal((await loadState()).sessionId, 'B');
  storage.writeFails = false;
  await retryPendingState();
  assert.equal(JSON.parse(storage.records.get(STATE_KEY)).sessionId, 'B');
  await retryPendingState();
  assert.equal(storage.writes, 1);
});

test('运行和暂停时不补显旧收获，结束时优先当前收获', () => {
  const { start, pause, settle, pendingForDisplay } = require('../src/pomodoro/engine.js');
  const now = Date.now();
  const idle = { ...createState(), pendingHarvests: [{ sessionId: 'A' }] };
  const running = start(idle, now, 'B');
  assert.equal(pendingForDisplay(idle, now).sessionId, 'A');
  assert.equal(pendingForDisplay(running, now), null);
  assert.equal(pendingForDisplay(pause(running, now + 1000), now + 1000), null);
  const done = settle(running, running.endAt);
  assert.equal(pendingForDisplay(done.state, running.endAt, done.harvested).sessionId, 'B');
});

test('刚开始立即暂停仍视为暂停，旧收获不会让新会话变成空闲', () => {
  const { start, pause, deriveDisplay } = require('../src/pomodoro/engine.js');
  const now = Date.now();
  const paused = pause(start(createState(), now), now);
  assert.equal(deriveDisplay(paused, now).status, 'paused');
});
