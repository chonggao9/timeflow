const test = require('node:test');
const assert = require('node:assert/strict');
const { translate } = require('../src/i18n/translations.js');
const { tripTitle } = require('../src/utils/travelInsights.js');

test('统计数量、单位和标题按当前语言生成', () => {
  for (const [key, one, many] of [
    ['insights.recordsCount', '1 check-in', '2 check-ins'],
    ['insights.placeTimes', '1 time', '2 times'],
    ['history.stops', '1 stop', '2 stops'],
    ['insights.catCountUnit', '1 session', '2 sessions'],
  ]) {
    assert.equal(translate('en', key, { n: 1 }), one);
    assert.equal(translate('en', key, { n: 2 }), many);
    assert.match(translate('zh', key, { n: 1 }), /^1/);
  }
  assert.equal(translate('en', 'insights_perTrip', { min: 5 }), '5 min/trip');
  assert.equal(translate('zh', 'insights_perTrip', { min: 5 }), '5 分钟/趟');
  assert.equal(translate('en', 'insights.travelTrend', { range: 'Today' }), 'Today · Check-ins');
});

test('行程标题翻译占位地点，保留自定名称', () => {
  const t = key => translate('en', key);
  assert.equal(tripTitle(['未命名'], t), 'Unnamed');
  assert.equal(tripTitle(['上海', '未命名'], t), '上海 → Unnamed');
});
