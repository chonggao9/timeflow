// @ts-check
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { readReminderHabits } from '../storage/store';
import { openReminderSettings } from '../pomodoro/reminderAccess';
import { ensureNotificationSetup } from '../pomodoro/notifications';

const habitChannel = 'daily-habits';
const hasChannels = Platform.OS === 'android' && Platform.Version >= 26;
const prefix = 'habit:';
/** @typedef {(key:string)=>string} Translate */

/** 仅在用户主动打开提醒时申请通知权限。@param {Translate} t @param {boolean} request */
export async function habitPermission(t, request) {
  await ensureNotificationSetup();
  if (hasChannels) await Notifications.setNotificationChannelAsync(habitChannel, {
    name:t('today_habits'), importance:Notifications.AndroidImportance.DEFAULT, sound:'default',
  });
  let status = await Notifications.getPermissionsAsync();
  if (request && !status.granted && status.canAskAgain) status = await Notifications.requestPermissionsAsync();
  if (!hasChannels || !status.granted) return status.granted;
  const channel = await Notifications.getNotificationChannelAsync(habitChannel);
  return !!channel && channel.importance !== Notifications.AndroidImportance.NONE;
}

export async function habitSettings() {
  const permission=await Notifications.getPermissionsAsync();
  await openReminderSettings({key:'habit_unavailable',channelId:hasChannels && permission.granted?habitChannel:undefined});
}

/** @param {Translate} t */
async function reconcile(t) {
  const plans = await readReminderHabits();
  const enabled = plans.filter(h=>h.kind==='habit' && h.reminder && !h.archived && !h.paused);
  const pending = (await Notifications.getAllScheduledNotificationsAsync())
    .filter(item=>item.identifier.startsWith(prefix));
  if (!pending.length && !enabled.length) return true;
  const allowed = !enabled.length || await habitPermission(t,false);
  const desired = new Map();
  if (allowed) for (const h of enabled) {
    const [hour,minute] = String(h.reminder).split(':').map(Number);
    const days = new Set(h.days);
    for (const day of days.size===7 ? [-1] : days) {
      const identifier = prefix+h.id+':'+day;
      const content = {title:t('today_habits'),body:h.name,sound:'default',
        data:{destination:'habits',time:h.reminder}};
      const trigger = {hour,minute,channelId:habitChannel};
      desired.set(identifier, {identifier,content,trigger:day===-1
        ? {...trigger,type:Notifications.SchedulableTriggerInputTypes.DAILY}
        : {...trigger,type:Notifications.SchedulableTriggerInputTypes.WEEKLY,weekday:day+1}});
    }
  }
  for (const item of pending) {
    const next = desired.get(item.identifier);
    if (!next) await Notifications.cancelScheduledNotificationAsync(item.identifier);
    else if (item.content.body===next.content.body && item.content.title===next.content.title &&
        item.content.data?.time===next.content.data.time) desired.delete(item.identifier);
  }
  for (const next of desired.values()) await Notifications.scheduleNotificationAsync(next);
  return allowed;
}

let tail = Promise.resolve(true);
/** 每轮重新读取已提交的计划，串行处理恢复、撤销和前台刷新。@param {Translate} t */
export function syncHabitReminders(t) {
  tail = tail.then(()=>reconcile(t)).catch(()=>false);
  return tail;
}
