const test = require('node:test');
const assert = require('node:assert/strict');
const { computeFocusMetrics } = require('../src/utils/analytics.js');
const { groupTrips, summarizeTrips } = require('../src/utils/travelInsights.js');

test('同进度沿用上期右开区间，零基数和全部范围不假报持平', () => {
  const now = new Date(2026, 2, 31, 15);
  const sessions = [{ timestamp: +now, duration: 60 }];
  assert.equal(computeFocusMetrics(sessions, 'month', now).growthRate, null);
  sessions.push({ timestamp: +new Date(2026, 1, 28, 14, 59), duration: 30 });
  sessions.push({ timestamp: +new Date(2026, 1, 28, 15, 1), duration: 180 });
  assert.equal(computeFocusMetrics(sessions, 'month', now).growthRate, 100);
  assert.equal(computeFocusMetrics(sessions, 'all', now).canCompare, false);
});

test('并列时段全部展示，空记录没有常用时段', () => {
  const sessions = [9, 18].map(hour => ({ timestamp: +new Date(2026, 1, 1, hour), duration: 60 }));
  assert.deepEqual(computeFocusMetrics(sessions).peakPeriods.map(p => p.key), ['morning', 'evening']);
  assert.deepEqual(computeFocusMetrics([]).peakPeriods, []);
});

test('单点行程计次，方式仅统计已知值并保留并列', () => {
  const rows = [null, 'bike', 'walk', 'other'].map((mode, i) => ({
    tripId: i ? 'second' : 'first', timestamp: 1000 * (i + 1), mode,
  }));
  const result = summarizeTrips(groupTrips(rows));
  assert.equal(result.tripCount, 2);
  assert.equal(result.totalDurSec, 2);
  assert.deepEqual(result.topModes, ['walk', 'bike']);
  assert.deepEqual(result.modeStats.map(item => item.percent), [50, 50]);
  assert.deepEqual(summarizeTrips(groupTrips(rows.slice(0, 1))).topModes, []);
});
