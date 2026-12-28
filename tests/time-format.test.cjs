const assert = require('node:assert/strict');
const test = require('node:test');
const { formatLocalTime, localDateKey } = require('../src/utils/dateUtils.js');
const { createState, start, deriveDisplay } = require('../src/pomodoro/engine.js');
const { formatShortDuration } = require('../src/utils/analytics.js');
const { formatDuration } = require('../src/utils/stats.js');

test('本地时刻固定为 HH:mm，番茄跨午夜时区分开始日期与结束时刻', () => {
  const now = +new Date(2026, 0, 2, 23, 55);
  const state = start(createState({ now, focusMin: 10 }), now);
  assert.equal(state.completedDate, '2026-01-02');
  assert.equal(deriveDisplay(state, now).endsAtHHMM, '00:05');
  assert.equal(localDateKey(+new Date(2026, 0, 2, 0, 5)), '2026-01-02');
  assert.equal(formatLocalTime(new Date(2026, 0, 2, 0, 5)), '00:05');
  assert.equal(formatLocalTime(new Date(2026, 0, 2, 9, 7).getTime()), '09:07');
  assert.equal(formatLocalTime(new Date(2026, 0, 2, 23, 59).getTime()), '23:59');
});

test('统计与回顾累计秒数后四舍五入，保留不足一分钟与零值文案', () => {
  assert.equal(formatShortDuration(0), '0m');
  assert.equal(formatDuration(0, 'en'), '--');
  assert.equal(formatShortDuration(59), '<1m');
  assert.equal(formatDuration(59, 'en'), '1 min');
  assert.equal(formatDuration(59, 'zh'), '1分钟');
  assert.equal(formatShortDuration(1469), '24m');
  assert.equal(formatShortDuration(1470), '25m');
  assert.equal(formatShortDuration(1499), '25m');
  assert.equal(formatShortDuration(3599), '1h');
  assert.equal(formatDuration(3599, 'en'), '1h');
});
