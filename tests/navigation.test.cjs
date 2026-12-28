const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function setup(initial, response) {
  const events = [];
  const { linking } = loadWithAdapters('src/linking.js', {
    'react-native': { Linking: {
      getInitialURL: async () => initial,
      addEventListener: (_, listener) => { events.url = listener; return { remove: () => events.push('url') }; },
    } },
    'expo-notifications': {
      getLastNotificationResponse: () => response,
      clearLastNotificationResponse: () => events.push('clear'),
      addNotificationResponseReceivedListener: listener => {
        events.tap = listener;
        return { remove: () => events.push('tap') };
      },
    },
    './services/tripNotifications': { TRIP_REMINDER_CHANNEL_ID: 'trip-reminder-silent' },
    './pomodoro/notifications': {
      CHANNEL_ID: 'pomodoro-end', CHANNEL_SOUND: 'pomodoro-end-sound',
      CHANNEL_VIBRATE: 'pomodoro-end-vibrate', CHANNEL_SILENT: 'pomodoro-end-silent',
    },
  });
  return { linking, events };
}

function tap(identifier, destination, channelId) {
  return { notification: { request: { identifier, content: { data: { destination } }, trigger: { channelId } } } };
}

test('从桌面冷启动默认进入今日，与旧启动偏好无关', async () => {
  const { linking } = setup(null, null);
  assert.equal(await linking.getInitialURL(), null);
  const app = readFileSync(join(__dirname, '../App.js'), 'utf8');
  assert.match(app, /<Tab\.Navigator\b[^>]*\binitialRouteName="Today"/);
  assert.doesNotMatch(app, /TODAY_START_KEY/);
});

test('App routes select a tab without triggering a write', () => {
  const { linking } = setup();
  for (const [path, name] of [['focus', 'Home'], ['/checkin', 'Travel'], ['Home?scene=travel', 'Travel'],
    ['Home?scene=focus', 'Home'], ['travel', 'Travel'], ['other', 'Home']]) {
    assert.deepEqual(linking.getStateFromPath(path).routes, [{ name }]);
  }
});

test('cold and warm notifications navigate once, with fallback for old channels', async () => {
  const first = tap('a', 'checkin');
  const { linking, events } = setup(null, first);
  assert.equal(await linking.getInitialURL(), 'timeflow://checkin');
  const urls = [];
  const unsubscribe = linking.subscribe(url => urls.push(url));
  events.tap(first);
  events.tap(tap('b', null, 'pomodoro-end-vibrate'));
  events.tap(tap('c', null, 'trip-reminder-silent'));
  events.tap(tap('d', 'focus'));
  events.tap(tap('e', 'unknown'));
  events.url({ url: 'timeflow://travel' });
  unsubscribe();
  assert.deepEqual(urls, ['timeflow://focus', 'timeflow://checkin', 'timeflow://focus', 'timeflow://travel']);
  assert.deepEqual(events.slice(), ['clear', 'clear', 'clear', 'clear', 'url', 'tap']);
});

test('an explicit deep link takes priority over a retained notification', async () => {
  const { linking } = setup('timeflow://travel', tap('a', 'focus'));
  assert.equal(await linking.getInitialURL(), 'timeflow://travel');
});

test('习惯的重复提醒按通知日期去重，打开今日里的习惯页',()=>{
  const {linking,events}=setup();
  const urls=[];
  linking.subscribe(url=>urls.push(url));
  const response=tap('habit:h:-1','habits');
  for(const date of [1,1,2]) {
    response.notification.date=date;
    events.tap(response);
  }
  assert.deepEqual(urls,['timeflow://habits','timeflow://habits']);
  assert.deepEqual(linking.getStateFromPath('habits').routes,[{name:'Today',params:{manage:true}}]);
});
