import { isUnnamedFocus } from '../utils/focusRules';
import { summarizeFocus } from '../utils/analytics';
import { useIsFocused } from '@react-navigation/native';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  AppState,
  Platform,
  BackHandler,
} from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import {
  useSharedValue,
  runOnJS,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { motion } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { formatDuration } from '../utils/stats';
import {
  getCategoryMeta,
  normalizeCategory,
} from '../utils/focusCategories';
import { getFocusHistory } from '../storage/store';
import FocusHistoryModal from './FocusHistoryModal';
import { Btn, Dialog, Field } from './Controls';
import AbandonActionModal from './AbandonActionModal';
import { useToast } from './Feedback';
import AmbientPicker, { AMBIENT_OPTIONS } from './pomodoro/AmbientPicker';
import FocusIdleView from './pomodoro/FocusIdleView';
import FocusRunningView from './pomodoro/FocusRunningView';
import FocusHarvestView from './pomodoro/FocusHarvestView';
import FocusRestView from './pomodoro/FocusRestView';
import { FOCUS_AMBIENT_KEY, FOCUS_FEEDBACK_KEY } from '../storage/preferenceKeys';
// UI/动画不动，只把计时真值从组件内 refs 换成 engine 派生（deriveDisplay）。
import {
  FOCUS_DEFAULT_MIN as DEFAULT_DURATION_MIN,
  FOCUS_MIN_LIMIT as MIN_MIN,
  FOCUS_MAX_LIMIT as MAX_MIN,
  createState,
  start as startTimer,
  pause as enginePause,
  reset as engineReset,
  switchMode as engineSwitchMode,
  setFocusMin as engineSetFocusMin,
  nextModeAfterEnd,
  SHORT_MS,
  LONG_MS,
  deriveDisplay,
  ackHarvest,
  addExtraMinutes,
  durationMs,
  MAX_PENDING_HARVESTS,
} from '../pomodoro/engine';
import { loadState, saveState } from '../pomodoro/stateStore';
import { reconcileEndNotification, settleAndPersist } from '../pomodoro/settle';
import {
  ensureNotificationSetup,
  schedulePauseReminder,
  cancelPauseReminder,
} from '../pomodoro/notifications';

// 时长与手势参数
const STEP_MIN = 5;
const STEP_PX = 10;
const STORAGE_KEY_PERM_WARN_DATE = 'timeflow_perm_warn_date';
const STORAGE_KEY_LAST_DURATION = 'timeflow_last_focus_duration';
const STORAGE_KEY_LAST_GOAL = 'timeflow_last_focus_goal';
const REST_DURATION_MIN = 5;
const REST_DURATION_SEC = REST_DURATION_MIN * 60;
const STORAGE_KEY_RECENT_GOALS = '@timeflow_recent_pomodoro_goals';
const MAX_RECENT_GOALS = 3;
// 休息时长统一由引擎常量派生，避免文案与逻辑漂移
const SHORT_REST_MIN = SHORT_MS / 60000;
const LONG_REST_MIN = LONG_MS / 60000;

const formatOrdinal = (num, currentLang) => {
  if (currentLang !== 'en') return String(num);
  const s = ['th', 'st', 'nd', 'rd'];
  const v = num % 100;
  return num + (s[(v - 20) % 10] || s[v] || s[0]);
};

const AMBIENT_SOUND_FILES = {
  rain: require('../../assets/sounds/rain.mp3'),
  forest: require('../../assets/sounds/forest.mp3'),
  ocean: require('../../assets/sounds/ocean.mp3'),
  fire: require('../../assets/sounds/fire.mp3'),
  cafe: require('../../assets/sounds/cafe.mp3'),
  train: require('../../assets/sounds/train.mp3'),
  stream: require('../../assets/sounds/stream.mp3'),
};

const STORAGE_KEY_LAST_CATEGORY = 'timeflow_last_focus_category';

const hapticImpact = (style) => {
  try {
    Haptics.impactAsync(style).catch(() => {});
  } catch (e) {}
};

const hapticNotify = (type) => {
  try {
    Haptics.notificationAsync(type).catch(() => {});
  } catch (e) {}
};

const formatTime = (secs) => {
  const m = Math.floor(secs / 60);
  const s = Math.max(0, Math.floor(secs % 60));
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

// 随机部分仅在新建会话时生成，暂停、恢复及重试共用已持久化的 ID。
function engineStart(state, now) {
  return startTimer(state, now, state.sessionId || `focus-${now}-${Math.random().toString(36).slice(2, 12)}`);
}

export default function PomodoroTimer({
  onSaveFocus,
  todayFocusRecords = [],
  onUpdateFocusSession,
  onDeleteFocusSession,
  historyRevision,
  tip,
  header,
  topInset = 0,
  dateLabel,
  themeAction,
}) {
  const { colors, reduced: reduceMotion, setImmersive } = useTheme();
  const insets = useSafeAreaInsets();
  const { t, lang } = useI18n();

  const [phase, setPhase] = useState('idle');

  // 基础计时状态
  const currentMinShared = useSharedValue(DEFAULT_DURATION_MIN);
  const durationChosen = useRef(false);
  const [durationMin, setDurationMin] = useState(DEFAULT_DURATION_MIN);
  const [timeLeftSec, setTimeLeftSec] = useState(DEFAULT_DURATION_MIN * 60);
  const [category, setCategory] = useState('study'); // 首次使用默认「学习」
  const [goalName, setGoalName] = useState('');
  const [isEditingGoalInRun, setIsEditingGoalInRun] = useState(false);
  const [runGoalDraft, setRunGoalDraft] = useState('');
  const [ambient, setAmbient] = useState('none');
  const ambientChosen = useRef(false);
  const [recentGoals, setRecentGoals] = useState([]);
  const recentGoalsRef = useRef([]);

  const [isSavingRecord, setIsSavingRecord] = useState(false);

  const engineRef = useRef(null);
  const harvestedRef = useRef(null); // 收获页待手动保存的已结束 focus 会话
  const categoryRef = useRef('study');
  const categoryChosen = useRef(false);
  const savingRef = useRef(false);
  const startPersistPromiseRef = useRef(null);
  const phaseRef = useRef('idle');

  const setPhaseAndRef = useCallback((next) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // Ambient sound refs
  const soundRef = useRef(null);
  const playReqIdRef = useRef(0);

  const { show: showToast, node: toastNode } = useToast();

  // P1-1: 放弃弹层与部分收获状态
  const [showAbandonModal, setShowAbandonModal] = useState(false);
  const [isPartialHarvest, setIsPartialHarvest] = useState(false);

  const [undoCountdown, setUndoCountdown] = useState(0);
  const undoTimerRef = useRef(null);

  // P1-3: 权限铺垫弹窗与被拒轻提示
  const [showPermDialog, setShowPermDialog] = useState(false);
  const [permDeniedBanner, setPermDeniedBanner] = useState(false);
  const permBannerTimerRef = useRef(null);

  // 休息倒计时
  const [restTimeLeftSec, setRestTimeLeftSec] = useState(REST_DURATION_SEC);
  const pauseNotifIdRef = useRef(null);
  const feedbackTypeRef = useRef('sound');

  // 模态弹窗
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const restDoneHandlingRef = useRef(false);

  const focused = useIsFocused();
  const [focusHistory, setFocusHistory] = useState(null);
  useEffect(() => {
    if (!focused || !showHistoryModal) {
      setFocusHistory(null);
      return;
    }
    let cancelled = false;
    getFocusHistory().then(rows => {
      if (!cancelled) setFocusHistory(rows);
    }).catch(() => {
      if (cancelled) return;
      setShowHistoryModal(false);
      showToast(t('home.failBody'));
    });
    return () => { cancelled = true; };
  }, [focused, showHistoryModal, historyRevision, showToast, t]);

  const todaySummary = useMemo(() => summarizeFocus(todayFocusRecords), [todayFocusRecords]);

  const selectedCategoryMeta = useMemo(
    () => getCategoryMeta(category, t),
    [category, t]
  );

  const fullDurationMs = engineRef.current ? durationMs(engineRef.current) : durationMin * 60 * 1000;
  const totalSecForCalc = Math.max(1, Math.round(fullDurationMs / 1000));
  useEffect(() => {
    setImmersive(focused && (phase === 'running' || phase === 'paused'));
    return () => setImmersive(false);
  }, [focused, phase, setImmersive]);

  const handleSelectCategory = useCallback((catKey) => {
    setCategory(catKey);
    categoryRef.current = catKey;
    categoryChosen.current = true;
    AsyncStorage.setItem(STORAGE_KEY_LAST_CATEGORY, catKey).catch(() => {});
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  // ==================== Effects ====================

  useEffect(() => {
    Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: true,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});

    return () => {
      stopAmbientSound();
    };
  }, []);

  // 只有用户主动选择才写偏好，初始默认值不能覆盖恢复中的会话。
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY_LAST_CATEGORY).then(last => {
      if (!active || categoryChosen.current || phaseRef.current !== 'idle') return;
      const key = normalizeCategory(last) || 'study';
      setCategory(key);
      categoryRef.current = key;
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // 恢复上次使用的背景声音偏好（静默继承，无需在待开始卡片上重复选择）
  useEffect(() => {
    (async () => {
      try {
        const last = await AsyncStorage.getItem(FOCUS_AMBIENT_KEY);
        if (!ambientChosen.current && last && AMBIENT_OPTIONS.some((a) => a.key === last)) {
          setAmbient(last);
        }
        const lastDur = await AsyncStorage.getItem(STORAGE_KEY_LAST_DURATION);
        if (lastDur && !durationChosen.current && phaseRef.current === 'idle') {
          const val = parseInt(lastDur, 10);
          if (!isNaN(val) && val >= MIN_MIN && val <= MAX_MIN) {
            setDurationMin(val);
            setTimeLeftSec(val * 60);
            currentMinShared.value = val;
          }
        }
        const lastGoal = await AsyncStorage.getItem(STORAGE_KEY_LAST_GOAL);
        if (lastGoal && typeof lastGoal === 'string' && phaseRef.current === 'idle') {
          setGoalName(lastGoal);
        }
      } catch (e) {}
    })();
  }, [currentMinShared]);

  useEffect(() => {
    ensureNotificationSetup(); // handler + Android channel（结束通知唯一封装，仅配置通道不弹窗）
  }, []);

  // 首次挂载同步（修复旧版「首挂载不恢复」缺口）：补结算 + 通知对账 + UI 相位恢复。
  useEffect(() => {
    syncEngineToUiRef.current?.();
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(FOCUS_FEEDBACK_KEY).then((v) => {
      if (v === 'sound' || v === 'vibrate' || v === 'silent') {
        feedbackTypeRef.current = v;
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
      if (permBannerTimerRef.current) clearTimeout(permBannerTimerRef.current);
      permBannerTimerRef.current = null;
    };
  }, []);

  const syncEngineToUiRef = useRef(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'active') {
        await syncEngineToUiRef.current?.();
      }
    });
    return () => sub?.remove?.();
  }, []);

  // 计时器主循环
  useEffect(() => {
    if (phase !== 'running' && phase !== 'rest') return;
    const timer = setInterval(() => {
      const st = engineRef.current;
      if (!st) return;
      const d = deriveDisplay(st, Date.now());
      if (phase === 'rest') {
        setRestTimeLeftSec(d.remainingSec);
        if (d.ended || d.remainingSec <= 0) {
          handleRestDone();
        }
        return;
      }
      setTimeLeftSec(Math.max(0, d.remainingSec));
      if (d.ended || d.remainingSec <= 0) {
        handleTimerDone();
      }
    }, 250);

    return () => clearInterval(timer);
  }, [phase, durationMin]);

  // 加载最近使用的任务名（最多 3 个，去重，最新排前）
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY_RECENT_GOALS);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            const filtered = list.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_RECENT_GOALS);
            recentGoalsRef.current = filtered;
            setRecentGoals(filtered);
          }
        }
      } catch (e) {}
    })();
  }, []);

  const addRecentGoal = useCallback(async (name) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    if (isUnnamedFocus(trimmed)) return;

    // 以 ref 为单一真值计算并落盘，不在 setState updater 内执行副作用
    const nextList = [trimmed, ...recentGoalsRef.current.filter((item) => item !== trimmed)].slice(
      0,
      MAX_RECENT_GOALS
    );
    recentGoalsRef.current = nextList;
    setRecentGoals(nextList);
    try {
      await AsyncStorage.setItem(STORAGE_KEY_RECENT_GOALS, JSON.stringify(nextList));
    } catch (e) {}
  }, [t]);

  // ==================== Core Timer Logic ====================

  // 读取并缓存 engine 状态（stateStore 内部含 v1 旧 key 一次性迁移，复制不删除）
  const ensureEngine = useCallback(async () => {
    if (engineRef.current) return engineRef.current;
    const now = Date.now();
    let loaded = null;
    try {
      loaded = await loadState(now);
    } catch (e) {}
    engineRef.current = loaded || createState({ now, focusMin: durationMin });
    return engineRef.current;
  }, [durationMin]);

  // 空闲态调时长 → 防抖写入 engine.focusMin
  useEffect(() => {
    if (!durationChosen.current || phase !== 'idle') return undefined;
    const id = setTimeout(async () => {
      try {
        const st = await ensureEngine();
        if (phaseRef.current === 'idle' && !st.running && st.mode === 'focus' && st.focusMin !== durationMin) {
          const next = engineSetFocusMin(st, durationMin);
          engineRef.current = next;
          await saveState(next);
        }
      } catch (e) {}
    }, 400);
    return () => clearTimeout(id);
  }, [durationMin, phase, ensureEngine]);

  const endNotificationTexts = useCallback((mode) => (
    mode === 'focus'
      ? {
          title: t('pomodoro.harvestTitle'),
          body: t('pomodoro.doneBody'),
        }
      : {
          title: t('pomodoro.restEndTitle'),
          body: t('pomodoro.restEndBody'),
        }
  ), [t]);

  const persistEngine = useCallback(async (next, prev = null) => {
    let saved = next;
    try {
      const committed = await saveState(next);
      saved = await reconcileEndNotification(committed, endNotificationTexts(committed.mode), prev);
    } catch (e) {}
    engineRef.current = saved;
    return saved;
  }, [endNotificationTexts]);

  const showPendingHarvest = useCallback(harvest => {
    harvestedRef.current = harvest;
    const key = normalizeCategory(harvest.category) || categoryRef.current;
    categoryRef.current = key;
    setCategory(key);
    setGoalName(isUnnamedFocus(harvest.goalName) ? '' : harvest.goalName);
    setIsPartialHarvest(!!harvest.partial);
    setTimeLeftSec(0);
    setPhaseAndRef('done');
  }, [setPhaseAndRef]);

  // 统一同步（首次挂载 / AppState 回前台共用）：
  const syncEngineToUi = useCallback(async () => {
    let state = await ensureEngine();
    try {
      const settled = await settleAndPersist(Date.now()); // 含惰性结算 + CAS 防双写
      state = await reconcileEndNotification(settled.state, endNotificationTexts(settled.state.mode));
      engineRef.current = state;
    } catch (e) { /* 用内存态兜底 */ }

    const now = Date.now();
    const d = deriveDisplay(state, now);
    const hasPending = (state.pendingHarvests || []).length > 0;

    // 有活动/暂停会话：恢复用户偏好上下文（idle 时不动，避免覆盖用户在页面上的选择）
    if (d.running || d.status === 'paused') {
      durationChosen.current = false;
      if (state.focusMin && state.focusMin !== durationMin) {
        setDurationMin(state.focusMin);
        currentMinShared.value = state.focusMin;
      }
      if (state.category && d.mode === 'focus') {
        categoryRef.current = state.category;
        setCategory(state.category);
      }
      setGoalName(isUnnamedFocus(state.goalName) ? '' : state.goalName);
      if (!ambientChosen.current && state.ambient) setAmbient(state.ambient);
    }

    if (hasPending && phaseRef.current !== 'done') {
      // 补显收获页；手动保存才落库
      showPendingHarvest(state.pendingHarvests[0]);
      return;
    }
    if (d.running && d.mode === 'focus') {
      setTimeLeftSec(d.remainingSec);
      setPhaseAndRef('running');
    } else if (d.running) {
      setRestTimeLeftSec(d.remainingSec);
      setPhaseAndRef('rest');
    } else if (d.status === 'paused') {
      setTimeLeftSec(d.remainingSec);
      setPhaseAndRef('paused');
    } else if (phaseRef.current !== 'done') {
      // idle：不覆盖收获页（收获页由保存/关闭流程退出）
      setPhaseAndRef('idle');
    }
  }, [ensureEngine, endNotificationTexts, durationMin, showPendingHarvest]);

  syncEngineToUiRef.current = syncEngineToUi;

  const playAmbientSound = useCallback(async (key) => {
    const reqId = ++playReqIdRef.current;

    if (soundRef.current) {
      const prev = soundRef.current;
      soundRef.current = null;
      try {
        await prev.stopAsync();
        await prev.unloadAsync();
      } catch (e) {}
    }

    if (key === 'none' || !AMBIENT_SOUND_FILES[key]) return;

    try {
      const { sound } = await Audio.Sound.createAsync(
        AMBIENT_SOUND_FILES[key],
        {
          shouldPlay: true,
          isLooping: true,
          volume: 0.7,
        }
      );
      if (reqId !== playReqIdRef.current) {
        await sound.stopAsync().catch(() => {});
        await sound.unloadAsync().catch(() => {});
        return;
      }
      soundRef.current = sound;
      await sound.playAsync();
    } catch (err) {}
  }, []);

  const stopAmbientSound = useCallback(async () => {
    playReqIdRef.current++;
    if (soundRef.current) {
      const cur = soundRef.current;
      soundRef.current = null;
      try {
        await cur.stopAsync();
        await cur.unloadAsync();
      } catch (e) {}
    }
  }, []);

  const pauseAmbientSound = useCallback(async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.pauseAsync();
      } catch (e) {}
    }
  }, []);

  const resumeAmbientSound = useCallback(async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.playAsync();
      } catch (e) {}
    } else if (ambient !== 'none') {
      await playAmbientSound(ambient);
    }
  }, [ambient, playAmbientSound]);

  const startUndoTimer = useCallback(() => {
    if (undoTimerRef.current) return;
    let count = 5;
    undoTimerRef.current = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        clearInterval(undoTimerRef.current);
        undoTimerRef.current = null;
        setUndoCountdown(0);
      } else {
        setUndoCountdown(count);
      }
    }, 1000);
  }, []);

  const handleUndoStart = async () => {
    if (undoTimerRef.current) {
      clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoCountdown(0);
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    if (startPersistPromiseRef.current) {
      try {
        await startPersistPromiseRef.current;
      } catch (e) {}
    }
    await stopAmbientSound();
    await resetToIdle(false);
  };

  const checkPermStatusOnRun = useCallback(async () => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    try {
      const { status } = await Notifications.getPermissionsAsync();
      if (status === 'denied') {
        const today = new Date().toISOString().slice(0, 10);
        const lastWarn = await AsyncStorage.getItem(STORAGE_KEY_PERM_WARN_DATE);
        if (lastWarn !== today) {
          setPermDeniedBanner(true);
          if (permBannerTimerRef.current) clearTimeout(permBannerTimerRef.current);
          permBannerTimerRef.current = setTimeout(() => setPermDeniedBanner(false), 3000);
          permBannerTimerRef.current?.unref?.();
          await AsyncStorage.setItem(STORAGE_KEY_PERM_WARN_DATE, today);
        }
      } else {
        setPermDeniedBanner(false);
      }
    } catch (e) {}
  }, []);

  const executeStartFocus = useCallback(async () => {
    let st = await ensureEngine();
    if (st && (st.pendingHarvests || []).length >= MAX_PENDING_HARVESTS) {
      showToast(t('pomodoro.pendingLimitDesc'));
      showPendingHarvest(st.pendingHarvests[0]);
      return;
    }

    hapticImpact(Haptics.ImpactFeedbackStyle.Heavy);
    const now = Date.now();
    const totalSec = durationMin * 60;
    const resolvedGoal = goalName.trim() || t('home.unnamedFocus');
    if (goalName.trim()) {
      AsyncStorage.setItem(STORAGE_KEY_LAST_GOAL, goalName.trim()).catch(() => {});
    }

    const prev = st;
    // 空闲开始：强制回 focus 满时长新会话；本次上下文写入 state（收获页补显需要）
    if (st.mode !== 'focus' || st.running) st = engineSwitchMode(st, 'focus', now);
    st = engineSetFocusMin(st, durationMin);
    st = {
      ...st,
      category: categoryRef.current || 'study',
      goalName: resolvedGoal,
      ambient,
      sessionId: null,
      startTs: null,
    };
    st = engineStart(st, now);
    engineRef.current = st;

    setIsPartialHarvest(false);
    setTimeLeftSec(totalSec);
    setPhaseAndRef('running');

    if (undoTimerRef.current) clearInterval(undoTimerRef.current);
    undoTimerRef.current = null;
    setUndoCountdown(5);
    checkPermStatusOnRun();

    const persistPromise = persistEngine(st, prev);
    startPersistPromiseRef.current = persistPromise;
    await persistPromise; // 落盘 + 排期结束通知
    if (ambient !== 'none') {
      await playAmbientSound(ambient);
    }
  }, [durationMin, goalName, t, ambient, ensureEngine, persistEngine, playAmbientSound, checkPermStatusOnRun, showPendingHarvest, showToast]);

  const handleStartPress = useCallback(async () => {
    if (Platform.OS === 'android' || Platform.OS === 'ios') {
      try {
        const { status } = await Notifications.getPermissionsAsync();
        if (status === 'undetermined') {
          setShowPermDialog(true);
          return;
        }
      } catch (e) {}
    }
    executeStartFocus();
  }, [executeStartFocus]);

  const handleAllowPermAndStart = useCallback(async () => {
    setShowPermDialog(false);
    try {
      await Notifications.requestPermissionsAsync();
    } catch (e) {}
    executeStartFocus();
  }, [executeStartFocus]);

  const handleDismissPermAndStart = useCallback(() => {
    setShowPermDialog(false);
    executeStartFocus();
  }, [executeStartFocus]);

  const startFocus = handleStartPress;

  const clearPauseReminder = useCallback(() => {
    if (pauseNotifIdRef.current) {
      cancelPauseReminder(pauseNotifIdRef.current);
      pauseNotifIdRef.current = null;
    }
  }, []);

  // 前台计时到点：settle 推进状态机（completedToday++、模式循环、取消通知），
  // 会话进 pendingHarvests——收获页手动保存仍是 focus_sessions 唯一写入口径。
  const handleTimerDone = useCallback(async () => {
    if (phaseRef.current !== 'running') return;
    clearPauseReminder();
    setIsSavingRecord(true);
    setPhaseAndRef('done'); // 先切相位防 interval 重入
    setTimeLeftSec(0);
    if (feedbackTypeRef.current !== 'silent') {
      hapticNotify(Haptics.NotificationFeedbackType.Success);
    }
    await stopAmbientSound();
    let state = engineRef.current;
    let harvested = null;
    try {
      const settled = await settleAndPersist(Date.now());
      state = settled.state;
      harvested = settled.harvested;
      engineRef.current = state;
    } catch (e) {}
    const pending = harvested || (state && state.pendingHarvests || [])[0] || null;
    harvestedRef.current = pending;
    setIsSavingRecord(false);
    if (!pending) {
      // 异常兜底（结算失败/已被他处消费）：回待开始，不卡收获页
      setPhaseAndRef('idle');
      if (state) setTimeLeftSec(state.focusMin * 60);
    }
  }, [stopAmbientSound, clearPauseReminder]);

  // 休息到点：结算落盘（回 focus 待开始）
  const handleRestDone = useCallback(async () => {
    if (phaseRef.current !== 'rest') return;
    if (restDoneHandlingRef.current) return;
    try {
      restDoneHandlingRef.current = true;
      setPhaseAndRef('idle');
      if (feedbackTypeRef.current !== 'silent') {
        hapticNotify(Haptics.NotificationFeedbackType.Success);
      }
      const { state } = await settleAndPersist(Date.now());
      engineRef.current = state;
      setTimeLeftSec(state.focusMin * 60);
    } catch (e) {
      const st = engineRef.current;
      if (st) setTimeLeftSec(st.focusMin * 60);
    } finally {
      restDoneHandlingRef.current = false;
    }
  }, []);

  const pauseFocus = useCallback(async () => {
    if (phase !== 'running') return;
    const prev = engineRef.current;
    if (!prev) return;
    const now = Date.now();
    const next = enginePause(prev, now);
    setPhaseAndRef('paused');
    setTimeLeftSec(deriveDisplay(next, now).remainingSec);
    await pauseAmbientSound();
    await persistEngine(next, prev); // prev 携带 notifId：精确取消结束通知
    // P2-1: 调度 10 分钟暂停超时提醒
    clearPauseReminder();
    const notifId = await schedulePauseReminder(10);
    pauseNotifIdRef.current = notifId;
  }, [phase, pauseAmbientSound, persistEngine, clearPauseReminder]);

  const resumeFocus = useCallback(async () => {
    if (phase !== 'paused') return;
    clearPauseReminder();
    const prev = engineRef.current;
    if (!prev) return;
    const now = Date.now();
    const next = engineStart(prev, now); // start = resume：按 remainingMs 重算 endAt
    setPhaseAndRef('running');
    setTimeLeftSec(deriveDisplay(next, now).remainingSec);
    await resumeAmbientSound();
    await persistEngine(next, prev); // 重新排期结束通知
  }, [phase, resumeAmbientSound, persistEngine, clearPauseReminder]);

  // 放弃专注（弹出三选项底部弹层，支持提前结束并记入）
  const onAbandonPress = useCallback(() => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    setShowAbandonModal(true);
  }, []);

  const handleModalContinue = useCallback(() => {
    setShowAbandonModal(false);
  }, []);

  const handleModalAbandon = useCallback(async () => {
    setShowAbandonModal(false);
    clearPauseReminder();
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    await stopAmbientSound();
    const prev = engineRef.current;
    const now = Date.now();
    let next = engineReset(prev || createState({ now, focusMin: durationMin }), now);
    next = { ...next, goalName: '' };
    harvestedRef.current = null;
    setGoalName('');
    setPhaseAndRef('idle');
    setTimeLeftSec(next.focusMin * 60);
    engineRef.current = next;
    await persistEngine(next, prev); // 取消结束通知 + 落盘
  }, [stopAmbientSound, durationMin, persistEngine, clearPauseReminder]);

  const handleModalEarlyFinish = useCallback(async () => {
    setShowAbandonModal(false);
    clearPauseReminder();
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    await stopAmbientSound();
    const now = Date.now();
    const prev = engineRef.current;
    if ((prev?.pendingHarvests || []).length >= MAX_PENDING_HARVESTS) {
      showToast(t('pomodoro.pendingLimitDesc'));
      return;
    }
    const elapsedMs = prev ? Math.max(0, durationMs(prev) - deriveDisplay(prev, now).remainingMs) : 0;
    const focusedSec = Math.max(0, Math.round(elapsedMs / 1000));
    if (focusedSec < 60) return;

    setIsPartialHarvest(true);

    const partialHarvest = {
      sessionId: (prev && prev.sessionId) || `focus-${now}`,
      startTs: (prev && prev.startTs) || (now - focusedSec * 1000),
      endAt: now,
      durationSec: focusedSec,
      category: (prev && prev.category) || categoryRef.current || 'study',
      goalName: (prev && prev.goalName) || goalName.trim(),
      ambient: (prev && prev.ambient) || ambient,
      partial: true,
    };
    harvestedRef.current = partialHarvest;

    // 状态机切回短休待开始模式，取消旧排期，但不增加 completedToday！
    // N1: partialHarvest 写入 pendingHarvests 并落盘，确保返回键或杀进程不丢记录
    let next = engineReset(prev || createState({ now }), now);
    next = engineSwitchMode(next, 'short', now);
    next.remainingMs = SHORT_MS;
    next.pendingHarvests = [...(next.pendingHarvests || []), partialHarvest];
    engineRef.current = next;

    setPhaseAndRef('done');
    setTimeLeftSec(0);
    await persistEngine(next, prev);
  }, [durationMin, timeLeftSec, goalName, ambient, stopAmbientSound, persistEngine, clearPauseReminder]);

  const resetToIdle = useCallback(async (clearGoal = true) => {
    clearPauseReminder();
    const now = Date.now();
    const prev = engineRef.current || createState({ now, focusMin: durationMin });
    // 回 focus 待开始（休息/收获关闭后统一落点）；pendingHarvests 不动
    let next = engineReset(prev, now);
    if (next.mode !== 'focus') next = engineSwitchMode(next, 'focus', now);
    next = engineSetFocusMin(next, durationMin);
    if (clearGoal) {
      next = { ...next, goalName: '' };
      setGoalName('');
    } else {
      next = { ...next, goalName: goalName.trim() };
    }
    setPhaseAndRef('idle');
    setTimeLeftSec(next.focusMin * 60);
    setRestTimeLeftSec(REST_DURATION_SEC);
    setIsPartialHarvest(false);
    engineRef.current = next;
    await persistEngine(next, prev);
  }, [persistEngine, durationMin, clearPauseReminder, goalName]);

  // P2-2: 运行中 +5 分钟（上限 120 分钟）
  const handleAdd5MinInRun = useCallback(async () => {
    const prev = engineRef.current;
    if (!prev) return;
    const now = Date.now();
    const currentTotalMin = Math.round(durationMs(prev) / 60000);
    if (currentTotalMin >= MAX_MIN) {
      showToast(t('pomodoro.reachMaxDuration'));
      return;
    }
    const next = addExtraMinutes(prev, 5, now);
    if (next === prev) {
      showToast(t('pomodoro.reachMaxDuration'));
      return;
    }
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    engineRef.current = next;
    const display = deriveDisplay(next, now);
    setTimeLeftSec(display.remainingSec);
    await persistEngine(next, prev);
    showToast(t('pomodoro.added5MinSuccess'));
  }, [showToast, persistEngine, t]);

  const lastRestBackPressRef = useRef(0);
  useEffect(() => {
    if (!focused || Platform.OS !== 'android') return undefined;
    const onBackPress = () => {
      if (phase === 'done') {
        if (isSavingRecord || savingRef.current) return true;
        // 收获页返回：视为「稍后处理」，pendingHarvests 保持不动，回待开始，下次进入自动补显
        resetToIdle();
        return true;
      }
      if (phase === 'rest') {
        // 休息页返回：轻提示防误触，2 秒内再次按下才退出
        const now = Date.now();
        if (now - lastRestBackPressRef.current < 2000) {
          resetToIdle();
        } else {
          lastRestBackPressRef.current = now;
          showToast(t('pomodoro.pressAgainToSkipRest'));
        }
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub?.remove?.();
  }, [focused, phase, resetToIdle, showToast, t, isSavingRecord]);

  // 收获出队：用户确认（保存或计入）后即从 pendingHarvests 移除，防止重复补显。
  const ackCurrentHarvest = useCallback(async () => {
    const h = harvestedRef.current;
    harvestedRef.current = null;
    if (!h) return;
    const st = engineRef.current;
    if (!st || !(st.pendingHarvests || []).length) return;
    const next = ackHarvest(st, h.sessionId);
    if (next !== st) {
      engineRef.current = next;
      try {
        await saveState(next);
      } catch (e) {}
    }
  }, []);

  // 手动保存：focus_sessions 唯一写入口径不变（数据来自结算快照 harvested）
  const saveFocusRecord = useCallback(async () => {
    const h = harvestedRef.current;
    if (savingRef.current || !h || !onSaveFocus || !(h.durationSec > 0)) return false;
    savingRef.current = true;
    setIsSavingRecord(true);
    try {
      const currentGoal = h.goalName || goalName.trim();
      const ok = await onSaveFocus({
        sessionId: h.sessionId || `focus-${h.startTs || h.endAt}`,
        timestamp: h.endAt || h.startTs || Date.now(),
        duration: h.durationSec,
        goalName: currentGoal || t('home.unnamedFocus'),
        category: h.category || categoryRef.current || 'study',
        note: '',
        partial: !!h.partial,
      });
      if (ok === false) return false;
      if (currentGoal) addRecentGoal(currentGoal);
      await ackCurrentHarvest();
      return true;
    } catch {
      return false;
    } finally {
      savingRef.current = false;
      setIsSavingRecord(false);
    }
  }, [onSaveFocus, goalName, t, ackCurrentHarvest, addRecentGoal]);

  const saveDoneFocus = useCallback(async () => {
    const ok = await saveFocusRecord();
    if (ok) {
      await resetToIdle();
    }
  }, [saveFocusRecord, resetToIdle]);

  // 收获页「再来一个」：先幂等保存上一个番茄，沿用上一番茄分类、时长、任务名立即开始新番茄
  const startAnotherFocus = useCallback(async () => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Heavy);
    const ok = await saveFocusRecord();
    if (ok) {
      await executeStartFocus();
    }
  }, [saveFocusRecord, executeStartFocus]);

  // 收获页「再来 5 分钟」：保存上一个番茄，以 5 分钟直接开启新番茄（沿用当前分类与任务名，不篡改默认时长）
  const startAnother5MinFocus = useCallback(async () => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    if ((engineRef.current?.pendingHarvests || []).length >= MAX_PENDING_HARVESTS) {
      showToast(t('pomodoro.pendingLimitDesc'));
      return;
    }
    const ok = await saveFocusRecord();
    if (ok) {
      // 不篡改用户的全局 durationMin 偏好，仅单次设置 5 分钟 runMs
      setTimeLeftSec(5 * 60);
      const now = Date.now();
      const prev = engineRef.current;
      const base = prev || createState({ focusMin: durationMin, now });
      const currentGoal = goalName.trim() || t('home.unnamedFocus');
      const prepared = {
        ...base,
        mode: 'focus',
        category: categoryRef.current || category,
        goalName: currentGoal,
        ambient,
        extraMs: 0,
        runMs: 5 * 60 * 1000,
        sessionId: null,
        startTs: null,
        remainingMs: 5 * 60 * 1000,
      };
      const started = engineStart(prepared, now);
      if (started.blocked) {
        showToast(t('pomodoro.pendingLimitDesc'));
        return;
      }
      engineRef.current = started;
      setPhaseAndRef('running');
      const persistPromise = persistEngine(started, prev);
      startPersistPromiseRef.current = persistPromise;
      await persistPromise;
      if (ambient && ambient !== 'none') {
        playAmbientSound(ambient);
      }
    }
  }, [saveFocusRecord, category, goalName, ambient, t, persistEngine, playAmbientSound]);

  // 运行中轻触胶囊修改专注目标
  const openEditGoalInRun = useCallback(() => {
    setRunGoalDraft(goalName);
    setIsEditingGoalInRun(true);
  }, [goalName]);

  const saveGoalInRun = useCallback(async () => {
    const trimmed = runGoalDraft.trim();
    setGoalName(trimmed);
    setIsEditingGoalInRun(false);
    const resolved = trimmed || t('home.unnamedFocus');
    if (engineRef.current) {
      const next = { ...engineRef.current, goalName: resolved };
      engineRef.current = next;
      await persistEngine(next);
    }
  }, [runGoalDraft, t, persistEngine]);

  // 长/短休由引擎周期唯一决定：settle 后 mode 已是 short/long（LONG_REST_EVERY 控制）；
  // 仅当结算失败（mode 仍为 focus）时按 nextModeAfterEnd 预测，避免与引擎漂移
  const isLongRest = (() => {
    const st = engineRef.current;
    if (!st) return false;
    if (st.mode === 'long') return true;
    if (st.mode === 'short') return false;
    return nextModeAfterEnd(st) === 'long';
  })();

  // 计入并开始休息：引擎周期决定长/短休（第 1~3 个短休，第 4/8/12... 个长休）
  const startRest = useCallback(async () => {
    if (!await saveFocusRecord()) return;
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    const now = Date.now();
    const prev = engineRef.current || createState({ now });
    // settle 已把 mode 置为 short/long 时沿用；仍为 focus（结算失败）才切换，目标模式由引擎推导
    const base = prev.mode === 'focus' ? engineSwitchMode(prev, nextModeAfterEnd(prev), now) : prev;
    const next = engineStart(base, now);
    setRestTimeLeftSec(deriveDisplay(next, now).remainingSec);
    setPhaseAndRef('rest');
    await persistEngine(next, prev); // 排期休息结束通知
  }, [saveFocusRecord, persistEngine]);

  // ==================== react-native-gesture-handler 转盘拖动 ====================
  const dragStartMinShared = useSharedValue(DEFAULT_DURATION_MIN);

  const handleMinuteChangeWorklet = useCallback((nextMin) => {
    durationChosen.current = true;
    setDurationMin(nextMin);
    setTimeLeftSec(nextMin * 60);
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const rememberDuration = useCallback((mins) => {
    AsyncStorage.setItem(STORAGE_KEY_LAST_DURATION, String(mins)).catch(() => {});
  }, []);

  const panGesture = useMemo(() => {
    const gesture = Gesture.Pan();
    gesture.activateAfterLongPress(motion.dialHold);
    return gesture
      .activeOffsetY([-6, 6])
      .failOffsetX([-25, 25])
      .onBegin(() => {
        'worklet';
        dragStartMinShared.value = currentMinShared.value;
      })
      .onUpdate((e) => {
        'worklet';
        const deltaSteps = Math.round(-e.translationY / STEP_PX);
        const rawMin = dragStartMinShared.value + deltaSteps * STEP_MIN;
        let targetMin;
        if (rawMin <= 3) {
          targetMin = MIN_MIN;
        } else {
          targetMin = Math.max(5, Math.min(MAX_MIN, Math.round(rawMin / 5) * 5));
        }
        if (targetMin !== currentMinShared.value) {
          currentMinShared.value = targetMin;
          runOnJS(handleMinuteChangeWorklet)(targetMin);
        }
      })
      .onFinalize(() => {
        'worklet';
        if (dragStartMinShared.value !== currentMinShared.value) runOnJS(rememberDuration)(currentMinShared.value);
      });
  }, [handleMinuteChangeWorklet, rememberDuration]);

  const handleDurationPreset = (mins) => {
    durationChosen.current = true;
    currentMinShared.value = mins;
    setDurationMin(mins);
    setTimeLeftSec(mins * 60);
    rememberDuration(mins);
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleSelectAmbient = useCallback(async (key) => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    ambientChosen.current = true;
    setAmbient(key);
    AsyncStorage.setItem(FOCUS_AMBIENT_KEY, key).catch(() => {});
    if (phaseRef.current === 'idle') return;
    if (key === 'none' || phaseRef.current === 'paused') {
      await stopAmbientSound();
    } else {
      await playAmbientSound(key);
    }
  }, [playAmbientSound, stopAmbientSound]);

  const ambientPicker = <AmbientPicker value={ambient} onSelect={handleSelectAmbient} />;

  // ==================== 页面三：收获 (DONE) ====================
  if (phase === "done") {
    return (
      <>
        {header}
        <FocusHarvestView
          colors={colors}
          t={t}
          isPartialHarvest={isPartialHarvest}
          durationMin={durationMin}
          category={category}
          onChangeCategory={key => {
            if (harvestedRef.current) harvestedRef.current = { ...harvestedRef.current, category: key };
            handleSelectCategory(key);
          }}
          goalName={isUnnamedFocus(harvestedRef.current?.goalName) ? '' : harvestedRef.current.goalName}
          todayCount={todaySummary.completedPomodoros}
          harvestDurationSec={harvestedRef.current && harvestedRef.current.durationSec}
          isLongRest={isLongRest}
          longRestMin={LONG_REST_MIN}
          shortRestMin={SHORT_REST_MIN}
          selectedCategoryMeta={selectedCategoryMeta}
          isSavingRecord={isSavingRecord}
          onSaveAndRest={startRest}
          onSaveAndAnother={startAnotherFocus}
          onSaveAndAnother5Min={startAnother5MinFocus}
          onSaveOnly={saveDoneFocus}
        />
      </>
    );
  }

  // ==================== 页面四：休息中 (REST) ====================
  if (phase === "rest") {
    return (
      <FocusRestView
        totalSec={(isLongRest ? LONG_REST_MIN : SHORT_REST_MIN) * 60}
        colors={colors}
        t={t}
        insets={insets}
        restTimeLeftSec={restTimeLeftSec}
        formatTime={formatTime}
        isLongRest={isLongRest}
        reduceMotion={reduceMotion}
        onSkipRest={() => resetToIdle()}
      />
    );
  }

  // ==================== 页面二：专注中 (RUNNING / PAUSED) ====================
  if (phase === "running" || phase === "paused") {
    const elapsedSec = Math.max(
      0,
      Math.round(
        (engineRef.current
          ? durationMs(engineRef.current) - deriveDisplay(engineRef.current, Date.now()).remainingMs
          : 0) / 1000
      )
    );

    return (
      <View style={{ flex: 1, alignSelf: "stretch" }}>
        <FocusRunningView
          remainingRatio={timeLeftSec / totalSecForCalc}
          colors={colors}
          t={t}
          insets={insets}
          isPaused={phase === "paused"}
          timeLeftSec={timeLeftSec}
          formatTime={formatTime}
          undoCountdown={undoCountdown}
          onUndoLayout={startUndoTimer}
          onUndoStart={handleUndoStart}
          permDeniedBanner={permDeniedBanner}
          todayCountOrdinal={formatOrdinal(todaySummary.completedPomodoros + 1, lang)}
          selectedCategoryMeta={selectedCategoryMeta}
          goalName={goalName}
          onEditGoal={openEditGoalInRun}
          onAdd5Min={handleAdd5MinInRun}
          onAbandon={onAbandonPress}
          onTogglePause={phase === "paused" ? resumeFocus : pauseFocus}
          ambientPicker={ambientPicker}
          reduceMotion={reduceMotion}
        />

        {/* 运行中编辑专注目标 Modal */}
        <Dialog visible={focused && isEditingGoalInRun} onClose={() => setIsEditingGoalInRun(false)}>
          <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('home.renameFocusTitle')}</Text>
          <Field label={t('home.renameFocusTitle')} value={runGoalDraft} onChangeText={setRunGoalDraft}
            placeholder={t('pomodoro.notePlaceholder')} maxLength={30} autoFocus
            returnKeyType="done" onSubmitEditing={saveGoalInRun} />
          <View style={styles.goalActions}>
            <Btn variant="ghost" label={t('common.cancel')} onPress={() => setIsEditingGoalInRun(false)} />
            <Btn label={t('common.save')} onPress={saveGoalInRun} />
          </View>
        </Dialog>

        {/* 放弃专注三选项底部弹层 */}
        <AbandonActionModal
          visible={focused && showAbandonModal}
          onContinue={handleModalContinue}
          onEarlyFinish={handleModalEarlyFinish}
          onAbandon={handleModalAbandon}
          focusedSec={elapsedSec}
        />
      </View>
    );
  }

  // ==================== 页面一：待开始 (IDLE) ====================
  return (
    <View style={{ flex: 1, alignSelf: "stretch" }}>
      {header}
      <FocusIdleView
        topInset={topInset}
        dateLabel={dateLabel}
        themeAction={themeAction}
        ambientPicker={ambientPicker}
        tip={tip}
        colors={colors}
        t={t}
        durationMin={durationMin}
        onSelectDuration={handleDurationPreset}
        panGesture={panGesture}
        todayCount={todaySummary.completedPomodoros}
        todayDuration={todaySummary.totalDurationSec
          ? formatDuration(todaySummary.totalDurationSec, lang)
          : '0 ' + t('common.minutes')}
        category={category}
        onSelectCategory={handleSelectCategory}
        goalName={goalName}
        onChangeGoal={setGoalName}
        recentGoals={recentGoals}
        selectedCategoryMeta={selectedCategoryMeta}
        onStartFocus={startFocus}
        onOpenHistory={() => setShowHistoryModal(true)}
      />

      {/* 历史专注记录弹层 */}
      <FocusHistoryModal
        visible={focused && showHistoryModal && focusHistory !== null}
        onClose={() => setShowHistoryModal(false)}
        focusSessions={focusHistory ?? []}
        onUpdateFocusSession={onUpdateFocusSession}
        onDeleteFocusSession={onDeleteFocusSession}
      />

      {/* 通知权限铺垫对话框 */}
      <Dialog dismissOnBackdrop={false} visible={focused && showPermDialog} onClose={handleDismissPermAndStart}>
        <View style={styles.permDialogIconWrap}>
          <Ionicons name="notifications-outline" size={32} color={colors.primary} />
        </View>
        <Text style={[styles.permDialogTitle, { color: colors.textPrimary }]}>{t('pomodoro.permDialogTitle')}</Text>
        <Text style={[styles.permDialogDesc, { color: colors.textSecondary }]}>{t('pomodoro.permDialogDesc')}</Text>
        <Btn label={t('pomodoro.permAllow')} onPress={handleAllowPermAndStart} />
        <Btn variant="ghost" label={t('pomodoro.permLater')} onPress={handleDismissPermAndStart} />
      </Dialog>

      {toastNode}
    </View>
  );
}

const styles = StyleSheet.create({
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 14,
    textAlign: 'center',
  },
  goalActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  // 权限说明对话框
  permDialogIconWrap: {
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(59, 99, 251, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  permDialogTitle: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  permDialogDesc: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
});
