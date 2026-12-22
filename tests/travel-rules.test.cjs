const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateCheckInStreak, LEGACY_TRIP_ID, TRANSPORT_MODES, TRIP_TIMEOUT_MS } = require('../src/utils/travelRules.js');
const { computeTravelTrendBars } = require('../src/utils/travelInsights.js');
const { computePathStats } = require('../src/utils/stats.js');
const { translations } = require('../src/i18n/translations.js');

test('标准出行方式保留既有标识和顺序，并拥有双语翻译', () => {
  assert.deepEqual(TRANSPORT_MODES, ['walk', 'bike', 'drive', 'taxi', 'subway', 'transit', 'train', 'flight', 'boat']);
  for (const mode of TRANSPORT_MODES) {
    const key = 'mode.' + mode;
    assert.ok(translations.zh[key]);
    assert.ok(translations.en[key]);
  }
});

test('连续打卡按本地自然日计算，允许今天未打卡，连续日内多次打卡只计一次', () => {
  const now = new Date(2026, 2, 9, 8).getTime();
  const record = (day, hour) => ({ timestamp: new Date(2026, 2, day, hour).getTime() });
  assert.equal(calculateCheckInStreak([record(9, 7), record(8, 23), record(8, 1), record(7, 12)], now), 3);
  assert.equal(calculateCheckInStreak([record(8, 23), record(7, 12)], now), 2);
  assert.equal(calculateCheckInStreak([record(9, 7), record(7, 12)], now), 1);
  assert.equal(calculateCheckInStreak([record(7, 12), { timestamp: 0 }], now), 0);
  assert.equal(calculateCheckInStreak([], now), 0);
});

test('历史行程标记和跨行程聚合时间阈值保持兼容', () => {
  assert.equal(LEGACY_TRIP_ID, 'legacy');
  assert.equal(TRIP_TIMEOUT_MS, 5_400_000);
  const from = { id: 'from', timestamp: 1_000_000, locationName: 'A', tripId: 'one', mode: 'walk' };
  const to = { id: 'to', timestamp: from.timestamp + TRIP_TIMEOUT_MS, locationName: 'B', tripId: 'two', mode: 'walk' };
  const pair = [from, to].map(row => ({ ...row, timestamp: row.timestamp + 86_400_000 }));
  const [route] = computePathStats([from, to, ...pair]);
  assert.equal(route.medianSec, TRIP_TIMEOUT_MS / 1000);
  assert.equal(route.sampleCount, 2);
  assert.deepEqual(computePathStats([from, { ...to, timestamp: to.timestamp + 1 }, ...pair]), []);
});

test('常用路段保留真名和占位名，过滤只有一次的样本', () => {
  const rows = ['Unknown', '未命名'].flatMap((locationName, i) => [
    { timestamp: i * 86400000, tripId: String(i), locationName, lat: 25, lng: 121 },
    { timestamp: i * 86400000 + 60000, tripId: String(i), locationName: 'n:公园', mode: 'walk' },
  ]);
  rows.push({ timestamp: 86500000, tripId: '1', locationName: '终点', mode: 'walk' });
  assert.deepEqual(computePathStats(rows.reverse()), [{
    fromName: '未命名', toName: 'n:公园', fromKey: 'g:5000:24200', toKey: 'n:n:公园',
    mode: 'walk', medianSec: 60, p25Sec: 60, p75Sec: 60, sampleCount: 2,
  }]);
});

test('跨夏令时的打卡趋势仍显示前一自然周的打卡样本', (t) => {
  const originalTz = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  const spring = new Date(2026, 2, 10, 12);
  const autumn = new Date(2026, 10, 3, 12);
  for (const [now, monday] of [
    [spring, new Date(2026, 2, 2, 10)],
    [autumn, new Date(2026, 9, 26, 10)],
  ]) {
    const timestamp = monday.getTime();
    const result = computeTravelTrendBars([
      { id: 'a', tripId: 'trip', timestamp, mode: 'walk', locationName: 'A' },
      { id: 'b', tripId: 'trip', timestamp: timestamp + 600_000, mode: 'walk', locationName: 'B' },
    ], 'all', now);
    assert.deepEqual(result.map(bar => bar.count), [0, 0, 2, 0]);
  }
});

test('行程分组共享时间边界并保留无 ID 历史按日拆分', () => {
  const { groupTripRecords } = require('../src/utils/travelRules.js');
  const { groupTrips } = require('../src/utils/travelInsights.js');
  const at = (day, hour) => new Date(2026, 0, day, hour).getTime();
  const records = [
    { id: 'second', timestamp: at(3, 9), locationName: '站点' },
    { id: 'explicit', timestamp: at(2, 13), tripId: 'legacy' },
    { id: 'first', timestamp: at(2, 7), locationName: '家' },
    { id: 'later', timestamp: at(3, 12), tripId: 'current', mode: 'bike' },
    { id: 'earlier', timestamp: at(3, 10), tripId: 'current', mode: 'bike' },
  ];
  const groups = groupTripRecords(records);
  assert.deepEqual(groups.map(({ tripId, records }) => [tripId, records.map(({ id }) => id)]), [
    ['legacy', ['first', 'explicit', 'second']], ['current', ['earlier', 'later']],
  ]);
  assert.equal(groups[1].startTs, at(3, 10));
  assert.equal(groups[1].endTs, at(3, 12));
  const history = groupTrips(records);
  assert.deepEqual(history.map(({ records }) => records.map(({ id }) => id)), [
    ['earlier', 'later'], ['second'], ['explicit'], ['first'],
  ]);
  assert.equal(history[0].durationMs, 2 * 3600 * 1000);
  assert.equal(history[0].mode, 'bike');
  assert.deepEqual(records.map(({ id }) => id), ['second', 'explicit', 'first', 'later', 'earlier']);
});
