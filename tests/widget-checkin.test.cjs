const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('打卡占位只渲染当前 Widget，失败后恢复已提交快照', async () => {
  const records = [{ id: 'committed', timestamp: Date.now() - 60_000 }];
  const renders = [];
  let persisted = { travel: { todayRecords: records } };
  let synced = false;
  const name = 'TravelWidget4x2';
  const { widgetTaskHandler } = loadWithAdapters('widget/widgetTaskHandler.js', {
    'react/jsx-runtime': {},
    'react-native-android-widget': {},
    './widgetNames': { widgetGroup: () => 'travel', TRAVEL_WIDGETS: [name] },
    './snapshotStorage': {
      loadWidgetSnapshot: async () => persisted,
      saveWidgetSnapshot: async (snapshot) => { persisted = snapshot; },
    },
    './diagnostics': { recordLastWidgetError: async () => 'CHECK_IN' },
    '../src/storage/store': {
      getLastMode: async () => 'walk',
      syncWidgetSnapshot: async () => { synced = true; },
    },
    '../src/utils/widgetRefresh': {
      buildWidgetView: async (_name, override) => override ?? persisted.travel.todayRecords,
      refreshWidgets: async () => {},
    },
    './pomodoroActions': {},
    '../src/services/quickCheckIn': { checkInHeadless: async () => null },
    './widgetTheme': {},
    './widgetStrings': {},
  });
  await widgetTaskHandler({
    widgetInfo: { widgetName: name },
    widgetAction: 'WIDGET_CLICK',
    clickAction: 'checkIn',
    renderWidget: (view) => renders.push(view),
  });
  assert.equal(renders[0].length, 2);
  assert.match(renders[0][1].id, /^opt-/);
  assert.equal(synced, true);
  assert.deepEqual(renders[1], records);
  assert.deepEqual(persisted.travel.todayRecords, records);
});
