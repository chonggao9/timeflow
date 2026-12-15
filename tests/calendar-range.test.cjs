const assert = require('node:assert/strict');
const test = require('node:test');
const { computeLikeForLikeProgress } = require('../src/utils/analytics.js');
const { startOfCalendarRange } = require('../src/utils/dateUtils.js');

test('同进度环比使用当地周期起点并保留上下限语义', (t) => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
  const cases = [
    ['today', new Date(2026, 2, 8, 12), new Date(2026, 2, 8), new Date(2026, 2, 7), new Date(2026, 2, 7, 12), 1],
    ['week', new Date(2026, 2, 8, 12), new Date(2026, 2, 2), new Date(2026, 1, 23), new Date(2026, 2, 1, 12), 7],
    ['month', new Date(2024, 2, 31, 12), new Date(2024, 2, 1), new Date(2024, 1, 1), new Date(2024, 1, 29, 12), 31],
  ];
  for (const [range, now, currentStart, previousStart, previousEnd, days] of cases) {
    const records = [
      { id: 'previous', timestamp: +previousEnd - 1, duration: 60 },
      { id: 'previous-end', timestamp: +previousEnd, duration: 180 },
      { id: 'now', timestamp: +now, duration: 120 },
      { id: 'future', timestamp: +now + 1, duration: 300 },
    ];
    const result = computeLikeForLikeProgress(records, range, now);
    assert.equal(startOfCalendarRange(now, range), +currentStart);
    assert.equal(result.curStart, +currentStart);
    assert.equal(result.curEnd, +now);
    assert.equal(result.prevStart, +previousStart);
    assert.equal(result.prevEnd, +previousEnd);
    assert.equal(result.daysCount, days);
    assert.deepEqual(result.curRecords.map((row) => row.id), ['now']);
    assert.deepEqual(result.prevRecords.map((row) => row.id), ['previous']);
    assert.equal(result.growthRate, 100);
  }
  assert.equal(startOfCalendarRange(new Date(), 'all'), -Infinity);
});
