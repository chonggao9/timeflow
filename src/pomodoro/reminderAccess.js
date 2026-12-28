// @ts-check
import { Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Notifications from 'expo-notifications';
import { ensureNotificationSetup, getReminderChannelId, CHANNEL_SOUND, CHANNEL_VIBRATE } from './notifications';

const native = requireOptionalNativeModule('TimeFlowReminders');

/** @typedef {{key: string, channelId?: string}} ReminderIssue */

/** @returns {Promise<ReminderIssue | null>} */
export async function getReminderIssue() {
  await ensureNotificationSetup();
  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') return { key: 'pomodoro.permBannerDenied' };
  if (Platform.OS !== 'android') return null;

  if (Platform.Version >= 26) {
    const channelId = await getReminderChannelId();
    const channel = await Notifications.getNotificationChannelAsync(channelId);
    const { NONE, MIN, LOW } = Notifications.AndroidImportance;
    if (channel?.importance === NONE) return { key: 'pomodoro.channelBlocked', channelId };
    if (channel && channelId === CHANNEL_SOUND &&
      (!channel.sound || channel.importance === MIN || channel.importance === LOW)) {
      return { key: 'pomodoro.channelMuted', channelId };
    }
    if (channel && channelId === CHANNEL_VIBRATE && !channel.enableVibrate) {
      return { key: 'pomodoro.channelNoVibration', channelId };
    }
  }
  if (Platform.Version >= 31 && native && !native.canScheduleExactAlarms()) {
    return { key: 'pomodoro.alarmDelayed' };
  }
  return null;
}

/** @param {ReminderIssue} issue */
export async function openReminderSettings(issue) {
  if (native) {
    try {
      await native.openSettings(issue.key === 'pomodoro.alarmDelayed', issue.channelId ?? null);
      return;
    } catch { /* 部分系统没有对应的设置页，回退到应用详情。 */ }
  }
  await Linking.openSettings();
}
