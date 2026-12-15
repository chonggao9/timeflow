const assert = require('node:assert/strict');
const test = require('node:test');
const { computeTrendBars } = require('../src/utils/analytics.js');
const { computeTravelTrendBars } = require('../src/utils/travelInsights.js');

test('专注和出行趋势共用半开分桶，跨夏令时自然日保持完整', (t) => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
  for (const [month, day, hours] of [[2, 8, 23], [10, 1, 25]]) {
    const now = new Date(2026, month, day, 12);
    const nextDay = new Date(2026, month, day + 1);
    const atThree = new Date(2026, month, day, 3).getTime();
    const records = [
      { id: 'before', timestamp: atThree - 1, duration: 30 },
      { id: 'on', startTime: atThree, duration: 61 },
      { id: 'next', timestamp: Number(nextDay), duration: 120 },
    ];
    for (const range of ['today', 'week']) {
      const focus = computeTrendBars(records, range, now, 'en');
      const travel = computeTravelTrendBars(records, range, now, 'en');
      const metadata = ({ label, startTs, endTs, isToday, isPast, records: rows }) =>
        ({ label, startTs, endTs, isToday, isPast, ids: rows.map((row) => row.id) });
      assert.deepEqual(focus.map(metadata), travel.map(metadata));
      assert.equal(focus.at(-1).endTs, Number(nextDay));
      const day = focus.find((bar) => bar.isToday);
      if (range === 'week') {
        assert.equal((day.endTs - day.startTs) / 3_600_000, hours);
        assert.equal(day.mins, 2);
        assert.equal(travel.at(-1).count, 2);
      } else {
        assert.deepEqual(focus[0].records.map((row) => row.id), ['before']);
        assert.deepEqual(focus[1].records.map((row) => row.id), ['on']);
      }
    }
  }
});

test('历史跨度保留专注自适应分桶和出行固定月柱', () => {
  const now = new Date(2026, 9, 20, 12);
  const record = { timestamp: Number(now), duration: 180 };
  const older = { timestamp: Number(new Date(2026, 5, 1)), duration: 60 };
  for (const range of ['month', 'all']) {
    const focus = computeTrendBars([record], range, now, 'en');
    const travel = computeTravelTrendBars([record], range, now, 'en');
    assert.equal(focus.length, 4);
    assert.equal(focus.at(-1).label, 'This week');
    assert.equal(focus.at(-1).mins, 3);
    assert.equal(travel.length, 8);
    assert.equal(travel.at(-1).label, 'Oct');
    assert.equal(travel.at(-1).mins, travel.at(-1).count);
    assert.equal(travel.at(-1).count, 1);
    assert.equal(computeTrendBars([older, record], range, now, 'en').at(-1).label, 'Oct');
  }
});
