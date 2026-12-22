const test = require('node:test');
const assert = require('node:assert/strict');
const { openFixture } = require('./fixtures/sqlite.cjs');
const { sample } = require('./fixtures/large-data.cjs');
const { computeLikeForLikeProgress } = require('../src/utils/analytics.js');

for (const enabled of [false, true]) {
  const flags = { snapshot: enabled, focus: enabled };
  test('统计仅查询选中表与同期，完整快照及跨范围改名保持一致 ' + enabled, async t => {
    const queries = [];
    const { store } = openFixture(t, '', { flags, afterRead: sql => queries.push(sql) });
    const input = sample(10000);
    const now = input.records.at(-1).timestamp;
    await store.replaceAllData(input);
    for (const range of ['today', 'week', 'month', 'all']) {
      queries.length = 0;
      const page = await store.readInsightsSnapshot(null, { tab: 'focus', range, now });
      assert.equal(page.records.length, 0);
      assert.ok(!queries.some(sql => sql.includes('FROM records')));
      const metrics = rows => computeLikeForLikeProgress(rows.map(({ timestamp, duration }) => ({ timestamp, duration })), range, now);
      assert.deepEqual(metrics(page.focusSessions), metrics(input.focusSessions));
      if (range !== 'all') assert.ok(page.focusSessions.length < input.focusSessions.length);
    }
    const day = await store.readInsightsSnapshot(null, { tab: 'travel', range: 'today', now });
    assert.equal(day.focusSessions.length, 0);
    assert.ok(day.records.length > 0 && day.records.length <= 144);
    const empty = await store.readInsightsSnapshot(null, { tab: 'travel', range: 'week', now: now + 1e10 });
    assert.equal(empty.records.length, 0);
    assert.equal(empty.hasHistory, true);
    const all = await store.readInsightsSnapshot(null);
    assert.equal(all.records.length, 10000);
    assert.equal(all.focusSessions.length, 2000);
    assert.equal((await store.readBackupTables()).focusSessions[0].note, '合成记录');
  });

  test('专注历史分页稳定，汇总含未加载页，编辑后拒绝混用旧游标 ' + enabled, async t => {
    const { store } = openFixture(t, '', { flags });
    const data = sample(3000);
    data.focusSessions.forEach((row, i) => {
      row.timestamp = 100;
      row.category = i % 2 ? '💼 工作' : null;
      row.goalName = i % 3 ? '阅读' : 'École';
    });
    await store.replaceAllData(data);
    const query = { start: 0, now: 100 };
    const first = await store.readFocusPage(query);
    assert.equal(first.totalCount, 600);
    assert.equal(first.totalSec, 900000);
    assert.equal(first.maxSec, 1500);
    assert.equal(first.rows.length, 100);
    const ids = first.rows.map(row => row.id);
    let cursor = first.next;
    while (cursor) {
      const page = await store.readFocusPage(query, cursor);
      ids.push(...page.rows.map(row => row.id));
      cursor = page.next;
    }
    assert.deepEqual(ids, data.focusSessions.map(row => row.id));
    const filtered = await store.readFocusPage({ ...query, matches: row => row.goalName.toLowerCase().includes('é') });
    assert.equal(filtered.totalCount, 200);
    assert.equal(filtered.totalSec, 300000);
    assert.equal((await store.readFocusPage({ ...query, start: 101 })).totalCount, 0);
    await store.deleteFocusSession(ids[0]);
    const reset = await store.readFocusPage(query, first.next);
    assert.equal(reset.totalCount, 599);
    assert.equal(reset.rows[0].id, ids[1]);
  });
}
