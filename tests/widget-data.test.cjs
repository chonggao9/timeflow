const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const code = ts.transpileModule(fs.readFileSync(path.join(root, 'widget/widgetData.js'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test('专注、打卡与过渡组件只读取各自需要的数据', async () => {
  const events = [];
  const now = new Date(2026, 11, 15, 9).getTime();
  const strings = { timesCount: '{n} 次', justChecked: '{t} 打卡', unnamed: '未命名' };
  const display = { mode: 'focus', running: false };
  const focus = { key: 'focus' };
  const travel = { key: 'travel' };
  const legacy = { key: 'legacy' };
  const deps = {
    './snapshotStorage': {
      async loadWidgetSnapshot(at) {
        events.push(['snapshot', at]);
        return { travel: { todayRecords: [{ timestamp: now, locationName: '车站' }] } };
      },
    },
    '../src/utils/stats': require(path.join(root, 'src/utils/stats.js')),
    '../src/pomodoro/settle': {
      async settleAndPersist(at) {
        events.push(['settle', at]);
        return { state: { mode: 'focus' } };
      },
    },
    '../src/pomodoro/engine': { deriveDisplay: () => display },
    './widgetStrings': {
      getWidgetLang: async () => 'zh',
      getWidgetTheme: async () => ({ isDark: true }),
      makeStrings: () => strings,
      fmtTime: () => '09:00',
      fmtWeekday: () => '周二',
    },
    './widgetTheme': { modePalette: () => focus, tripPalette: () => travel, basePalette: () => legacy },
  };
  const api = {};
  new Function('exports', 'require', code)(api, (name) => {
    assert.ok(Object.hasOwn(deps, name), '渲染数据模块引入了额外依赖 ' + name);
    return deps[name];
  });

  assert.deepEqual(await api.buildFocusData(now), { d: display, strings, pal: focus });
  assert.deepEqual(await api.buildLegacyData(), { strings, pal: legacy });
  assert.deepEqual(events, [['settle', now]]);

  const bundle = await api.buildTravelData(now);
  assert.deepEqual(bundle, {
    timeline: {
      empty: false, latestName: '车站', latestTime: '09:00', weekday: '周二',
      countText: '1 次', rows: [{ name: '车站', time: '09:00', cur: true }],
    },
    strings,
    pal: travel,
  });
  assert.deepEqual(events, [['settle', now], ['snapshot', now]]);
});
