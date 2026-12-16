const test = require('node:test');
const assert = require('node:assert/strict');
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

test('widget and legacy routes select a tab without triggering a write', () => {
  const { linking } = setup();
  for (const [path, name] of [['focus', 'Home'], ['/checkin', 'Travel'], ['Home?scene=travel', 'Travel'],
    ['Home?scene=focus', 'Home'], ['travel', 'Travel'], ['other', 'Home']]) {
    assert.deepEqual(linking.getStateFromPath(path).routes, [{ name }]);
  }
  assert.deepEqual(linking.getStateFromPath('widgets').routes, [{ name: 'Profile', params: { openWidgets: true } }]);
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
  events.url({ url: 'timeflow://widgets' });
  unsubscribe();
  assert.deepEqual(urls, ['timeflow://focus', 'timeflow://checkin', 'timeflow://focus', 'timeflow://widgets']);
  assert.deepEqual(events.slice(), ['clear', 'clear', 'clear', 'clear', 'url', 'tap']);
});

test('an explicit deep link takes priority over a retained notification', async () => {
  const { linking } = setup('timeflow://widgets', tap('a', 'focus'));
  assert.equal(await linking.getInitialURL(), 'timeflow://widgets');
});
