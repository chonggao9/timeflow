const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReview } = require('../src/utils/timeReview.js');
const ts = (d, h = 0, m = 0) => +new Date(2026, 11, d, h, m);
const session = (timestamp, duration) => ({ id: String(timestamp), timestamp, duration, partial: true });
const stop = (timestamp, tripId = 'a') => ({ id: String(timestamp), timestamp, tripId, locationName: '家' });

test('夏令时日周边界与原统计一致，完整历史周包含周日最后一毫秒', t => {
  const old = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; });
  const now = +new Date(2026, 2, 8, 12);
  const end = +new Date(2026, 2, 9);
  const cutoff = +new Date(2026, 2, 1, 12);
  const data = { records: [], focusSessions: [session(cutoff - 1, 120), session(cutoff, 60),
    session(now, 300), session(end - 1, 60), session(end, 120)] };
  const w = buildReview(data, now, 'week', now);
  assert.equal(w.end, end);
  assert.equal(w.prevEnd, cutoff);
  assert.equal(w.previous.focus, 120);
  assert.equal(w.totals.focus, 300);
  assert.equal(buildReview(data, now, 'week', end).totals.focus, 360);
  assert.equal(buildReview(data, now, 'day', end).start, +new Date(2026, 2, 8));
});

test('当天含当前毫秒，上期截止右开，专注与出行分别计算，提前结束也保留', () => {
  const now = ts(16, 12);
  const data = {
    focusSessions: [session(now, 3600), session(now + 1, 60), session(ts(15, 12), 90), session(ts(15), 600)],
    records: [stop(now), stop(ts(16, 11)), stop(now + 1)],
  };
  const r = buildReview(data, now, 'day', now);
  assert.deepEqual(r.totals, { focus: 3600, travel: 3600 });
  assert.equal(r.previous.focus, 600);
  assert.equal(r.delta, 3000);
  assert.equal(r.longest[0].count, 2);
  assert.equal(r.sessions.length, 1);
  assert.equal(r.canGoBack, true);
  assert.equal(r.current, true);
  assert.equal(buildReview(data, ts(15), 'day', now).totals.focus, 690);
});

test('周一切周，跨日按周范围重算，单点无最长，纯出行不虚构同期比较', () => {
  const data = { focusSessions: [], records: [stop(ts(15, 23, 55)), stop(ts(16, 0, 5)), stop(ts(21))] };
  const w = buildReview(data, ts(16), 'week', ts(22));
  assert.equal(w.start, ts(14));
  assert.equal(w.totals.travel, 600);
  assert.equal(w.days[1].travel, 0);
  assert.equal(w.days[2].travelCount, 1);
  assert.equal(w.metric, 'travel');
  assert.equal(w.delta, null);
  assert.equal(w.canGoBack, false);
  assert.equal(buildReview(data, ts(15), 'day', ts(22)).longest.length, 0);
});

test('跨年同期按本地日历，最高日并列保留，未来及记录删除不残留', () => {
  const data = { records: [], focusSessions: [session(ts(28), 90), session(ts(32), 90), session(ts(33), 600), session(ts(21), 180)] };
  const w = buildReview(data, ts(32), 'week', ts(32, 16));
  assert.equal(w.start, ts(28));
  assert.deepEqual(w.peaks.map(d => d.start), [ts(28), ts(32)]);
  assert.equal(w.days[5].future, true);
  assert.equal(w.previous.focus, 180);
  assert.equal(w.delta, null);
  data.focusSessions.length = 0;
  assert.equal(buildReview(data, ts(32), 'week', ts(32, 16)).empty, true);
});

test('时长显示相同不判断增减，行程并列保留，零时长不参与排名', () => {
  const data = { focusSessions: [session(ts(16), 61), session(ts(15), 60)],
    records: [stop(ts(16)), stop(ts(16, 1)), stop(ts(16, 2), 'b'), stop(ts(16, 3), 'b'), stop(ts(16, 4), 'c')] };
  const r = buildReview(data, ts(16), 'day', ts(17));
  assert.equal(r.delta, null);
  assert.equal(r.longest.length, 2);
});

const focus = (d, m, category = 'study') => ({ ...session(ts(d, 10), m * 60), category });
const commute = (d, minutes) => [stop(ts(d, 8), String(d)), stop(ts(d, 8, minutes), String(d))];
const report = (focusSessions, records = [], metric = 'focus', activeId = null) =>
  buildReview({ focusSessions, records }, ts(16), 'week', ts(22), metric, activeId);

test('周报按分类变化排序，认旧别名和提前结束，30分钟边界及单一分类合并', () => {
  const a = [focus(7, 45), focus(8, 45), focus(14, 30, '学习'), focus(15, 45), focus(16, 45), focus(18, 30)];
  const r = report(a);
  assert.equal(r.insight.category, 'study');
  assert.equal(r.insight.current, 9000);
  assert.equal(r.insight.previous, 5400);
  assert.equal(r.insight.days, 4);
  assert.equal(r.insight.merged, true);
  assert.equal(report(a.slice(0, 5)).insight.kind, 'change');
  assert.equal(report([...a.slice(0, 4), focus(16, 44)]).insight.kind, 'share');
  const tied = report([...a, focus(7, 60, 'work'), focus(8, 60, 'work'), focus(14, 30, 'work'), focus(15, 30, 'work')]);
  assert.equal(tied.insight.category, 'work');
  assert.equal(tied.insight.merged, false);
  assert.equal(tied.insight.current - tied.insight.previous, -3600);
});

test('占比兜底含未分类分母，样本不足、并列不推断', () => {
  const a = [focus(14, 30), focus(15, 30)];
  assert.equal(report(a).insight, null);
  assert.equal(report([...a, focus(16, 29)]).insight, null);
  assert.equal(report([...a, focus(16, 60, 'work')]).insight, null);
  assert.equal(report([...a, focus(16, 60, null)]).insight, null);
  assert.equal(report([...a, focus(16, 30, null)]).insight.percent, 67);
});

test('出行日均以有记录的日子为分母，切换图表同步切换峰值和对比', () => {
  const a = [focus(14, 60)];
  const trips = [7,8,9].flatMap(d => commute(d, 78)).concat([14,15,16,17,18].flatMap(d => commute(d, 72)));
  const r = report(a, trips, 'travel');
  assert.equal(r.delta, 126 * 60);
  assert.equal(r.peaks.length, 5);
  assert.equal(r.insight.current, 72 * 60);
  assert.equal(r.insight.previous, 78 * 60);
  assert.equal(r.insight.days, 5);
  assert.equal(r.insight.previousDays, 3);
  assert.equal(report(a, trips, 'travel', '18').insight, null);
  for (const bad of [[stop(ts(19), 'z')], commute(19, 0), [stop(ts(19,23),'z'),stop(ts(20,1),'z')], [stop(ts(13,23),'14')]]) {
    assert.equal(report(a, [...trips, ...bad], 'travel').insight, null);
  }
  assert.equal(report(a, trips.slice(2), 'travel').insight, null);
  const prior = trips.slice(0, 6);
  for (const n of [73,74]) {
    const r = report(a, prior.concat([14,15,16].flatMap(d => commute(d, n))), 'travel');
    assert.equal(!!r.insight, n === 73);
  }
});

test('当周分类比较复用同期右开边界，截止之后的行程不参与日均预测', () => {
  const now = ts(15,10);
  const focusSessions = [focus(7,20),focus(8,20),focus(14,40),focus(15,40)];
  const run = () => buildReview({ focusSessions, records: [] }, now, 'week', now).insight;
  assert.equal(run(), null);
  focusSessions[1].timestamp--;
  assert.equal(run().previous, 2400);
  const records = [7,8,9,14,15,16].flatMap(d => commute(d, d < 14 ? 60 : 45));
  const at = ts(16, 12);
  const average = () => buildReview({ focusSessions, records }, at, 'week', at, 'travel', null).insight;
  assert.equal(average().days, 3);
  records.push(stop(ts(9, 12), '9'));
  assert.equal(average(), null);
});
