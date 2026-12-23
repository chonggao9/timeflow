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

test('专注明细和统计使用相同分类键，旧标签和未分类均有本地化名称', () => {
  const { getCategoryMeta, UNCATEGORIZED } = require('../src/utils/focusCategories.js');
  const { translate } = require('../src/i18n/translations.js');
  const records = [{ category: '💼 工作', duration: 120 }, { category: null, duration: 60 }];
  const { categories } = computeFocusMetrics(records);
  assert.deepEqual(categories.map(c => c.key), ['work', UNCATEGORIZED.key]);
  for (const lang of ['zh', 'en']) {
    const t = key => translate(lang, key);
    for (const [i, record] of records.entries()) {
      const meta = getCategoryMeta(record.category, t);
      assert.equal(meta.key, categories[i].key);
      assert.equal(meta.name, t(i ? 'insights.uncategorized' : 'pomodoro.helpWork'));
      assert.equal(meta.color, categories[i].color);
    }
  }
});

test('跨趟路线发现不把模板出发点继承的方式算作已知路段', () => {
  const { ROUTE_ORIGIN_PREFIX } = require('../src/utils/travelRules.js');
  const { computePathStats } = require('../src/utils/stats.js');
  const rows = [1, 2].flatMap(i => [
    { id: 'a' + i, timestamp: i * 86400000, locationName: 'A', tripId: 'a' + i, mode: 'walk' },
    { id: 'b' + i, timestamp: i * 86400000 + 60000, locationName: 'B', tripId: 'b' + i, mode: 'bike' },
  ]);
  assert.equal(computePathStats(rows).length, 1);
  for (const i of [1, 3]) rows[i].id = ROUTE_ORIGIN_PREFIX + rows[i].id;
  assert.deepEqual(computePathStats(rows), []);
});
