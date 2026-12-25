const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const engine = require('../src/pomodoro/engine.js');

async function session(state, onSaveFocus) {
  let cursor;
  const effects = [];
  let appChange, focused = true;
  const slots = [], messages = [], controls = {};
  const jsx = (type, props) => {
    if (typeof type === 'string') controls[type] = props;
    return { type, props };
  };
  const gesture = new Proxy({}, { get: () => () => gesture });
  const { default: Timer } = loadWithAdapters('src/components/PomodoroTimer.js', {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], value => { slots[index] = value; }];
      },
      useRef: current => slots[cursor++] ??= { current },
      useMemo: fn => fn(), useCallback: fn => fn, useEffect: fn => effects.push(fn),
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: s => s }, Platform: {}, AppState: { currentState: 'active', addEventListener(_, fn) { appChange = fn; } } },
    'react-native-gesture-handler': { Gesture: { Pan: () => gesture } },
    'react-native-reanimated': { useSharedValue: value => ({ value }) },
    '@expo/vector-icons': {}, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({}) },
    '@react-navigation/native': { useIsFocused: () => focused },
    'expo-haptics': { ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }, 'expo-notifications': {},
    '@react-native-async-storage/async-storage': { setItem: async () => {}, getItem: async () => null },
    '../utils/focusRules': require('../src/utils/focusRules.js'), '../utils/analytics': { summarizeFocus: () => ({}) },
    '../utils/focusCategories': require('../src/utils/focusCategories.js'), '../utils/dateUtils': {}, '../utils/stats': {},
    '../theme': { motion: {} }, '../theme/ThemeContext': { useTheme: () => ({ colors: {}, setImmersive() {} }) },
    '../i18n/LanguageContext': { useI18n: () => ({ t: (key, params) => key.startsWith('pomodoro.ends') ? params.time : key }) },
    '../storage/preferenceKeys': {}, '../pomodoro/notifications': { ensureNotificationSetup() {} }, '../pomodoro/engine': engine,
    '../pomodoro/stateStore': { loadState: async () => state, saveState: async s => { state = s; } },
    '../pomodoro/settle': {
      settleAndPersist: async now => { const result = engine.settle(state, now); state = result.state; return result; },
      reconcileEndNotification: async s => s,
    },
    './pomodoro/useAmbientAudio': { useAmbientAudio: () => ({ stopAmbientSound: async () => {}, pauseAmbientSound() {}, resumeAmbientSound() {} }) },
    './pomodoro/useFocusSession': { useFocusSession: engineRef => ({
      persistEngine: async next => { engineRef.current = next; state = next; return next; }, clearPauseReminder() {}, remindIfPaused() {},
    }) },
    './Feedback': { useToast: () => ({ show: text => messages.push(text) }) },
    './Controls': {}, './FocusHistoryModal': {}, './pomodoro/AmbientPicker': {},
    './AbandonActionModal': 'end', './pomodoro/FocusIdleView': 'idle', './pomodoro/FocusRunningView': 'run',
    './pomodoro/FocusHarvestView': 'done', './pomodoro/FocusRestView': 'rest',
  });
  function render() {
    cursor = 0;
    for (const key of Object.keys(controls)) delete controls[key];
    Timer({ onSaveFocus });
    return controls;
  }
  render();
  effects.forEach(effect => effect());
  await new Promise(resolve => setImmediate(resolve));
  return { render, messages, state: () => state, appChange, focus: value => { focused = value; } };
}

test('切页和进入后台停用光晕，返回前台保持原计时截止时间', async () => {
  const now = Date.now();
  const started = engine.start(engine.createState({ now, focusMin: 25 }), now, 'visible');
  const ui = await session(started);
  assert.equal(ui.render().run.reduceMotion, false);
  ui.focus(false);
  assert.equal(ui.render().run.reduceMotion, true);
  await ui.appChange('background');
  ui.focus(true);
  assert.equal(ui.render().run.reduceMotion, true);
  await ui.appChange('active');
  assert.equal(ui.render().run.reduceMotion, false);
  assert.equal(ui.state().endAt, started.endAt);
});

test('暂停满一分钟才可保留，失败重试沿用会话与分类，连点不重复启动', async () => {
  const now = Date.now();
  const started = engine.start({ ...engine.createState({ now, focusMin: 25 }), goalName: '方案' }, now, 'session');
  const short = await session(engine.pause(started, now + 59999));
  assert.equal(short.render().end.focusedSec, 59);
  await short.render().end.onEarlyFinish();
  assert.ok(short.render().run.isPaused);
  const writes = [];
  const ui = await session(engine.pause(started, now + 60000), async row => {
    writes.push(row);
    return writes.length > 1;
  });
  ui.render().run.onAbandon();
  assert.ok(ui.render().end.isPaused);
  ui.render().end.onContinue();
  assert.ok(ui.render().run.isPaused);
  await ui.render().end.onEarlyFinish();
  assert.equal(ui.render().done.plannedSec, 1500);
  ui.render().done.onChangeCategory('work');
  const first = ui.render().done.onSaveAndAnother5Min();
  assert.equal(ui.render().done.savingAction, 'five');
  await ui.render().done.onSaveOnly();
  await first;
  assert.equal(writes.length, 1);
  assert.ok(ui.render().done.saveFailed);
  assert.equal(ui.state().pendingHarvests.length, 1);
  assert.equal(ui.state().running, false);
  assert.deepEqual(ui.messages, []);
  await ui.render().done.onSaveAndAnother5Min();
  assert.deepEqual(writes[0], writes[1]);
  assert.equal(writes[1].duration, 60);
  assert.equal(writes[1].goalName, '方案');
  assert.equal(writes[1].category, 'work');
  assert.equal(writes[1].partial, true);
  assert.equal(ui.state().pendingHarvests.length, 0);
  assert.equal(ui.render().run.timeLeftSec, 300);
  assert.equal(ui.render().end.visible, false);
  assert.deepEqual(ui.messages, ['pomodoro.saved']);
});

test('结束选项打开期间到点，按完整番茄处理，保存失败不进入休息', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const started = engine.start(engine.createState({ now, focusMin: 25 }), now, 'full');
  let attempts = 0;
  const ui = await session(started, async () => {
    if (!attempts++) throw new Error('write failed');
    return true;
  });
  ui.render().run.onAbandon();
  const end = ui.render().end;
  assert.equal(end.visible, true);
  Date.now.mock.mockImplementation(() => started.endAt);
  await end.onEarlyFinish();
  assert.equal(ui.render().done.isPartialHarvest, false);
  assert.equal(ui.render().done.harvestDurationSec, 1500);
  await ui.render().done.onSaveAndRest();
  assert.ok(ui.render().done.saveFailed);
  assert.equal(ui.state().pendingHarvests.length, 1);
  await ui.render().done.onSaveAndRest();
  assert.ok(ui.render().rest);
  assert.equal(ui.state().pendingHarvests.length, 0);
  assert.equal(ui.state().completedToday, 1);
});

test('运行截止时间按引擎更新，暂停不显示，恢复顺延再加五分钟', async t => {
  let now = new Date(2026, 11, 31, 23, 30).getTime();
  t.mock.method(Date, 'now', () => now);
  const ui = await session(engine.start(engine.createState({ now, focusMin: 25 }), now, 'clock'));
  assert.equal(ui.render().run.endLabel, '23:55');
  now += 60000;
  await ui.render().run.onTogglePause();
  assert.equal(ui.render().run.endLabel, '');
  now += 3 * 60000;
  await ui.render().run.onTogglePause();
  assert.equal(ui.render().run.endLabel, '23:58');
  await ui.render().run.onAdd5Min();
  assert.equal(ui.render().run.endLabel, '00:03');
});

test('专注撤销在布局后计时，重复布局不重置，延迟回调按截止时间校正', async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now });
  const ui = await session(engine.createState({ now, focusMin: 25 }));
  await ui.render().idle.onStartFocus();
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(1200);
  assert.equal(ui.render().run.undoExpiresAt, null);
  ui.render().run.onUndoLayout();
  assert.equal(ui.render().run.undoExpiresAt, now + 6200);
  t.mock.timers.tick(1000);
  ui.render().run.onUndoLayout();
  assert.equal(ui.render().run.undoCountdown, 4);
  assert.equal(ui.render().run.undoExpiresAt, now + 6200);
  t.mock.timers.setTime(now + 7000);
  await ui.render().run.onUndoStart();
  assert.equal(ui.render().run.undoCountdown, 0);
  assert.equal(ui.state().running, true);
});
