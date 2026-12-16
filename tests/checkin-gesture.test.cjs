const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function mount(activeTripId, requestForegroundPermission = async () => false) {
  const calls = [];
  const undo = [];
  const { useTripCheckIn } = loadWithAdapters('src/screens/home/useTripCheckIn.js', {
    react: {
      useState: initial => [initial, value => { if (value?.expiresAt) undo.push(value); }],
      useRef: current => ({ current }),
      useCallback: fn => fn,
      useEffect: () => {},
    },
    'react-native': {
      Animated: { Value: class {} },
      Vibration: { vibrate() {} },
      Alert: { alert: assert.fail },
    },
    '../../storage/store': { setLastMode: async () => {} },
    '../../services/quickCheckIn': {
      quickCheckIn: async options => {
        calls.push(options);
        return { tripId: activeTripId || 'new', id: 'stop' };
      },
      fillCheckInLocation: async () => 'unavailable',
    },
    '../../services/tripNotifications': {
      scheduleTripReminder: async () => calls.push('schedule'),
      cancelTripReminder: async () => calls.push('cancel'),
    },
    '../../utils/location': { requestForegroundPermission },
    '../../utils/widgetRefresh': { refreshTravelWidgets() {} },
    '../../backup/schedule': { notifyDataChanged() {} },
  });
  const actions = useTripCheckIn({ activeTripId, mode: 'walk', t: key => key, loadToday: async () => {} });
  return { actions, calls, undo };
}

test('长按后松手只写一次，无活跃行程只开始，有行程才添加终点并结束', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const id of [null, 'active']) {
    const { actions, calls } = mount(id);
    actions.handleCheckinLongPress();
    actions.handleCheckinPress();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, [{ mode: 'walk', endTripId: id }, id ? 'cancel' : 'schedule']);
  }
});

test('连续短按只打卡一次，不会结束行程', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { actions, calls } = mount('active');
  actions.handleCheckinPress();
  actions.handleCheckinPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [{ mode: 'walk', endTripId: null }, 'schedule']);
});

test('权限弹窗停留超过五秒仍能获得完整撤销时间', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const { actions, undo } = mount(null, async () => {
    t.mock.timers.tick(7000);
    return false;
  });
  actions.handleCheckinPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(undo.length, 1);
  assert.equal(undo[0].expiresAt, Date.now() + 5000);
});
