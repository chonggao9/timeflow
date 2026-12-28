import { Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import { TRIP_REMINDER_CHANNEL_ID } from './services/tripNotifications';
import { CHANNEL_ID, CHANNEL_SOUND, CHANNEL_VIBRATE, CHANNEL_SILENT } from './pomodoro/notifications';

const prefix = 'timeflow://';
let handledId;

function consumeNotification(response) {
  const request = response?.notification?.request;
  if (!request?.identifier) return null;
  const eventId = request.identifier + ':' + response.notification.date;
  if (eventId === handledId) return null;
  const channel = request.trigger?.channelId;
  let destination = request.content?.data?.destination;
  // 已排期的旧版通知没有 destination。
  if (!destination && channel === TRIP_REMINDER_CHANNEL_ID) destination = 'checkin';
  if (!destination && [CHANNEL_ID, CHANNEL_SOUND, CHANNEL_VIBRATE, CHANNEL_SILENT].includes(channel)) destination = 'focus';
  if (destination !== 'focus' && destination !== 'checkin' && destination !== 'habits') return null;
  handledId = eventId;
  Notifications.clearLastNotificationResponse();
  return prefix + destination;
}

export const linking = {
  prefixes: [prefix],
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    const notification = consumeNotification(Notifications.getLastNotificationResponse());
    return url || notification;
  },
  subscribe(listener) {
    const urls = Linking.addEventListener('url', ({ url }) => listener(url));
    const taps = Notifications.addNotificationResponseReceivedListener(response => {
      const url = consumeNotification(response);
      if (url) listener(url);
    });
    return () => { urls.remove(); taps.remove(); };
  },
  getStateFromPath(path) {
    const [target, query] = String(path || '').replace(/^\/+/, '').split('?');
    if (target === 'habits') return { routes: [{ name: 'Today', params: { manage: true } }] };
    const travel = target === 'checkin' || target === 'travel' ||
      (target === 'Home' && new URLSearchParams(query).get('scene') === 'travel');
    return { routes: [{ name: travel ? 'Travel' : 'Home' }] };
  },
};
