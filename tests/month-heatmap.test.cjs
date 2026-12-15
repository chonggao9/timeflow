const assert = require('node:assert/strict');
const test = require('node:test');
const { computeMonthHeatmap } = require('../src/utils/analytics.js');

test('月度热力图以相邻自然日午夜作为下钻边界', (t) => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
  for (const [month, day, hours] of [[2, 8, 23], [10, 1, 25]]) {
    const now = new Date(2026, month, day, 12);
    const midnight = new Date(2026, month, day + 1).getTime();
    const records = [
      { id: 'before', timestamp: midnight - 1, duration: 120 },
      { id: 'boundary', timestamp: midnight, duration: 60 },
    ];
    const focus = computeMonthHeatmap(records, now, 'focus');
    const travel = computeMonthHeatmap(records, now, 'travel');
    for (const heatmap of [focus, travel]) {
      assert.equal(heatmap.rows, heatmap.days);
      assert.ok(heatmap.rows.every((row) => row.length === 7));
      const cells = heatmap.rows.flat();
      const index = cells.findIndex((cell) => cell.isToday);
      const current = cells[index];
      const next = cells[index + 1];
      assert.equal((current.endTs - current.startTs) / 3_600_000, hours);
      assert.equal(current.endTs, next.startTs);
      assert.deepEqual(current.records.map(({ id }) => id), ['before']);
      assert.deepEqual(next.records.map(({ id }) => id), ['boundary']);
      assert.equal(next.level, 0);
    }
    assert.equal(focus.rows.flat().find((cell) => cell.isToday).value, 2);
    assert.equal(travel.rows.flat().find((cell) => cell.isToday).value, 1);
  }
});
