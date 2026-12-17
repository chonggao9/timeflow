// 桌面小组件 V2 的最小语言字典 + 主题解析。
// widget 运行在 headless JS（可能脱离 React context），不能直接用 useI18n()/useTheme()，
// 故在这里从 AsyncStorage 读 timeflow_lang / timeflow_theme，自行选出文案与深浅色。
// 这是刻意精简的重复：不为小组件把整个 translations.js / theme 体系拖进 headless bundle。
// V2：组件内不用 emoji（图标全矢量，widget/svg.js）；配色改由 widget/widgetTheme.js 提供，
// 本模块只负责判定 isDark。
import { languages, systemLang } from '../src/i18n/languages';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { LANG_KEY, THEME_KEY } from '../src/storage/preferenceKeys';

// 最小字典：widget 用到的文案（与 src/i18n/translations.js 的 widget.* 保持语义对齐）。
// 占位符统一 {n}/{t}，由组件侧 replace 填充。
const STRINGS = {
  'zh-TW': {
    title: "TimeFlow",
    minUnit: "分",
    mode: {focus: "專注",short: "短休",long: "長休"},
    status: {idle: "待開始",focusing: "專注中",resting: "休息中",paused: "已暫停"},
    play: {start: "開始",pause: "暫停",resume: "繼續"},
    pomoTitle: {focus: "深度工作",short: "小憩一下",long: "好好休息"},
    endWord: "結束",
    endsAt: "{t} 結束",
    nthTomato: "第 {n} 個番茄",
    nthWithEnd: "第 {n} 個 · {t} 結束",
    restDone: "已完成 {n} 個",
    todayFocus: "今日專注",
    minuteUnit: "分鐘",
    restTime: "休息時間",
    todayTrip: "今日行程",
    timesCount: "{n} 次",
    checkinWord: "打卡",
    justChecked: "已打卡 {t}",
    emptyTimeline: "今天還沒有打卡紀錄",
    emptyCtaSub: "輕觸記錄今日行程",
    unnamed: "未命名地點",
    openAppHint: "開啟 App 補上位置",
    needLocationPerm: "需要位置權限",
    openApp: "開啟 App",
    continuousCheckin: "連續打卡",
    dayUnit: "天",
    todayFootprint: "今日足跡",
    todayWord: "今",
    checkedCount: "已打卡 {n}",
    upgradedTitle: "小工具已更新",
    upgradedBody: "移除此卡片，再加入新版番茄專注或行程打卡小工具",
    upgradedBtn: "查看說明",
    refresh: "輕觸重新整理",
    weekdays: ["日","一","二","三","四","五","六"],
    weekdayPrefix: "週",
    notif: {focusTitle: "完成一個番茄",focusBody: "時間到了，輕觸記錄這次專注",restTitle: "休息結束",restBody: "準備好開始下一個番茄了嗎？"},
  },
  'ja-JP': {
    title: "TimeFlow",
    minUnit: "分",
    mode: {focus: "集中",short: "短休憩",long: "長休憩"},
    status: {idle: "開始前",focusing: "集中中",resting: "休憩中",paused: "一時停止"},
    play: {start: "開始",pause: "一時停止",resume: "再開"},
    pomoTitle: {focus: "集中作業",short: "短い休憩",long: "長い休憩"},
    endWord: "終了",
    endsAt: "{t} 終了",
    nthTomato: "{n} 回目",
    nthWithEnd: "{n} 回目 · {t} 終了",
    restDone: "{n} 回完了",
    todayFocus: "今日の集中",
    minuteUnit: "分",
    restTime: "休憩時間",
    todayTrip: "今日の移動",
    timesCount: "{n} 地点",
    checkinWord: "記録",
    justChecked: "{t} に記録",
    emptyTimeline: "今日の記録はありません",
    emptyCtaSub: "タップして移動を記録",
    unnamed: "名称未設定",
    openAppHint: "アプリで位置を補完",
    needLocationPerm: "位置情報の許可が必要です",
    openApp: "開く",
    continuousCheckin: "連続記録",
    dayUnit: "日",
    todayFootprint: "今日の足跡",
    todayWord: "今",
    checkedCount: "記録済み {n}",
    upgradedTitle: "ウィジェットを更新しました",
    upgradedBody: "このカードを削除し、新しい集中・移動ウィジェットを追加してください",
    upgradedBtn: "手順を見る",
    refresh: "タップで更新",
    weekdays: ["日","月","火","水","木","金","土"],
    weekdayPrefix: "",
    notif: {focusTitle: "ポモドーロ完了",focusBody: "時間です。タップして集中時間を記録しましょう",restTitle: "休憩終了",restBody: "次のポモドーロを始めましょう"},
  },
  'ko-KR': {
    title: "TimeFlow",
    minUnit: "분",
    mode: {focus: "집중",short: "짧은 휴식",long: "긴 휴식"},
    status: {idle: "준비",focusing: "집중 중",resting: "휴식 중",paused: "일시 정지"},
    play: {start: "시작",pause: "일시 정지",resume: "계속"},
    pomoTitle: {focus: "몰입 시간",short: "짧은 휴식",long: "긴 휴식"},
    endWord: "종료",
    endsAt: "{t} 종료",
    nthTomato: "{n}번째 뽀모도로",
    nthWithEnd: "{n}회 · {t} 종료",
    restDone: "{n}회 완료",
    todayFocus: "오늘의 집중",
    minuteUnit: "분",
    restTime: "휴식 시간",
    todayTrip: "오늘의 이동",
    timesCount: "{n}곳",
    checkinWord: "체크인",
    justChecked: "{t} 체크인",
    emptyTimeline: "오늘 체크인이 없습니다",
    emptyCtaSub: "눌러서 이동 기록",
    unnamed: "이름 없는 장소",
    openAppHint: "앱에서 위치 추가",
    needLocationPerm: "위치 권한 필요",
    openApp: "앱 열기",
    continuousCheckin: "연속 체크인",
    dayUnit: "일",
    todayFootprint: "오늘의 발자취",
    todayWord: "지금",
    checkedCount: "체크인 {n}",
    upgradedTitle: "위젯 업데이트",
    upgradedBody: "이 카드를 삭제하고 새 집중 또는 이동 위젯을 추가하세요",
    upgradedBtn: "방법 보기",
    refresh: "눌러서 새로고침",
    weekdays: ["일","월","화","수","목","금","토"],
    weekdayPrefix: "",
    notif: {focusTitle: "뽀모도로 완료",focusBody: "시간이 다 됐어요. 눌러서 집중 시간을 기록하세요.",restTitle: "휴식 종료",restBody: "다음 뽀모도로를 시작하세요."},
  },
  'de-DE': {
    title: "TimeFlow",
    minUnit: "Min.",
    mode: {focus: "Fokus",short: "Kurz",long: "Lang"},
    status: {idle: "Bereit",focusing: "Im Fokus",resting: "Pause",paused: "Pausiert"},
    play: {start: "Start",pause: "Pause",resume: "Weiter"},
    pomoTitle: {focus: "Konzentriert arbeiten",short: "Kurze Pause",long: "Lange Pause"},
    endWord: "Ende",
    endsAt: "Bis {t}",
    nthTomato: "Pomodoro {n}",
    nthWithEnd: "Nr. {n} · bis {t}",
    restDone: "{n} erledigt",
    todayFocus: "Fokus heute",
    minuteUnit: "Min.",
    restTime: "Pause",
    todayTrip: "Heute unterwegs",
    timesCount: "Stopps: {n}",
    checkinWord: "Einchecken",
    justChecked: "Erfasst um {t}",
    emptyTimeline: "Heute keine Stopps",
    emptyCtaSub: "Tippen zum Erfassen",
    unnamed: "Ort ohne Namen",
    openAppHint: "Ort in App ergänzen",
    needLocationPerm: "Standortzugriff nötig",
    openApp: "App öffnen",
    continuousCheckin: "Serie",
    dayUnit: "T.",
    todayFootprint: "Stationen",
    todayWord: "Jetzt",
    checkedCount: "Erfasst: {n}",
    upgradedTitle: "Neues Widget",
    upgradedBody: "Karte entfernen und neues Fokus- oder Routenwidget hinzufügen",
    upgradedBtn: "Anleitung",
    refresh: "Aktualisieren",
    weekdays: ["So","Mo","Di","Mi","Do","Fr","Sa"],
    weekdayPrefix: "",
    notif: {focusTitle: "Pomodoro beendet",focusBody: "Die Zeit ist um. Tippe, um die Fokuszeit zu speichern.",restTitle: "Pause vorbei",restBody: "Bereit für das nächste Pomodoro?"},
  },
  'fr-FR': {
    title: "TimeFlow",
    minUnit: "min",
    mode: {focus: "Focus",short: "Courte",long: "Longue"},
    status: {idle: "Prêt",focusing: "En cours",resting: "Repos",paused: "En pause"},
    play: {start: "Début",pause: "Pause",resume: "Reprendre"},
    pomoTitle: {focus: "Concentration",short: "Pause courte",long: "Pause longue"},
    endWord: "Fin",
    endsAt: "Fin à {t}",
    nthTomato: "Pomodoro n° {n}",
    nthWithEnd: "N° {n} · fin à {t}",
    restDone: "Terminés : {n}",
    todayFocus: "Focus du jour",
    minuteUnit: "min",
    restTime: "Pause",
    todayTrip: "Trajet du jour",
    timesCount: "Arrêts : {n}",
    checkinWord: "Pointer",
    justChecked: "Pointé à {t}",
    emptyTimeline: "Aucun arrêt ce jour",
    emptyCtaSub: "Touchez pour pointer",
    unnamed: "Lieu sans nom",
    openAppHint: "Précisez le lieu dans l’appli",
    needLocationPerm: "Localisation requise",
    openApp: "Ouvrir",
    continuousCheckin: "Série",
    dayUnit: "j",
    todayFootprint: "Arrêts",
    todayWord: "Actuel",
    checkedCount: "Pointages : {n}",
    upgradedTitle: "Nouveau widget",
    upgradedBody: "Retirez cette carte et ajoutez le nouveau widget Focus ou Trajet",
    upgradedBtn: "Voir l’aide",
    refresh: "Actualiser",
    weekdays: ["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"],
    weekdayPrefix: "",
    notif: {focusTitle: "Pomodoro terminé",focusBody: "Temps écoulé. Touchez pour enregistrer la séance.",restTitle: "Fin de la pause",restBody: "Prêt pour le prochain pomodoro ?"},
  },
  'es-ES': {
    title: "TimeFlow",
    minUnit: "min",
    mode: {focus: "Enfoque",short: "Corta",long: "Larga"},
    status: {idle: "Listo",focusing: "En curso",resting: "Descanso",paused: "En pausa"},
    play: {start: "Iniciar",pause: "Pausar",resume: "Seguir"},
    pomoTitle: {focus: "Concentración",short: "Pausa corta",long: "Pausa larga"},
    endWord: "Fin",
    endsAt: "Fin a las {t}",
    nthTomato: "Pomodoro {n}",
    nthWithEnd: "N.º {n} · fin {t}",
    restDone: "Completados: {n}",
    todayFocus: "Enfoque de hoy",
    minuteUnit: "min",
    restTime: "Descanso",
    todayTrip: "Ruta de hoy",
    timesCount: "Paradas: {n}",
    checkinWord: "Registrar",
    justChecked: "Registro: {t}",
    emptyTimeline: "Hoy no hay paradas",
    emptyCtaSub: "Toca para registrar",
    unnamed: "Lugar sin nombre",
    openAppHint: "Completa el lugar en la app",
    needLocationPerm: "Permite la ubicación",
    openApp: "Abrir",
    continuousCheckin: "Racha",
    dayUnit: "d",
    todayFootprint: "Paradas",
    todayWord: "Ahora",
    checkedCount: "Registros: {n}",
    upgradedTitle: "Widget actualizado",
    upgradedBody: "Quita esta tarjeta y añade el nuevo widget de enfoque o ruta",
    upgradedBtn: "Ver cómo",
    refresh: "Actualizar",
    weekdays: ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"],
    weekdayPrefix: "",
    notif: {focusTitle: "Pomodoro completado",focusBody: "Se acabó el tiempo. Toca para registrar la sesión.",restTitle: "Fin del descanso",restBody: "¿Empezamos el siguiente pomodoro?"},
  },
  'pt-BR': {
    title: "TimeFlow",
    minUnit: "min",
    mode: {focus: "Foco",short: "Curta",long: "Longa"},
    status: {idle: "Pronto",focusing: "Em foco",resting: "Descanso",paused: "Pausado"},
    play: {start: "Iniciar",pause: "Pausar",resume: "Retomar"},
    pomoTitle: {focus: "Foco profundo",short: "Pausa curta",long: "Pausa longa"},
    endWord: "Fim",
    endsAt: "Até {t}",
    nthTomato: "Pomodoro {n}",
    nthWithEnd: "Nº {n} · até {t}",
    restDone: "Concluídos: {n}",
    todayFocus: "Foco de hoje",
    minuteUnit: "min",
    restTime: "Descanso",
    todayTrip: "Trajeto de hoje",
    timesCount: "Paradas: {n}",
    checkinWord: "Registrar",
    justChecked: "Registro: {t}",
    emptyTimeline: "Sem paradas hoje",
    emptyCtaSub: "Toque para registrar",
    unnamed: "Local sem nome",
    openAppHint: "Ajuste o local no app",
    needLocationPerm: "Permita a localização",
    openApp: "Abrir app",
    continuousCheckin: "Sequência",
    dayUnit: "d",
    todayFootprint: "Paradas",
    todayWord: "Agora",
    checkedCount: "Registros: {n}",
    upgradedTitle: "Widget atualizado",
    upgradedBody: "Remova este cartão e adicione o novo widget de foco ou trajeto",
    upgradedBtn: "Saiba como",
    refresh: "Atualizar",
    weekdays: ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"],
    weekdayPrefix: "",
    notif: {focusTitle: "Pomodoro concluído",focusBody: "O tempo acabou. Toque para registrar a sessão.",restTitle: "Fim da pausa",restBody: "Vamos começar o próximo pomodoro?"},
  },
  zh: {
    title: 'TimeFlow',
    minUnit: '分',
    // 番茄专注
    mode: { focus: '专注', short: '短休', long: '长休' },
    status: { idle: '待开始', focusing: '专注中', resting: '休息中', paused: '已暂停' },
    play: { start: '开始', pause: '暂停', resume: '继续' },
    pomoTitle: { focus: '深度工作', short: '小憩一下', long: '好好休息' },
    endWord: '结束',
    endsAt: '{t} 结束',
    nthTomato: '第 {n} 个番茄',
    nthWithEnd: '第 {n} 个 · {t} 结束',
    restDone: '已完成 {n} 个',
    todayFocus: '今日专注',
    minuteUnit: '分钟',
    restTime: '休息时间',
    // 行程打卡
    todayTrip: '今日行程',
    timesCount: '{n} 次',
    checkinWord: '打卡',
    justChecked: '已打卡 {t}',
    emptyTimeline: '今天还没有打卡记录',
    emptyCtaSub: '轻触记录今日行程',
    unnamed: '未命名地点',
    openAppHint: '打开 App 完善位置',
    needLocationPerm: '需要位置权限',
    openApp: '打开 App',
    continuousCheckin: '连续打卡',
    dayUnit: '天',
    todayFootprint: '今日足迹',
    todayWord: '今',
    checkedCount: '已打卡 {n}',
    // 旧组件过渡卡
    upgradedTitle: '小组件已升级',
    upgradedBody: '请移除本卡片，重新添加新版「番茄专注 / 行程打卡」小组件',
    upgradedBtn: '查看说明',
    // 错误态
    refresh: '点击刷新',
    // 结束通知（headless 排期用，与 notifications.js 默认文案一致）
    notif: {
      focusTitle: '收获一颗番茄',
      focusBody: '番茄钟时间到了，快来查看你的收获吧',
      restTitle: '休息结束',
      restBody: '休息好了，开始下一个番茄吧',
    },
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    weekdayPrefix: '周',
  },
  en: {
    title: 'TimeFlow',
    minUnit: 'm',
    mode: { focus: 'Focus', short: 'Short', long: 'Long' },
    status: { idle: 'Ready', focusing: 'Focusing', resting: 'Resting', paused: 'Paused' },
    play: { start: 'Start', pause: 'Pause', resume: 'Resume' },
    pomoTitle: { focus: 'Deep Work', short: 'Short Break', long: 'Long Break' },
    endWord: 'end',
    endsAt: 'Ends {t}',
    nthTomato: 'Pomodoro #{n}',
    nthWithEnd: '#{n} · ends {t}',
    restDone: '{n} done',
    todayFocus: "Today's Focus",
    minuteUnit: 'min',
    restTime: 'Break Time',
    todayTrip: "Today's Trip",
    timesCount: '{n} stops',
    checkinWord: 'Check In',
    justChecked: 'Checked {t}',
    emptyTimeline: 'No check-ins yet today',
    emptyCtaSub: 'Tap to record your trip',
    unnamed: 'Unnamed place',
    openAppHint: 'Open app to refine location',
    needLocationPerm: 'Location permission needed',
    openApp: 'Open App',
    continuousCheckin: 'Daily Streak',
    dayUnit: 'd',
    todayFootprint: 'Footprints',
    todayWord: 'Now',
    checkedCount: 'Checked {n}',
    upgradedTitle: 'Widget upgraded',
    upgradedBody: 'Remove this card and add the new Pomodoro / Trip widgets',
    upgradedBtn: 'Learn how',
    refresh: 'Tap to refresh',
    notif: {
      focusTitle: 'Pomodoro complete',
      focusBody: 'Time is up — open TimeFlow to harvest your focus session',
      restTitle: 'Break is over',
      restBody: 'Ready? Start your next pomodoro',
    },
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    weekdayPrefix: '',
  },
};

// 结束通知文案（按模式取），供 headless 排期通知使用
export function makeNotifTexts(strings, mode) {
  const n = (strings && strings.notif) || {};
  return mode === 'focus'
    ? { title: n.focusTitle, body: n.focusBody }
    : { title: n.restTitle, body: n.restBody };
}

export async function getWidgetLang() {
  try {
    const saved = await AsyncStorage.getItem(LANG_KEY);
    return languages.includes(saved) ? saved : systemLang();
  } catch (e) {
    return systemLang();
  }
}

function isDarkMode(mode, systemScheme) {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemScheme === 'dark';
}

// 主题：timeflow_theme（system/light/dark）→ 深色布尔。
// widget 无法实时跟随系统切换，取渲染时刻的系统深浅色（Appearance，headless 可用）。
export async function getWidgetTheme() {
  let mode = 'system';
  try {
    const saved = await AsyncStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') mode = saved;
  } catch (e) {
    /* 默认 system */
  }
  let systemScheme = 'light';
  try {
    const { Appearance } = require('react-native');
    systemScheme = Appearance?.getColorScheme?.() ?? 'light';
  } catch (e) {
    /* 默认 light */
  }
  return { isDark: isDarkMode(mode, systemScheme) };
}

// 周几短标签：zh → 周三；en → Wed
export function fmtWeekday(strings, ts) {
  const d = new Date(ts).getDay();
  const w = (strings.weekdays || [])[d] || '';
  return `${strings.weekdayPrefix || ''}${w}`;
}

export function makeStrings(lang) {
  return STRINGS[lang] || STRINGS.zh;
}
