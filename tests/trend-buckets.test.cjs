const assert = require('node:assert/strict');
const test = require('node:test');
const { computeTrendBars } = require('../src/utils/analytics.js');
const { computeTravelTrendBars, filterTravelRecords, groupTrips } = require('../src/utils/travelInsights.js');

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
      { id: 'on', timestamp: atThree, duration: 61 },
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

test('历史跨度保留专注自适应分桶和出行按历史跨度分桶', () => {
  const now = new Date(2026, 9, 20, 12);
  const record = { timestamp: Number(now), duration: 180 };
  const older = { timestamp: Number(new Date(2026, 5, 1)), duration: 60 };
  for (const range of ['month', 'all']) {
    const focus = computeTrendBars([record], range, now, 'en');
    const travel = computeTravelTrendBars([record], range, now, 'en');
    assert.equal(focus.length, 4);
    assert.equal(focus.at(-1).label, 'This week');
    assert.equal(focus.at(-1).mins, 3);
    assert.equal(travel.length, range === 'all' ? 4 : 8);
    assert.equal(travel.at(-1).label, range === 'all' ? 'This week' : 'Oct');
    assert.equal(travel.at(-1).count, 1);
    assert.equal(computeTrendBars([older, record], range, now, 'en').at(-1).label, 'Oct');
  }
});

test('出行汇总按本地范围统一过滤，跨界只计算范围内两点间时长', () => {
  const at = (month, day, hour = 0) => +new Date(2026, month - 1, day, hour);
  const now = at(12, 16, 12);
  const rows = [at(12, 16), at(12, 14), at(12, 1), at(11, 30), now + 1]
    .map((timestamp, i) => ({ timestamp, tripId: String(i) }));
  for (const [range, count] of Object.entries({ today: 1, week: 2, month: 3, all: 4 })) {
    const scoped = filterTravelRecords(rows, range, now);
    assert.deepEqual(scoped, rows.slice(0, count));
    assert.equal(groupTrips(scoped).length, count);
  }
  const trip = [at(12, 15, 23), at(12, 16), at(12, 16, 1)].map(timestamp => ({ timestamp, tripId: 'a' }));
  assert.equal(groupTrips(filterTravelRecords(trip, 'today', now))[0].durationMs, 3600000);
  assert.deepEqual(filterTravelRecords(trip.slice(0, 1), 'today', now), []);
});

test('全部趋势覆盖最早一周和多年记录，分桶不遗漏不重复', () => {
  const now = new Date(2026, 11, 16, 12);
  for (const first of [new Date(2026, 10, 22), new Date(2023, 0, 1)]) {
    const rows = [first, now].map(timestamp => ({ timestamp: +timestamp }));
    for (const compute of [computeTravelTrendBars, computeTrendBars]) {
      const bars = compute(rows, 'all', now, 'en');
      assert.deepEqual(bars.flatMap(b => b.records), rows);
      assert.ok(bars.length <= 12);
    }
  }
});

test('复用出行统计时跨日仍排除昨天末站，未来记录到点才纳入', () => {
  const midnight = +new Date(2026, 11, 26);
  const rows = [{ timestamp: midnight - 1 }, { timestamp: midnight + 1 }];
  assert.deepEqual(filterTravelRecords(rows, 'today', midnight - 1, midnight), []);
  assert.deepEqual(filterTravelRecords(rows, 'today', midnight, midnight), []);
  assert.deepEqual(filterTravelRecords(rows, 'today', midnight + 1, midnight), rows.slice(1));
});
