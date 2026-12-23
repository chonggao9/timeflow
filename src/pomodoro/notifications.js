// @ts-check
// 番茄结束通知的唯一封装：expo-notifications 只在这里 import。
// 原则：通知只是提醒通道，状态正确性从不依赖它——所有调用 try-catch 吞错。
// 用 state.notifId 精确取消，不用 cancelAll。
import * as Notifications from 'expo-notifications';
import { languages, systemLang } from '../i18n/languages';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LANG_KEY, FOCUS_FEEDBACK_KEY } from '../storage/preferenceKeys';

export const CHANNEL_ID = 'pomodoro-end';
export const CHANNEL_SOUND = 'pomodoro-end-sound';
export const CHANNEL_VIBRATE = 'pomodoro-end-vibrate';
export const CHANNEL_SILENT = 'pomodoro-end-silent';

const NOTIF_STRINGS = {
  'zh-TW': {
    channelName: "番茄鐘提醒",
    channelSoundName: "番茄鐘（音效和震動）",
    channelVibrateName: "番茄鐘（僅震動）",
    channelSilentName: "番茄鐘（靜音）",
    focusTitle: "完成一個番茄",
    focusBody: "時間到了，輕觸記錄這次專注",
    restTitle: "休息結束",
    restBody: "準備好開始下一個番茄了嗎？",
    pauseTitle: "專注已暫停",
    pauseBody: "已暫停 10 分鐘，要繼續專注嗎？",
  },
  'ja-JP': {
    channelName: "ポモドーロ通知",
    channelSoundName: "ポモドーロ（音と振動）",
    channelVibrateName: "ポモドーロ（振動のみ）",
    channelSilentName: "ポモドーロ（消音）",
    focusTitle: "ポモドーロ完了",
    focusBody: "時間です。タップして集中時間を記録しましょう",
    restTitle: "休憩終了",
    restBody: "次のポモドーロを始めましょう",
    pauseTitle: "集中を一時停止中",
    pauseBody: "10 分経ちました。再開しますか？",
  },
  'ko-KR': {
    channelName: "뽀모도로 알림",
    channelSoundName: "뽀모도로(소리 및 진동)",
    channelVibrateName: "뽀모도로(진동만)",
    channelSilentName: "뽀모도로(무음)",
    focusTitle: "뽀모도로 완료",
    focusBody: "시간이 다 됐어요. 눌러서 집중 시간을 기록하세요.",
    restTitle: "휴식 종료",
    restBody: "다음 뽀모도로를 시작하세요.",
    pauseTitle: "집중 일시 정지",
    pauseBody: "멈춘 지 10분이 됐어요. 계속할까요?",
  },
  'de-DE': {
    channelName: "Pomodoro-Erinnerung",
    channelSoundName: "Pomodoro (Ton und Vibration)",
    channelVibrateName: "Pomodoro (nur Vibration)",
    channelSilentName: "Pomodoro (lautlos)",
    focusTitle: "Pomodoro beendet",
    focusBody: "Die Zeit ist um. Tippe, um die Fokuszeit zu speichern.",
    restTitle: "Pause vorbei",
    restBody: "Bereit für das nächste Pomodoro?",
    pauseTitle: "Fokus pausiert",
    pauseBody: "Seit 10 Minuten pausiert. Weitermachen?",
  },
  'fr-FR': {
    channelName: "Alerte Pomodoro",
    channelSoundName: "Pomodoro (son et vibration)",
    channelVibrateName: "Pomodoro (vibration seule)",
    channelSilentName: "Pomodoro (silencieux)",
    focusTitle: "Pomodoro terminé",
    focusBody: "Temps écoulé. Touchez pour enregistrer la séance.",
    restTitle: "Fin de la pause",
    restBody: "Prêt pour le prochain pomodoro ?",
    pauseTitle: "Séance en pause",
    pauseBody: "La pause dure depuis 10 minutes. Reprendre ?",
  },
  'es-ES': {
    channelName: "Aviso Pomodoro",
    channelSoundName: "Pomodoro (sonido y vibración)",
    channelVibrateName: "Pomodoro (solo vibración)",
    channelSilentName: "Pomodoro (silencio)",
    focusTitle: "Pomodoro completado",
    focusBody: "Se acabó el tiempo. Toca para registrar la sesión.",
    restTitle: "Fin del descanso",
    restBody: "¿Empezamos el siguiente pomodoro?",
    pauseTitle: "Sesión en pausa",
    pauseBody: "Llevas 10 minutos en pausa. ¿Continuamos?",
  },
  'pt-BR': {
    channelName: "Alerta Pomodoro",
    channelSoundName: "Pomodoro (som e vibração)",
    channelVibrateName: "Pomodoro (só vibração)",
    channelSilentName: "Pomodoro (silencioso)",
    focusTitle: "Pomodoro concluído",
    focusBody: "O tempo acabou. Toque para registrar a sessão.",
    restTitle: "Fim da pausa",
    restBody: "Vamos começar o próximo pomodoro?",
    pauseTitle: "Foco pausado",
    pauseBody: "Já se passaram 10 minutos. Quer retomar?",
  },
  zh: {
    channelName: '番茄钟结束提醒',
    channelSoundName: '番茄钟提醒（声音+震动）',
    channelVibrateName: '番茄钟提醒（仅震动）',
    channelSilentName: '番茄钟提醒（静音）',
    focusTitle: '收获一颗番茄',
    focusBody: '番茄钟时间到了，快来查看你的收获吧',
    restTitle: '休息结束',
    restBody: '休息好了，开始下一个番茄吧',
    pauseTitle: '番茄暂停中',
    pauseBody: '已经暂停 10 分钟了，要继续专注吗？',
  },
  en: {
    channelName: 'Pomodoro Timer Alert',
    channelSoundName: 'Pomodoro Alert (Sound & Vibrate)',
    channelVibrateName: 'Pomodoro Alert (Vibrate only)',
    channelSilentName: 'Pomodoro Alert (Silent)',
    focusTitle: 'Pomodoro Complete',
    focusBody: 'Time is up! Tap to record your focus session',
    restTitle: 'Break is over',
    restBody: 'Feeling refreshed? Start your next pomodoro',
    pauseTitle: 'Focus Paused',
    pauseBody: 'Paused for 10 minutes. Ready to jump back in?',
  },
};

async function getLang() {
  try {
    const saved = await AsyncStorage.getItem(LANG_KEY);
    return saved && languages.includes(saved) ? saved : systemLang();
  } catch (e) {
    return systemLang();
  }
}

let handlerReady = false;

export function ensureNotificationSetup() {
  if (handlerReady) return;
  handlerReady = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    getLang().then((lang) => {
      const s = NOTIF_STRINGS[lang] || NOTIF_STRINGS.zh;
      // 1. 声音+震动渠道 (HIGH)
      Notifications.setNotificationChannelAsync(CHANNEL_SOUND, {
        name: s.channelSoundName,
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
      }).catch(() => {});
      // 2. 仅震动渠道 (HIGH, 无声音)
      Notifications.setNotificationChannelAsync(CHANNEL_VIBRATE, {
        name: s.channelVibrateName,
        importance: Notifications.AndroidImportance.HIGH,
        sound: null,
        enableVibrate: true,
        vibrationPattern: [0, 250, 250, 250],
      }).catch(() => {});
      // 3. 静音渠道 (LOW, 无声音无震动)
      Notifications.setNotificationChannelAsync(CHANNEL_SILENT, {
        name: s.channelSilentName,
        importance: Notifications.AndroidImportance.LOW,
        sound: null,
        enableVibrate: false,
      }).catch(() => {});
      // 兼容旧渠道
      Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: s.channelName,
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
      }).catch(() => {});
    }).catch(() => {});
  } catch (e) {
    /* 静默 */
  }
}

function defaultTexts(state, lang = 'zh') {
  const s = NOTIF_STRINGS[lang] || NOTIF_STRINGS.zh;
  if (state.mode === 'focus') {
    return { title: s.focusTitle, body: s.focusBody };
  }
  return { title: s.restTitle, body: s.restBody };
}

async function getFeedbackType() {
  try {
    const feedback = await AsyncStorage.getItem(FOCUS_FEEDBACK_KEY);
    return feedback === 'vibrate' || feedback === 'silent' ? feedback : 'sound';
  } catch (e) {
    return 'sound';
  }
}

// 排期 endAt 时刻的结束通知，返回通知 id（失败返回 null）。
export async function scheduleEndNotification(state, texts) {
  try {
    ensureNotificationSetup();
    if (!state.running || !state.endAt || state.endAt <= Date.now()) return null;
    let resolvedTexts = texts;
    if (!resolvedTexts) {
      const lang = await getLang();
      resolvedTexts = defaultTexts(state, lang);
    }
    const feedback = await getFeedbackType();
    let channelId = CHANNEL_SOUND;
    let playSound = true;
    if (feedback === 'vibrate') {
      channelId = CHANNEL_VIBRATE;
      playSound = false;
    } else if (feedback === 'silent') {
      channelId = CHANNEL_SILENT;
      playSound = false;
    }
    return await Notifications.scheduleNotificationAsync({
      content: {
        data: { destination: 'focus' },
        title: resolvedTexts.title,
        body: resolvedTexts.body,
        sound: playSound ? 'default' : false,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(state.endAt), channelId },
    });
  } catch (e) {
    return null;
  }
}

async function cancelById(id) {
  try {
    if (id) await Notifications.cancelScheduledNotificationAsync(id);
  } catch (e) {
    /* 静默 */
  }
}

export async function cancelEndNotification(state) {
  await cancelById(state && state.notifId);
}

// 对账：running 且 endAt 在未来 → 确保有排期（notifId 缺失则补排，兜住 排期失败/OEM 清理）；
// 非 running → 取消残留排期。返回带最新 notifId 的 state（调用方负责落盘）。
// prev = 变换前的旧 state：engine 的 pause/reset/switchMode 会把 notifId 清成 null，
// 取消残留排期必须用旧 state 上的 id（否则暂停/切模式后旧结束通知仍会在 endAt 弹出）。
/**
 * @param {import('../types').PomodoroState} state
 * @param {{title: string, body: string}} [texts]
 * @param {import('../types').PomodoroState | null} [prev]
 */
export async function syncNotifications(state, texts, prev = null) {
  const staleId = prev && prev.notifId && prev.notifId !== state.notifId ? prev.notifId : null;
  if (staleId) await cancelById(staleId);
  if (state.running && state.endAt && state.endAt > Date.now()) {
    if (state.notifId) return state;
    const notifId = await scheduleEndNotification(state, texts);
    return notifId ? { ...state, notifId } : state;
  }
  if (state.notifId) {
    await cancelById(state.notifId);
    return { ...state, notifId: null };
  }
  return state;
}

export async function schedulePauseReminder(minutes = 10, customTexts) {
  try {
    ensureNotificationSetup();
    let resolvedTexts = customTexts;
    if (!resolvedTexts) {
      const lang = await getLang();
      const s = NOTIF_STRINGS[lang] || NOTIF_STRINGS.zh;
      resolvedTexts = { title: s.pauseTitle, body: s.pauseBody };
    }
    const triggerDate = new Date(Date.now() + Math.max(1, minutes) * 60 * 1000);
    const feedback = await getFeedbackType();
    let channelId = CHANNEL_SOUND;
    let playSound = true;
    if (feedback === 'vibrate') {
      channelId = CHANNEL_VIBRATE;
      playSound = false;
    } else if (feedback === 'silent') {
      channelId = CHANNEL_SILENT;
      playSound = false;
    }
    return await Notifications.scheduleNotificationAsync({
      content: {
        data: { destination: 'focus', kind: 'pause' },
        title: resolvedTexts.title,
        body: resolvedTexts.body,
        sound: playSound ? 'default' : false,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, channelId },
    });
  } catch (e) {
    return null;
  }
}

export async function cancelPauseReminder(notifId) {
  await cancelById(notifId);
}

// 进程重启后从系统排期恢复编号，保留专注结束和行程通知。
export async function clearScheduledPauses() {
  try {
    const list = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(list.filter(item => item.content?.data?.kind === 'pause')
      .map(item => cancelById(item.identifier)));
  } catch { /* 通知服务暂不可用，下次对账重试。 */ }
}
