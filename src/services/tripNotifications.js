import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCurrentTripId, getTodayRecords } from '../storage/store';

const TRIP_REMINDER_ID_KEY = 'timeflow_trip_reminder_notification_id';
export const TRIP_REMINDER_CHANNEL_ID = 'trip-reminder-silent';
export const REMINDER_DELAY_SEC = 80 * 60;

// 先取消再替换。排队期间已有更新请求时，旧请求不再创建通知。
let tail = Promise.resolve();
let revision = 0;
let pendingId = null;

function enqueue(resolveReminder) {
  const request = ++revision;
  const task = tail.then(async () => {
    if (request !== revision) return null;
    const reminder = await resolveReminder();
    const existing = pendingId || await AsyncStorage.getItem(TRIP_REMINDER_ID_KEY);
    if (existing) {
      await Notifications.cancelScheduledNotificationAsync(existing);
      pendingId = null;
      await AsyncStorage.removeItem(TRIP_REMINDER_ID_KEY);
    }
    if (!reminder || request !== revision) return null;
    const { title, body, delaySec } = reminder;
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(TRIP_REMINDER_CHANNEL_ID, {
        name: title, importance: Notifications.AndroidImportance.DEFAULT, sound: null, enableVibrate: false,
      });
    }
    if (request !== revision) return null;
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        data: { destination: 'checkin' }, title, body, sound: null,
        priority: Notifications.AndroidNotificationPriority.DEFAULT,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(delaySec)), repeats: false, channelId: TRIP_REMINDER_CHANNEL_ID,
      },
    });
    pendingId = id;
    try {
      await AsyncStorage.setItem(TRIP_REMINDER_ID_KEY, id);
    } catch (error) {
      await Notifications.cancelScheduledNotificationAsync(id);
      pendingId = null;
      throw error;
    }
    return id;
  }).catch(() => {
    console.warn('[trip] reminder sync failed');
    return null;
  });
  tail = task;
  return task;
}

export function cancelTripReminder() {
  return enqueue(() => null);
}

export function scheduleTripReminder(title, body) {
  return enqueue(async () => {
    const id = await getCurrentTripId({ readOnly: true });
    if (!id) return null;
    const records = await getTodayRecords();
    const last = records.filter(row => row.tripId === id).pop();
    if (!last) return null;
    const delaySec = REMINDER_DELAY_SEC - (Date.now() - last.timestamp) / 1000;
    return delaySec > 0 ? { title, body, delaySec } : null;
  });
}
