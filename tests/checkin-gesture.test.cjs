const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function mount(activeTripId, requestForegroundPermission = async () => false, alert = assert.fail, loadToday = async () => {}, setLastMode = async () => {}, guide, reduced = false) {
  const calls = [];
  const undo = [];
  const state = [], refs = [];
  let i, j;
  const { useTripCheckIn } = loadWithAdapters('src/screens/home/useTripCheckIn.js', {
    react: {
      useState(initial) {
        const index = i++;
        if (!(index in state)) state[index] = initial;
        return [state[index], value => {
          state[index] = value;
          if (value?.expiresAt) undo.push(value);
        }];
      },
      useRef: current => refs[j++] ??= { current },
      useCallback: fn => fn,
      useEffect: () => {},
    },
    'react-native': {
      Animated: { Value: class {} },
      Vibration: { vibrate() {} },
      Alert: { alert },
    },
    '../../storage/store': { setLastMode, routeCheckIn: async (point, options) => {
      calls.push(options);
      return { id: point.id, tripId: guide.tripId, undo: { type: 'endTrip', guide } };
    }, endTrip: async id => calls.push(id),
      undoTripAction: async () => calls.push('undo') },
    '../../services/quickCheckIn': {
      makeRecordId: () => 'arrival',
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
    '../../backup/schedule': { notifyDataChanged() {} },
  });
  function render() {
    i = j = 0;
    return useTripCheckIn({ reduced, guide, activeTripId, mode: 'walk', t: key => key, loadToday });
  }
  return { actions: render(), calls, undo, render };
}

test('显式结束慢刷新不占撤销时间，五秒内连点只撤销一次，过期拒绝', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  for (const elapsed of [4999, 5000]) {
    const refresh = Promise.withResolvers();
    const alerts = [], reads = [];
    const { actions, render, calls } = mount('active', undefined, title => alerts.push(title), (...args) => {
      reads.push(args);
      return refresh.promise;
    });
    const pending = actions.handleDirectEndTrip('active', () => {});
    await new Promise(setImmediate);
    t.mock.timers.tick(7000);
    assert.deepEqual(reads, [[true, { waitForAlert: true }]]);
    assert.equal(render().undoAction, null);
    refresh.resolve();
    await pending;
    const ready = render();
    assert.equal(ready.loading, false);
    assert.equal(ready.undoAction.expiresAt, Date.now() + 5000);
    t.mock.timers.tick(elapsed);
    await Promise.all([ready.handleUndo(), ready.handleUndo()]);
    assert.deepEqual(reads.slice(1), elapsed < 5000 ? [[true]] : [[]]);
    assert.deepEqual(calls, elapsed < 5000 ? ['active', 'cancel', 'undo', 'schedule'] : ['active', 'cancel']);
    assert.deepEqual(alerts, elapsed < 5000 ? [] : ['trip.undoUnavailable']);
  }
});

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

test('记忆出行方式失败仍完成打卡、调度提醒并提供撤销', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { actions, calls, undo } = mount(null, undefined, undefined, undefined, async () => { throw Error('disk'); });
  actions.handleCheckinPress();
  await new Promise(setImmediate);
  assert.deepEqual(calls, [{ mode: 'walk', endTripId: null }, 'schedule']);
  assert.equal(undo.length, 1);
});

test('慢刷新结束前保持成功态，恢复后下一次打卡立即生效', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const refresh = Promise.withResolvers();
  const { render, calls } = mount('active', undefined, assert.fail, () => refresh.promise);
  const pending = render().handleCheckIn();
  await new Promise(setImmediate);
  t.mock.timers.tick(2600);
  assert.equal(render().success, true);
  render().handleCheckinPress();
  assert.equal(calls.length, 2);
  refresh.resolve();
  await pending;
  assert.equal(render().success, false);
  await render().handleCheckIn();
  assert.equal(calls.length, 4);
  t.mock.timers.tick(1199);
  assert.equal(render().success, true);
  t.mock.timers.tick(1);
  assert.equal(render().success, false);
});

test('减少动效时按下和松开无需动画，长按仍只提交一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { actions, calls } = mount('active', undefined, assert.fail, undefined, undefined, null, true);
  actions.handleCheckinPressIn();
  actions.handleCheckinLongPress();
  actions.handleCheckinPressOut();
  actions.handleCheckinPress();
  await new Promise(setImmediate);
  assert.deepEqual(calls, [{ mode: 'walk', endTripId: 'active' }, 'cancel']);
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

test('显式结束仅在写入后关闭编辑，重复确认只写一次并提供撤销', async () => {
  const { actions, calls, undo } = mount('active');
  const submit = () => actions.handleDirectEndTrip('active', () => calls.push('closed'));
  assert.deepEqual(calls, []);
  await Promise.all([submit(), submit()]);
  assert.deepEqual(calls, ['active', 'closed', 'cancel']);
  assert.equal(undo[0].type, 'endTrip');
});

test('引导终点轻按只写一次，取消提醒且不改变自由方式', async () => {
  const guide = { tripId: 'active', nextIndex: 1, stops: [{}, { label: '家' }] };
  const { actions, calls, undo } = mount('active', undefined, assert.fail, undefined, assert.fail, guide);
  await Promise.all([actions.handleCheckIn(false), actions.handleCheckIn(false)]);
  assert.equal(calls[0].guide, guide);
  assert.deepEqual(calls.slice(1), ['cancel']);
  assert.equal(undo[0].guide, guide);
});
