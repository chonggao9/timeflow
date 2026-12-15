import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  AppState,
  Platform,
  AccessibilityInfo,
  BackHandler,
  Animated,
  Easing as RNEasing,
  useWindowDimensions,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
} from 'react-native';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  runOnJS,
  Easing as ReanimatedEasing,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Ellipse, Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { formatDuration } from '../utils/stats';
import {
  FOCUS_CATEGORIES,
  getCategoryMeta,
  normalizeCategory,
} from '../utils/focusCategories';
import FocusHistoryModal from './FocusHistoryModal';
import AbandonActionModal from './AbandonActionModal';
import FocusIdleView from './pomodoro/FocusIdleView';
import FocusRunningView from './pomodoro/FocusRunningView';
import FocusHarvestView from './pomodoro/FocusHarvestView';
import FocusRestView from './pomodoro/FocusRestView';
import { FOCUS_AMBIENT_KEY, FOCUS_HOLD_START_KEY, FOCUS_FEEDBACK_KEY } from '../storage/preferenceKeys';
// 番茄引擎：App 与桌面小组件共用同一份状态（AsyncStorage timeflow_pomodoro_state）。
// UI/动画不动，只把计时真值从组件内 refs 换成 engine 派生（deriveDisplay）。
import {
  createState,
  start as engineStart,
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
import { schedulePomodoroEndRefresh } from '../pomodoro/scheduler';
import { refreshPomodoroWidgets } from '../utils/widgetRefresh';

// 时长与手势参数
const DEFAULT_DURATION_MIN = 25;
const MIN_MIN = 2;
const MAX_MIN = 120; // 支持 2~120 分钟
const STEP_MIN = 5;
const STEP_PX = 10;
const HOLD_MS = 1000; // 约 1 秒按住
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
  if (currentLang === 'zh') return String(num);
  const s = ['th', 'st', 'nd', 'rd'];
  const v = num % 100;
  return num + (s[(v - 20) % 10] || s[v] || s[0]);
};

// 时长快捷档位：2 / 5 / 15 / 25 / 45 / 60，升序排列，统一不带单位
const DURATION_PRESETS = [2, 5, 15, 25, 45, 60];

// 收获态 8 个彩点散开参数（提取自 Interactive.dc.html）
const BURST_PARTICLES = [
  { dx: -120, dy: -110, color: '#D93A2B', delay: 0 },
  { dx: 0, dy: -150, color: '#E9A23B', delay: 50 },
  { dx: 120, dy: -110, color: '#4E8F4A', delay: 100 },
  { dx: 150, dy: 0, color: '#E9A23B', delay: 0 },
  { dx: 120, dy: 110, color: '#D93A2B', delay: 50 },
  { dx: -150, dy: 0, color: '#4E8F4A', delay: 100 },
  { dx: -120, dy: 110, color: '#D93A2B', delay: 50 },
  { dx: 0, dy: 140, color: '#E9A23B', delay: 0 },
];

const AMBIENT_OPTIONS = [
  { key: 'none', icon: 'volume-mute-outline', label: 'pomodoro.ambient_none' },
  { key: 'cafe', icon: 'cafe-outline', label: 'pomodoro.ambient_cafe' },
  { key: 'rain', icon: 'rainy-outline', label: 'pomodoro.ambient_rain' },
  { key: 'ocean', icon: 'water-outline', label: 'pomodoro.ambient_ocean' },
  { key: 'forest', icon: 'leaf-outline', label: 'pomodoro.ambient_forest' },
  { key: 'fire', icon: 'bonfire-outline', label: 'pomodoro.ambient_fire' },
  { key: 'train', icon: 'train-outline', label: 'pomodoro.ambient_train' },
  { key: 'stream', icon: 'water-outline', label: 'pomodoro.ambient_stream' },
];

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
const STORAGE_KEY_SLID_ADJUST = 'timeflow_pomodoro_has_slid';

const CATEGORY_DESC_KEYS = {
  work: 'pomodoro.helpWorkDesc',
  study: 'pomodoro.helpStudyDesc',
  create: 'pomodoro.helpCreateDesc',
  wellbeing: 'pomodoro.helpBodyMindDesc',
  life: 'pomodoro.helpLifeDesc',
  review: 'pomodoro.helpPlanDesc',
};

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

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

// 动态计算番茄成熟颜色：青色(#8DB255) -> 橙黄色(#E9A23B) -> 番茄红(#D93A2B)
const getTomatoColor = (progress) => {
  const pClamped = clamp(progress, 0, 1);
  if (pClamped <= 0.5) {
    const p = pClamped / 0.5;
    const r = Math.round(0x8d + (0xe9 - 0x8d) * p);
    const g = Math.round(0xb2 + (0xa2 - 0xb2) * p);
    const b = Math.round(0x55 + (0x3b - 0x55) * p);
    return `rgb(${r},${g},${b})`;
  } else {
    const p = (pClamped - 0.5) / 0.5;
    const r = Math.round(0xe9 + (0xd9 - 0xe9) * p);
    const g = Math.round(0xa2 + (0x3a - 0xa2) * p);
    const b = Math.round(0x3b + (0x2b - 0x3b) * p);
    return `rgb(${r},${g},${b})`;
  }
};

/**
 * 单个分类 Chip（支持 150~200ms scale 1.05 与颜色高亮动效）
 */
function CategoryChip({ item, isSelected, onSelect, onLayout, t }) {
  const scaleAnim = useRef(new Animated.Value(isSelected ? 1.05 : 1)).current;

  useEffect(() => {
    Animated.timing(scaleAnim, {
      toValue: isSelected ? 1.05 : 1,
      duration: 180,
      easing: RNEasing.out(RNEasing.quad),
      useNativeDriver: true,
    }).start();
  }, [isSelected]);

  return (
    <Animated.View
      style={{ transform: [{ scale: scaleAnim }] }}
      onLayout={(e) => onLayout && onLayout(e.nativeEvent.layout)}
    >
      <TouchableOpacity
        style={[
          styles.catChip,
          isSelected && {
            borderColor: item.color,
            backgroundColor: item.color + '15',
            borderWidth: 1.5,
          },
        ]}
        onPress={onSelect}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        accessibilityRole="radio"
        accessibilityState={{ selected: isSelected }}
      >
        <View style={[styles.catChipDot, { backgroundColor: item.color }]} />
        <Text
          numberOfLines={1}
          style={[
            styles.catChipLabel,
            isSelected && { color: item.color, fontWeight: '700' },
          ]}
        >
          {t(item.i18nKey).replace(/^[^\w一-龥]+\s*/, '')}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function PomodoroTimer({
  onStartFocus,
  onSaveFocus,
  todayFocusCount = 0,
  todayFocusSec = 0,
  todayFocusRecords = [],
  allFocusRecords,
  onUpdateFocusSession,
  onDeleteFocusSession,
  onGoInsights,
  onRunningChange,
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { t, lang } = useI18n();

  // Phase 状态机: 'idle' | 'holding' | 'running' | 'paused' | 'done' | 'rest'（兼容旧持久化值 'resting'）
  const [phase, setPhase] = useState('idle');

  // 基础计时状态
  const [durationMin, setDurationMin] = useState(DEFAULT_DURATION_MIN);
  const [timeLeftSec, setTimeLeftSec] = useState(DEFAULT_DURATION_MIN * 60);
  const [category, setCategory] = useState('study'); // 首次使用默认「学习」
  const [goalName, setGoalName] = useState('');
  const [isEditingGoalInRun, setIsEditingGoalInRun] = useState(false);
  const [runGoalDraft, setRunGoalDraft] = useState('');
  const [isNoteEditing, setIsNoteEditing] = useState(false);
  const [ambient, setAmbient] = useState('none');
  const [isNoteFocused, setIsNoteFocused] = useState(false);
  const [recentGoals, setRecentGoals] = useState([]);
  const recentGoalsRef = useRef([]);

  // 用户是否曾经滑动手势（用于控制“上下滑动调节”提示的展示）
  const [hasSlidAdjust, setHasSlidAdjust] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);

  // 引擎真值：计时状态不再存组件 refs，统一读写 engine（App 与小组件同源）
  const engineRef = useRef(null);
  const harvestedRef = useRef(null); // 收获页待手动保存的已结束 focus 会话
  const timerRef = useRef(null);
  const categoryRef = useRef('study');
  const savedRef = useRef(false);
  const savingRef = useRef(false);
  const startPersistPromiseRef = useRef(null);
  const phaseRef = useRef('idle');

  // 分类 Chip 居中滚动计算相关
  const catScrollRef = useRef(null);
  const catChipLayoutsRef = useRef({});
  const catViewportWidthRef = useRef(0);

  // 白噪音横滑 Chip 居中滚动计算相关
  const ambientScrollRef = useRef(null);
  const ambientChipLayoutsRef = useRef({});
  const ambientViewportWidthRef = useRef(0);

  const setPhaseAndRef = useCallback((next) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // Ambient sound refs
  const soundRef = useRef(null);
  const playReqIdRef = useRef(0);

  // Toast
  const [toast, setToast] = useState({ visible: false, message: '' });
  const toastTimerRef = useRef(null);

  // P1-1: 放弃弹层与部分收获状态
  const [showAbandonModal, setShowAbandonModal] = useState(false);
  const [isPartialHarvest, setIsPartialHarvest] = useState(false);
  const isPartialHarvestRef = useRef(false);

  // P1-2: 按住开始开关与 5 秒撤销条
  const [holdToStartEnabled, setHoldToStartEnabled] = useState(false);
  const [undoCountdown, setUndoCountdown] = useState(0);
  const undoTimerRef = useRef(null);

  // P1-3: 权限铺垫弹窗与被拒轻提示
  const [showPermDialog, setShowPermDialog] = useState(false);
  const [permDeniedBanner, setPermDeniedBanner] = useState(false);

  // 按住开始按钮文案提示
  const [holdEarlyRelease, setHoldEarlyRelease] = useState(false);
  const holdReleaseTimerRef = useRef(null);

  // 休息倒计时
  const [restTimeLeftSec, setRestTimeLeftSec] = useState(REST_DURATION_SEC);
  const pauseNotifIdRef = useRef(null);
  const [feedbackType, setFeedbackType] = useState('sound');
  const feedbackTypeRef = useRef('sound');

  // 模态弹窗
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showAmbientPicker, setShowAmbientPicker] = useState(false);
  const [customMinutesInput, setCustomMinutesInput] = useState(String(DEFAULT_DURATION_MIN));

  // 减弱动效
  const [reduceMotion, setReduceMotion] = useState(false);

  // 拖动调时长手势状态（拖动时禁止外层滚动）
  const [isDragging, setIsDragging] = useState(false);

  // 响应式番茄尺寸计算：放大约 1.4 倍（240 * 1.4 = 336），小屏自适应压缩，杜绝重叠
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [dialAreaHeight, setDialAreaHeight] = useState(0);

  const responsiveTomatoSize = useMemo(() => {
    const maxByWidth = Math.max(160, winWidth - 32);
    const maxByHeight = dialAreaHeight > 0
      ? Math.max(160, dialAreaHeight - 36)
      : Math.max(160, winHeight * 0.36);
    return Math.round(Math.min(336, maxByWidth, maxByHeight));
  }, [winWidth, winHeight, dialAreaHeight]);

  const idleTomatoBoxStyle = useMemo(
    () => ({
      width: responsiveTomatoSize,
      height: responsiveTomatoSize,
      alignItems: 'center',
      justifyContent: 'center',
    }),
    [responsiveTomatoSize]
  );

  const dialNumberFontSize = useMemo(() => {
    return responsiveTomatoSize >= 300 ? 56 : Math.max(38, Math.round(responsiveTomatoSize * 0.17));
  }, [responsiveTomatoSize]);

  // ==================== Reanimated 动画系统 ====================
  // 番茄缩放共享值：待开始态 0.85 + 0.15*(min/120)，专注中 0.55 + 0.45*p
  const scaleShared = useSharedValue(0.85 + 0.15 * (DEFAULT_DURATION_MIN / MAX_MIN));
  const breathTranslateY = useSharedValue(0);

  // 原生 Animated（用于背景过渡、按住进度条填充及彩点散开）
  const holdProgressAnim = useRef(new Animated.Value(0)).current;
  const pageBgAnim = useRef(new Animated.Value(0)).current;
  const harvestParticleAnim = useRef(new Animated.Value(0)).current;
  const breatheAnim = useRef(new Animated.Value(1)).current;
  const restDoneHandlingRef = useRef(false);

  // 今日统计派生
  const totalFocusCountCalculated = todayFocusCount || 0;
  const totalFocusSecCalculated = todayFocusSec || 0;
  const todayFocusRecordsList = todayFocusRecords || [];
  const focusHistoryRecords = allFocusRecords || todayFocusRecordsList;

  // 今日专注统计摘要
  const todaySummary = useMemo(() => {
    const recs = todayFocusRecordsList;
    const count = recs.length || totalFocusCountCalculated;
    let totalSec = 0;
    for (const r of recs) {
      totalSec += Number(r.duration) || 0;
    }
    if (totalSec === 0 && totalFocusSecCalculated > 0) {
      totalSec = totalFocusSecCalculated;
    }
    return { count, totalSec };
  }, [todayFocusRecordsList, totalFocusCountCalculated, totalFocusSecCalculated]);

  const currentAmbient = AMBIENT_OPTIONS.find((a) => a.key === ambient);
  const currentAmbientLabel = currentAmbient
    ? t(currentAmbient.label, currentAmbient.key)
    : t('pomodoro.ambient_none', '无声');

  const selectedCategoryMeta = useMemo(
    () => getCategoryMeta(category, t),
    [category, t]
  );

  // 番茄成熟进度 p (0 到 1)
  const fullDurationMs = engineRef.current ? durationMs(engineRef.current) : durationMin * 60 * 1000;
  const totalSecForCalc = Math.max(1, Math.round(fullDurationMs / 1000));
  const tomatoProgress = totalSecForCalc > 0
    ? 1 - Math.min(1, Math.max(0, timeLeftSec) / totalSecForCalc)
    : 0;
  const tomatoFillColor = phase === 'idle'
    ? '#8DB255'
    : phase === 'done'
    ? '#D93A2B'
    : getTomatoColor(tomatoProgress);

  // 阶段提示文案
  const stageHintText = useMemo(() => {
    if (phase === 'paused') return t('pomodoro.pausedLabel', '已暂停');
    if (tomatoProgress >= 0.9) return t('pomodoro.stageRipe', '马上就能收获了');
    if (tomatoProgress >= 0.66) return t('pomodoro.stageRipening', '快熟了');
    if (tomatoProgress >= 0.33) return t('pomodoro.stageTurning', '正在转红');
    return t('pomodoro.stageGreen', '青涩的小番茄');
  }, [phase, tomatoProgress, t]);

  // 平滑滚动选中 Chip 到视口居中
  const scrollToCategoryCenter = useCallback((catKey) => {
    const layout = catChipLayoutsRef.current[catKey];
    const vpW = catViewportWidthRef.current;
    if (layout && vpW && catScrollRef.current) {
      const targetX = layout.x - (vpW - layout.width) / 2;
      catScrollRef.current.scrollTo({
        x: Math.max(0, targetX),
        animated: true,
      });
    }
  }, []);

  const handleSelectCategory = useCallback((catKey) => {
    setCategory(catKey);
    categoryRef.current = catKey;
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    scrollToCategoryCenter(catKey);
  }, [scrollToCategoryCenter]);

  // 平滑滚动选中白噪音 Chip 到视口居中
  const scrollToAmbientCenter = useCallback((ambKey) => {
    const layout = ambientChipLayoutsRef.current[ambKey];
    const vpW = ambientViewportWidthRef.current;
    if (layout && vpW && ambientScrollRef.current) {
      const targetX = layout.x - (vpW - layout.width) / 2;
      ambientScrollRef.current.scrollTo({
        x: Math.max(0, targetX),
        animated: true,
      });
    }
  }, []);

  // 进入专注运行页或切换时，自动将选中项居中
  useEffect(() => {
    if (phase === 'running' || phase === 'paused') {
      const timer = setTimeout(() => {
        scrollToAmbientCenter(ambient);
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [phase, ambient, scrollToAmbientCenter]);

  // ==================== Effects ====================

  useEffect(() => {
    if (onRunningChange) {
      onRunningChange(phase === 'running' || phase === 'paused' || phase === 'rest' || phase === 'resting');
    }
  }, [phase, onRunningChange]);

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

  // 恢复上次分类（首次默认「学习」）并在布局完成后滚动居中
  useEffect(() => {
    (async () => {
      try {
        const last = await AsyncStorage.getItem(STORAGE_KEY_LAST_CATEGORY);
        const finalCat = (last && normalizeCategory(last)) || 'study';
        setCategory(finalCat);
        categoryRef.current = finalCat;
        setTimeout(() => {
          scrollToCategoryCenter(finalCat);
        }, 300);
      } catch (e) {
        setCategory('study');
        categoryRef.current = 'study';
      }
    })();
  }, [scrollToCategoryCenter]);

  useEffect(() => {
    if (category) {
      categoryRef.current = category;
      AsyncStorage.setItem(STORAGE_KEY_LAST_CATEGORY, category).catch(() => {});
    }
  }, [category]);

  // 恢复上次使用的背景声音偏好（静默继承，无需在待开始卡片上重复选择）
  useEffect(() => {
    (async () => {
      try {
        const last = await AsyncStorage.getItem(FOCUS_AMBIENT_KEY);
        if (last && AMBIENT_OPTIONS.some((a) => a.key === last)) {
          setAmbient(last);
        }
        const lastDur = await AsyncStorage.getItem(STORAGE_KEY_LAST_DURATION);
        if (lastDur) {
          const val = parseInt(lastDur, 10);
          if (!isNaN(val) && val >= MIN_MIN && val <= MAX_MIN) {
            setDurationMin(val);
            setTimeLeftSec(val * 60);
            currentMinShared.value = val;
          }
        }
        const lastGoal = await AsyncStorage.getItem(STORAGE_KEY_LAST_GOAL);
        if (lastGoal && typeof lastGoal === 'string') {
          setGoalName(lastGoal);
        }
      } catch (e) {}
    })();
  }, [currentMinShared]);

  // 空闲态调时长 → 防抖写入 engine.focusMin（组件与 App 同源共享时长设置）
  useEffect(() => {
    if (phase !== 'idle') return undefined;
    const id = setTimeout(async () => {
      try {
        const st = await ensureEngine();
        if (!st.running && st.mode === 'focus' && st.focusMin !== durationMin) {
          const next = engineSetFocusMin(st, durationMin, Date.now());
          engineRef.current = next;
          await saveState(next);
          refreshPomodoroWidgets();
        }
      } catch (e) {}
    }, 400);
    return () => clearTimeout(id);
  }, [durationMin, phase, ensureEngine]);



  // 恢复是否已滑动手势调节的持久化状态（调节过一次后永久隐藏）
  useEffect(() => {
    (async () => {
      try {
        const slid = await AsyncStorage.getItem(STORAGE_KEY_SLID_ADJUST);
        if (slid === '1') {
          setHasSlidAdjust(true);
        }
      } catch (e) {}
    })();
  }, []);

  useEffect(() => {
    ensureNotificationSetup(); // handler + Android channel（结束通知唯一封装，仅配置通道不弹窗）
  }, []);

  // 首次挂载同步（修复旧版「首挂载不恢复」缺口）：补结算 + 通知对账 + UI 相位恢复，
  // 含小组件发起、App 全程未打开的会话 → pendingHarvests 补显收获页。
  useEffect(() => {
    syncEngineToUiRef.current?.();
  }, []);

  useEffect(() => {
    const check = async () => {
      try {
        const isReduceMotion = await AccessibilityInfo.isReduceMotionEnabled();
        setReduceMotion(isReduceMotion);
      } catch (e) {}
    };
    check();
  }, []);



  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // 加载按住开始防误触开关状态
  useEffect(() => {
    AsyncStorage.getItem(FOCUS_HOLD_START_KEY).then((v) => {
      setHoldToStartEnabled(v === '1');
    }).catch(() => {});

    AsyncStorage.getItem(FOCUS_FEEDBACK_KEY).then((v) => {
      if (v === 'sound' || v === 'vibrate' || v === 'silent') {
        setFeedbackType(v);
        feedbackTypeRef.current = v;
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (undoTimerRef.current) clearInterval(undoTimerRef.current);
      if (holdReleaseTimerRef.current) clearTimeout(holdReleaseTimerRef.current);
      toastTimerRef.current = null;
      undoTimerRef.current = null;
      holdReleaseTimerRef.current = null;
    };
  }, []);

  // AppState 回前台：统一同步（放宽旧条件——无论当前相位都对账，杀进程结束/小组件操作都能恢复）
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
    if (phase !== 'running' && phase !== 'rest' && phase !== 'resting') {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = setInterval(() => {
      const st = engineRef.current;
      if (!st) return;
      const d = deriveDisplay(st, Date.now());
      if (phase === 'rest' || phase === 'resting') {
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

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase, durationMin, onRunningChange]);

  // ==================== 视觉动画联动 ====================

  // 番茄缩放动画（放大并支持 5~120 范围动态平滑过渡）
  useEffect(() => {
    if (phase === 'idle') {
      const targetScale = 0.85 + 0.15 * (durationMin / MAX_MIN);
      scaleShared.value = withTiming(targetScale, {
        duration: 220,
        easing: ReanimatedEasing.bezier(0.2, 0.8, 0.2, 1),
      });
      Animated.timing(pageBgAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: false,
      }).start();
    } else if (phase === 'running' || phase === 'paused') {
      const targetScale = 0.6 + 0.4 * tomatoProgress;
      scaleShared.value = withTiming(targetScale, {
        duration: 350,
        easing: ReanimatedEasing.linear,
      });
      Animated.timing(pageBgAnim, {
        toValue: tomatoProgress,
        duration: 500,
        useNativeDriver: false,
      }).start();
    } else if (phase === 'done') {
      scaleShared.value = 0.8;
      scaleShared.value = withSequence(
        withTiming(1.08, { duration: 280, easing: ReanimatedEasing.out(ReanimatedEasing.quad) }),
        withTiming(1.0, { duration: 180, easing: ReanimatedEasing.inOut(ReanimatedEasing.quad) })
      );
      Animated.timing(pageBgAnim, {
        toValue: 1,
        duration: 450,
        useNativeDriver: false,
      }).start();
    }
  }, [durationMin, phase, tomatoProgress]);

  // 呼吸动画
  useEffect(() => {
    if (phase === 'running' && !reduceMotion) {
      breathTranslateY.value = withRepeat(
        withSequence(
          withTiming(-5, { duration: 1600, easing: ReanimatedEasing.inOut(ReanimatedEasing.sin) }),
          withTiming(0, { duration: 1600, easing: ReanimatedEasing.inOut(ReanimatedEasing.sin) })
        ),
        -1,
        true
      );
    } else {
      breathTranslateY.value = withTiming(0, { duration: 200 });
    }
  }, [phase, reduceMotion]);

  // 收获态彩点散开
  useEffect(() => {
    if (phase === 'done') {
      if (reduceMotion) {
        harvestParticleAnim.setValue(1);
        return;
      }
      harvestParticleAnim.setValue(0);
      Animated.timing(harvestParticleAnim, {
        toValue: 1,
        duration: 900,
        easing: RNEasing.out(RNEasing.quad),
        useNativeDriver: true,
      }).start();
    }
  }, [phase, reduceMotion]);

  // 休息态 8 秒循环呼吸动画（吸气 4s 放大，呼气 4s 还原；开启减少动态效果时关闭）
  useEffect(() => {
    if (phase === 'rest' || phase === 'resting') {
      if (reduceMotion) {
        breatheAnim.setValue(1);
        return;
      }
      breatheAnim.setValue(1);
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(breatheAnim, {
            toValue: 1.15,
            duration: 4000,
            easing: RNEasing.inOut(RNEasing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(breatheAnim, {
            toValue: 1.0,
            duration: 4000,
            easing: RNEasing.inOut(RNEasing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }
  }, [phase, reduceMotion, breatheAnim]);

  // 加载最近使用的任务名（最多 5 个，去重，最新排前）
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
    const isUnnamed =
      trimmed === t('home.unnamedFocus', '未命名专注') ||
      trimmed === '未命名专注' ||
      trimmed === 'Unnamed focus';
    if (isUnnamed) return;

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

  const animatedTomatoStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { scale: scaleShared.value },
        { translateY: breathTranslateY.value },
      ],
    };
  });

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

  const endNotificationTexts = useCallback((mode) => (
    mode === 'focus'
      ? {
          title: t('pomodoro.harvestTitle', '收获一颗番茄'),
          body: t('pomodoro.doneBody', '番茄钟时间到了，快来查看你的收获吧'),
        }
      : {
          title: t('pomodoro.restEndTitle', '休息结束'),
          body: t('pomodoro.restEndBody', '准备好开始下一个番茄了吗？'),
        }
  ), [t]);

  const refreshEngineView = useCallback((state) => {
    engineRef.current = state;
    schedulePomodoroEndRefresh(state);
    refreshPomodoroWidgets();
  }, []);

  const persistEngine = useCallback(async (next, prev = null) => {
    let saved = next;
    try {
      const committed = await saveState(next);
      saved = await reconcileEndNotification(committed, endNotificationTexts(committed.mode), prev);
    } catch (e) {}
    refreshEngineView(saved);
    return saved;
  }, [endNotificationTexts, refreshEngineView]);

  // 统一同步（首次挂载 / AppState 回前台共用）：
  // 补结算（杀进程/小组件侧错过的结束迁移）→ 通知对账 → engine 真值恢复 UI 相位。
  const syncEngineToUi = useCallback(async () => {
    if (phaseRef.current === 'holding') return; // 长按开始中不打断
    let state = await ensureEngine();
    try {
      const settled = await settleAndPersist(Date.now()); // 含惰性结算 + CAS 防双写
      state = await reconcileEndNotification(settled.state, endNotificationTexts(settled.state.mode));
      refreshEngineView(state);
    } catch (e) { /* 用内存态兜底 */ }

    const now = Date.now();
    const d = deriveDisplay(state, now);
    const hasPending = (state.pendingHarvests || []).length > 0;

    // 有活动/暂停会话：恢复用户偏好上下文（idle 时不动，避免覆盖用户在页面上的选择）
    if (d.running || d.status === 'paused') {
      if (state.focusMin && state.focusMin !== durationMin) {
        setDurationMin(state.focusMin);
        currentMinShared.value = state.focusMin;
      }
      if (state.category) {
        categoryRef.current = state.category;
        setCategory(state.category);
      }
      if (
        state.goalName &&
        state.goalName !== t('home.unnamedFocus', '未命名专注') &&
        state.goalName !== '未命名专注' &&
        state.goalName !== 'Unnamed focus'
      ) {
        setGoalName(state.goalName);
      } else {
        setGoalName('');
      }
      if (state.ambient) setAmbient(state.ambient);
    }

    if (hasPending && phaseRef.current !== 'done') {
      // 补显收获页（含从组件发起、App 未打开时结束的会话）；手动保存才落库
      const firstPending = state.pendingHarvests[0];
      harvestedRef.current = firstPending;
      savedRef.current = false;
      const isPartial = !!firstPending?.partial;
      isPartialHarvestRef.current = isPartial;
      setIsPartialHarvest(isPartial);
      setTimeLeftSec(0);
      setPhaseAndRef('done');
      if (onRunningChange) onRunningChange(false);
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
  }, [ensureEngine, endNotificationTexts, refreshEngineView, durationMin, onRunningChange]);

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

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ visible: true, message });
    toastTimerRef.current = setTimeout(() => {
      setToast({ visible: false, message: '' });
    }, 1500);
  }, []);

  const startUndoTimer = useCallback(() => {
    if (undoTimerRef.current) clearInterval(undoTimerRef.current);
    setUndoCountdown(5);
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

  const handleUndoStart = useCallback(async () => {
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
    await resetToIdle(true, false);
  }, [resetToIdle, stopAmbientSound]);

  const checkPermStatusOnRun = useCallback(async () => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    try {
      const { status } = await Notifications.getPermissionsAsync();
      if (status === 'denied') {
        const today = new Date().toISOString().slice(0, 10);
        const lastWarn = await AsyncStorage.getItem(STORAGE_KEY_PERM_WARN_DATE);
        if (lastWarn !== today) {
          setPermDeniedBanner(true);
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
      showToast(t('pomodoro.pendingLimitDesc', '您有较多待确认的专注记录，请先处理后再开始新番茄'));
      const firstPending = st.pendingHarvests[0];
      harvestedRef.current = firstPending;
      savedRef.current = false;
      const isPartial = !!firstPending?.partial;
      isPartialHarvestRef.current = isPartial;
      setIsPartialHarvest(isPartial);
      setTimeLeftSec(0);
      setPhaseAndRef('done');
      return;
    }

    hapticImpact(Haptics.ImpactFeedbackStyle.Heavy);
    const now = Date.now();
    const totalSec = durationMin * 60;
    const resolvedGoal = goalName.trim() || t('home.unnamedFocus', '未命名专注');
    if (goalName.trim()) {
      AsyncStorage.setItem(STORAGE_KEY_LAST_GOAL, goalName.trim()).catch(() => {});
    }

    const prev = st;
    // 空闲开始：强制回 focus 满时长新会话；本次上下文写入 state（收获页补显需要）
    if (st.mode !== 'focus' || st.running) st = engineSwitchMode(st, 'focus', now);
    st = engineSetFocusMin(st, durationMin, now);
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

    savedRef.current = false;
    isPartialHarvestRef.current = false;
    setIsPartialHarvest(false);
    setTimeLeftSec(totalSec);
    setPhaseAndRef('running');

    startUndoTimer();
    checkPermStatusOnRun();

    if (onStartFocus) {
      onStartFocus({
        durationSec: totalSec,
        goalName: resolvedGoal,
        category: st.category,
      });
    }

    const persistPromise = persistEngine(st, prev);
    startPersistPromiseRef.current = persistPromise;
    await persistPromise; // 落盘 + 排期结束通知 + 刷新组件
    if (ambient !== 'none') {
      await playAmbientSound(ambient);
    }
  }, [durationMin, goalName, t, ambient, onStartFocus, ensureEngine, persistEngine, playAmbientSound, startUndoTimer, checkPermStatusOnRun]);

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
      refreshPomodoroWidgets();
    } catch (e) {}
    const pending = harvested || (state && state.pendingHarvests || [])[0] || null;
    harvestedRef.current = pending;
    savedRef.current = false;
    if (!pending) {
      // 异常兜底（结算失败/已被他处消费）：回待开始，不卡收获页
      setPhaseAndRef('idle');
      if (state) setTimeLeftSec(state.focusMin * 60);
      if (onRunningChange) onRunningChange(false);
    }
  }, [stopAmbientSound, onRunningChange, clearPauseReminder]);

  // 休息到点：结算落盘（回 focus 待开始），刷新组件
  const handleRestDone = useCallback(async () => {
    if (phaseRef.current !== 'rest' && phaseRef.current !== 'resting') return;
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
    refreshPomodoroWidgets();
    if (onRunningChange) onRunningChange(false);
  }, [onRunningChange]);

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
    savedRef.current = false;
    harvestedRef.current = null;
    setGoalName('');
    setPhaseAndRef('idle');
    setTimeLeftSec(next.focusMin * 60);
    engineRef.current = next;
    await persistEngine(next, prev); // 取消结束通知 + 落盘 + 刷新组件
  }, [stopAmbientSound, durationMin, persistEngine, clearPauseReminder]);

  const handleModalEarlyFinish = useCallback(async () => {
    setShowAbandonModal(false);
    clearPauseReminder();
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    await stopAmbientSound();
    const now = Date.now();
    const prev = engineRef.current;
    if ((prev?.pendingHarvests || []).length >= MAX_PENDING_HARVESTS) {
      showToast(t('pomodoro.pendingLimitDesc', '您有较多待确认的专注记录，请先处理后再开始新番茄'));
      return;
    }
    const elapsedMs = prev ? Math.max(0, durationMs(prev) - deriveDisplay(prev, now).remainingMs) : 0;
    const focusedSec = Math.max(0, Math.round(elapsedMs / 1000));
    if (focusedSec < 60) return;

    isPartialHarvestRef.current = true;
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
    savedRef.current = false;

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

  const abandonFocus = onAbandonPress;

  const resetToIdle = useCallback(async (notifyParent = true, clearGoal = true) => {
    clearPauseReminder();
    const now = Date.now();
    const prev = engineRef.current || createState({ now, focusMin: durationMin });
    // 回 focus 待开始（休息/收获关闭后统一落点）；pendingHarvests 不动
    let next = engineReset(prev, now);
    if (next.mode !== 'focus') next = engineSwitchMode(next, 'focus', now);
    next = engineSetFocusMin(next, durationMin, now);
    if (clearGoal) {
      next = { ...next, goalName: '' };
      setGoalName('');
    } else {
      next = { ...next, goalName: goalName.trim() };
    }
    setIsNoteEditing(false);
    setPhaseAndRef('idle');
    setTimeLeftSec(next.focusMin * 60);
    setRestTimeLeftSec(REST_DURATION_SEC);
    savedRef.current = false;
    isPartialHarvestRef.current = false;
    setIsPartialHarvest(false);
    engineRef.current = next;
    if (notifyParent && onRunningChange) onRunningChange(false);
    await persistEngine(next, prev);
  }, [persistEngine, durationMin, onRunningChange, clearPauseReminder, goalName]);

  // P2-2: 运行中 +5 分钟（上限 120 分钟）
  const handleAdd5MinInRun = useCallback(async () => {
    const prev = engineRef.current;
    if (!prev) return;
    const now = Date.now();
    const currentTotalMin = Math.round(durationMs(prev) / 60000);
    if (currentTotalMin >= MAX_MIN) {
      showToast(t('pomodoro.reachMaxDuration', '已达到最大时长 120 分钟'));
      return;
    }
    const next = addExtraMinutes(prev, 5, now);
    if (next === prev) {
      showToast(t('pomodoro.reachMaxDuration', '已达到最大时长 120 分钟'));
      return;
    }
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    engineRef.current = next;
    const display = deriveDisplay(next, now);
    setTimeLeftSec(display.remainingSec);
    await persistEngine(next, prev);
    showToast(t('pomodoro.added5MinSuccess', '已延长 5 分钟'));
  }, [showToast, persistEngine, t]);


  const lastRestBackPressRef = useRef(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const onBackPress = () => {
      if (phase === 'done') {
        // 收获页返回：视为「稍后处理」，pendingHarvests 保持不动，回待开始，下次进入自动补显
        resetToIdle(false);
        return true;
      }
      if (phase === 'rest' || phase === 'resting') {
        // 休息页返回：轻提示防误触，2 秒内再次按下才退出
        const now = Date.now();
        if (now - lastRestBackPressRef.current < 2000) {
          resetToIdle(true);
        } else {
          lastRestBackPressRef.current = now;
          showToast(t('pomodoro.pressAgainToSkipRest', '再按一次跳过休息'));
        }
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub?.remove?.();
  }, [phase, resetToIdle, showToast, t]);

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
      refreshPomodoroWidgets();
    }
  }, []);

  // 手动保存：focus_sessions 唯一写入口径不变（数据来自结算快照 harvested）
  const saveFocusRecord = useCallback(async () => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setIsSavingRecord(true);
    try {
      const h = harvestedRef.current;
      const totalSec = h ? h.durationSec : durationMin * 60;
      const currentGoal = (h && h.goalName) || goalName.trim();
      if (onSaveFocus && totalSec > 0 && !savedRef.current) {
        try {
          const ok = await onSaveFocus({
            timestamp: (h && (h.endAt || h.startTs)) || Date.now(),
            duration: totalSec,
            goalName: currentGoal || t('home.unnamedFocus', '未命名专注'),
            category: (h && h.category) || categoryRef.current || 'study',
            note: '',
            partial: !!(h && h.partial),
          });
          if (ok !== false) {
            savedRef.current = true;
            if (currentGoal) {
              addRecentGoal(currentGoal);
            }
            await ackCurrentHarvest();
            return true;
          }
          return false;
        } catch (e) {
          return false;
        }
      } else if (savedRef.current) {
        await ackCurrentHarvest();
        return true;
      }
      return true;
    } finally {
      savingRef.current = false;
      setIsSavingRecord(false);
    }
  }, [onSaveFocus, goalName, t, durationMin, ackCurrentHarvest, addRecentGoal]);

  const saveDoneFocus = useCallback(async () => {
    const ok = await saveFocusRecord();
    if (ok) {
      await resetToIdle(false);
    }
  }, [saveFocusRecord, resetToIdle]);

  // 收获页「再来一个」：先幂等保存上一个番茄，沿用上一番茄分类、时长、任务名立即开始新番茄
  const startAnotherFocus = useCallback(async () => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Heavy);
    const ok = await saveFocusRecord();
    if (ok) {
      await startFocus();
    }
  }, [saveFocusRecord, startFocus]);

  // 收获页「再来 5 分钟」：保存上一个番茄，以 5 分钟直接开启新番茄（沿用当前分类与任务名，不篡改默认时长）
  const startAnother5MinFocus = useCallback(async () => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    if ((engineRef.current?.pendingHarvests || []).length >= MAX_PENDING_HARVESTS) {
      showToast(t('pomodoro.pendingLimitDesc', '您有较多待确认的专注记录，请先处理后再开始新番茄'));
      return;
    }
    const ok = await saveFocusRecord();
    if (ok) {
      // 不篡改用户的全局 durationMin 偏好，仅单次设置 5 分钟 runMs
      setTimeLeftSec(5 * 60);
      const now = Date.now();
      const prev = engineRef.current;
      const base = prev || createState({ focusMin: durationMin, now });
      const currentGoal = goalName.trim() || t('home.unnamedFocus', '未命名专注');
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
        showToast(t('pomodoro.pendingLimitDesc', '您有较多待确认的专注记录，请先处理后再开始新番茄'));
        return;
      }
      engineRef.current = started;
      setPhaseAndRef('running');
      if (onRunningChange) onRunningChange(true);
      const persistPromise = persistEngine(started, prev);
      startPersistPromiseRef.current = persistPromise;
      await persistPromise;
      if (ambient && ambient !== 'none') {
        playAmbientSound(ambient);
      }
    }
  }, [saveFocusRecord, category, goalName, ambient, t, onRunningChange, persistEngine, playAmbientSound]);

  // 运行中轻触胶囊修改专注目标
  const openEditGoalInRun = useCallback(() => {
    setRunGoalDraft(goalName);
    setIsEditingGoalInRun(true);
  }, [goalName]);

  const saveGoalInRun = useCallback(async () => {
    const trimmed = runGoalDraft.trim();
    setGoalName(trimmed);
    setIsEditingGoalInRun(false);
    const resolved = trimmed || t('home.unnamedFocus', '未命名专注');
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
    await saveFocusRecord(); // 幂等落库 + 出队
    hapticImpact(Haptics.ImpactFeedbackStyle.Medium);
    const now = Date.now();
    const prev = engineRef.current || createState({ now });
    // settle 已把 mode 置为 short/long 时沿用；仍为 focus（结算失败）才切换，目标模式由引擎推导
    const base = prev.mode === 'focus' ? engineSwitchMode(prev, nextModeAfterEnd(prev), now) : prev;
    const next = engineStart(base, now);
    setRestTimeLeftSec(deriveDisplay(next, now).remainingSec);
    setPhaseAndRef('rest');
    if (onRunningChange) onRunningChange(true);
    await persistEngine(next, prev); // 排期休息结束通知 + 刷新组件
  }, [saveFocusRecord, onRunningChange, persistEngine]);

  // ==================== 按住开始 (Hold to Start) ====================

  const holdTimerRef = useRef(null);

  const startHolding = useCallback(() => {
    if (phase !== 'idle' && phase !== 'holding') return;
    setHoldEarlyRelease(false);
    if (holdReleaseTimerRef.current) clearTimeout(holdReleaseTimerRef.current);

    Animated.timing(holdProgressAnim, {
      toValue: 1,
      duration: HOLD_MS,
      easing: RNEasing.linear,
      useNativeDriver: false,
    }).start();

    holdTimerRef.current = setTimeout(() => {
      startFocus();
    }, HOLD_MS);
  }, [phase, startFocus, holdProgressAnim]);

  const cancelHolding = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    Animated.timing(holdProgressAnim, {
      toValue: 0,
      duration: 150,
      useNativeDriver: false,
    }).start();

    if (phase === 'holding') {
      setPhaseAndRef('idle');
      setHoldEarlyRelease(true);
      if (holdReleaseTimerRef.current) clearTimeout(holdReleaseTimerRef.current);
      holdReleaseTimerRef.current = setTimeout(() => {
        setHoldEarlyRelease(false);
      }, 1500);
    }
  }, [holdProgressAnim, phase]);

  // 启动按钮文案（支持按住模式与默认轻点模式）
  const holdButtonLabel = useMemo(() => {
    if (holdToStartEnabled) {
      if (holdEarlyRelease) {
        return t('pomodoro.hold1sHint', '按住 1 秒开始');
      }
      if (phase === 'holding') {
        return t('pomodoro.holding', '继续按住…');
      }
      return t('pomodoro.holdStartWithMin', '按住开始专注 · {min}分').replace('{min}', durationMin);
    }
    return t('pomodoro.startFocusWithMin', { min: durationMin }).replace('{min}', durationMin);
  }, [holdToStartEnabled, holdEarlyRelease, phase, durationMin, t]);

  // ==================== react-native-gesture-handler 转盘拖动 ====================
  const dragStartMinShared = useSharedValue(DEFAULT_DURATION_MIN);
  const currentMinShared = useSharedValue(DEFAULT_DURATION_MIN);

  const handleMinuteChangeWorklet = useCallback((nextMin) => {
    setDurationMin(nextMin);
    setTimeLeftSec(nextMin * 60);
    setHasSlidAdjust((prev) => {
      if (!prev) {
        AsyncStorage.setItem(STORAGE_KEY_SLID_ADJUST, '1').catch(() => {});
      }
      return true;
    });
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .activeOffsetY([-6, 6])
      .failOffsetX([-25, 25])
      .onBegin(() => {
        'worklet';
        dragStartMinShared.value = currentMinShared.value;
        runOnJS(setIsDragging)(true);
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
        runOnJS(setIsDragging)(false);
      });
  }, [handleMinuteChangeWorklet]);

  const handleDurationPreset = (mins) => {
    currentMinShared.value = mins;
    setDurationMin(mins);
    setTimeLeftSec(mins * 60);
    setHasSlidAdjust(true);
    AsyncStorage.setItem(STORAGE_KEY_LAST_DURATION, String(mins)).catch(() => {});
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleCustomDurationConfirm = () => {
    const mins = parseInt(customMinutesInput, 10);
    if (!isNaN(mins) && mins >= MIN_MIN && mins <= MAX_MIN) {
      handleDurationPreset(mins);
      setShowCustomModal(false);
    } else {
      showToast(t('pomodoro.customDurHint', '请输入 5~120 之间的分钟数'));
    }
  };

  const handleSelectAmbient = useCallback(async (key) => {
    hapticImpact(Haptics.ImpactFeedbackStyle.Light);
    setAmbient(key);
    AsyncStorage.setItem(FOCUS_AMBIENT_KEY, key).catch(() => {});
    scrollToAmbientCenter(key);
    if (key === 'none') {
      await stopAmbientSound();
    } else {
      await playAmbientSound(key);
    }
  }, [playAmbientSound, stopAmbientSound, scrollToAmbientCenter]);

  const handleSelectAmbientInModal = handleSelectAmbient;

  // ==================== 番茄标准 SVG 绘制 (240x240) ====================
  const renderTomatoSvg = (showCheckmark = false) => (
    <Svg width="100%" height="100%" viewBox="0 0 240 240">
      {/* 底部微投影 */}
      <Ellipse cx={120} cy={226} rx={70} ry={8} fill="#2B211C" opacity={0.08} />
      {/* 番茄椭圆主体 */}
      <Ellipse cx={120} cy={138} rx={94} ry={86} fill={tomatoFillColor} />
      {/* 左上角半透明高光 */}
      <Ellipse
        cx={82}
        cy={108}
        rx={22}
        ry={12}
        fill="#FFFFFF"
        opacity={0.28}
        transform="rotate(-30 82 108)"
      />
      {/* 顶部叶片 */}
      <Path
        d="M120 62 C108 66 88 62 74 74 C92 76 104 82 120 84 C136 82 148 76 166 74 C152 62 132 66 120 62 Z"
        fill="#4E8F4A"
      />
      {/* 茎 */}
      <Path
        d="M120 64 C120 50 124 42 132 36"
        stroke="#3E7A3C"
        strokeWidth={7}
        strokeLinecap="round"
        fill="none"
      />
      {/* 收获态中心白色对勾 */}
      {showCheckmark && (
        <Path
          d="M86 140l24 24 44-50"
          stroke="#FFFFFF"
          strokeWidth={12}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      )}
    </Svg>
  );

  const animatedPageBg = pageBgAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.bg, isDark ? '#261C19' : '#FBE3D6'],
  });

  const holdFillWidth = holdProgressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  // 背景白噪音选择弹窗
  const renderAmbientModal = () => (
    <Modal
      visible={showAmbientPicker}
      transparent
      animationType="fade"
      onRequestClose={() => setShowAmbientPicker(false)}
    >
      <View style={styles.modalBg}>
        <View style={styles.modalContent}>
          <Text style={styles.modalTitle}>{t('pomodoro.bgSound', '背景声音')}</Text>
          <View style={styles.ambientGrid}>
            {AMBIENT_OPTIONS.map((item) => {
              const isActive = ambient === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.ambientOption, isActive && styles.ambientOptionActive]}
                  onPress={() => handleSelectAmbientInModal(item.key)}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name={item.icon}
                    size={20}
                    color={isActive ? colors.primaryStrong : colors.ink2}
                  />
                  <Text
                    style={[
                      styles.ambientOptionText,
                      isActive && { color: colors.primaryStrong, fontWeight: '700' },
                    ]}
                  >
                    {t(item.label, item.key)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            style={[styles.modalClose, { backgroundColor: colors.chip }]}
            onPress={() => setShowAmbientPicker(false)}
          >
            <Text style={[styles.modalCloseText, { color: colors.ink }]}>{t('common.done', '完成')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  // ==================== 页面三：收获 (DONE) ====================
  if (phase === "done") {
    return (
      <FocusHarvestView
        isDark={isDark}
        colors={colors}
        t={t}
        reduceMotion={reduceMotion}
        isPartialHarvest={isPartialHarvest}
        durationMin={durationMin}
        category={category}
        onChangeCategory={handleSelectCategory}
        goalName={(harvestedRef.current && harvestedRef.current.goalName) || goalName.trim()}
        todayCount={todaySummary.count}
        harvestDurationSec={harvestedRef.current && harvestedRef.current.durationSec}
        isLongRest={isLongRest}
        longRestMin={LONG_REST_MIN}
        shortRestMin={SHORT_REST_MIN}
        selectedCategoryMeta={selectedCategoryMeta}
        harvestParticleAnim={harvestParticleAnim}
        animatedTomatoStyle={animatedTomatoStyle}
        animatedPageBg={animatedPageBg}
        isSavingRecord={isSavingRecord}
        onSaveAndRest={startRest}
        onSaveAndAnother={startAnotherFocus}
        onSaveAndAnother5Min={startAnother5MinFocus}
        onSaveOnly={saveDoneFocus}
      />
    );
  }

  // ==================== 页面四：休息中 (REST) ====================
  if (phase === "rest" || phase === "resting") {
    return (
      <FocusRestView
        isDark={isDark}
        colors={colors}
        t={t}
        insets={insets}
        restTimeLeftSec={restTimeLeftSec}
        formatTime={formatTime}
        isLongRest={isLongRest}
        reduceMotion={reduceMotion}
        animatedPageBg={animatedPageBg}
        breatheAnim={breatheAnim}
        onSkipRest={() => resetToIdle(true)}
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
          isDark={isDark}
          colors={colors}
          t={t}
          insets={insets}
          isPaused={phase === "paused"}
          timeLeftSec={timeLeftSec}
          formatTime={formatTime}
          stageHintText={stageHintText}
          tomatoFillColor={tomatoFillColor}
          animatedTomatoStyle={animatedTomatoStyle}
          animatedPageBg={animatedPageBg}
          undoCountdown={undoCountdown}
          onUndoStart={handleUndoStart}
          permDeniedBanner={permDeniedBanner}
          todayCountOrdinal={formatOrdinal(todaySummary.count + 1, lang)}
          selectedCategoryMeta={selectedCategoryMeta}
          goalName={goalName}
          onEditGoal={openEditGoalInRun}
          onAdd5Min={handleAdd5MinInRun}
          onAbandon={abandonFocus}
          onTogglePause={phase === "paused" ? resumeFocus : pauseFocus}
          ambient={ambient}
          onChangeAmbient={handleSelectAmbient}
          ambientOptions={AMBIENT_OPTIONS}
          reduceMotion={reduceMotion}
        />

        {/* 运行中编辑专注目标 Modal */}
        <Modal
          visible={isEditingGoalInRun}
          transparent
          animationType="fade"
          onRequestClose={() => setIsEditingGoalInRun(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.modalBg}
          >
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.card || (isDark ? "#1F1E1D" : "#FFFFFF"),
                  borderColor: isDark ? "rgba(255,255,255,0.1)" : "#EFE5D8",
                  borderWidth: 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.modalTitle,
                  { color: colors.ink || (isDark ? "#F5EDE4" : "#2B211C"), marginBottom: 8 },
                ]}
              >
                {t("home.renameFocusTitle", "修改专注目标")}
              </Text>
              <TextInput
                style={{
                  height: 48,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  fontSize: 15,
                  backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#FAF4EC",
                  color: colors.ink || (isDark ? "#F5EDE4" : "#2B211C"),
                  borderWidth: 1,
                  borderColor: isDark ? "rgba(255,255,255,0.12)" : "#EADFD0",
                  marginBottom: 20,
                }}
                value={runGoalDraft}
                onChangeText={setRunGoalDraft}
                placeholder={t("pomodoro.notePlaceholder", "具体做什么？（选填）")}
                placeholderTextColor={isDark ? "#7A6F66" : "#A6988D"}
                maxLength={30}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={saveGoalInRun}
              />
              <View style={styles.customDurBtnRow}>
                <TouchableOpacity
                  style={[
                    styles.customDurBtnCancel,
                    {
                      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#FAF4EC",
                      borderColor: isDark ? "rgba(255,255,255,0.1)" : "#EADFD0",
                    },
                  ]}
                  onPress={() => setIsEditingGoalInRun(false)}
                >
                  <Text
                    style={[
                      styles.customDurBtnCancelText,
                      { color: isDark ? "#D5C7BA" : "#6B5B4F" },
                    ]}
                  >
                    {t("common.cancel")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.customDurBtnConfirm,
                    { backgroundColor: colors.primary || "#C63D31" },
                  ]}
                  onPress={saveGoalInRun}
                >
                  <Text style={styles.customDurBtnConfirmText}>{t("common.save")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* 放弃专注三选项底部弹层 */}
        <AbandonActionModal
          visible={showAbandonModal}
          onClose={handleModalContinue}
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
      <FocusIdleView
        isDark={isDark}
        colors={colors}
        t={t}
        durationMin={durationMin}
        onSelectDuration={handleDurationPreset}
        panGesture={panGesture}
        animatedTomatoStyle={animatedTomatoStyle}
        stageHintText={stageHintText}
        todayCount={todaySummary.count}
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
        visible={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        focusSessions={todayFocusRecords}
        onUpdateFocusSession={onUpdateFocusSession}
        onDeleteFocusSession={onDeleteFocusSession}
        onGoInsights={onGoInsights}
      />

      {/* 通知权限铺垫对话框 */}
      <Modal
        visible={showPermDialog}
        transparent
        animationType="fade"
        onRequestClose={handleDismissPermAndStart}
      >
        <View style={styles.modalBg}>
          <View
            style={[
              styles.permDialogCard,
              {
                backgroundColor: isDark ? "#231B18" : "#FFFFFF",
                borderColor: isDark ? "#3D312A" : "#EFE8DE",
              },
            ]}
          >
            <View style={styles.permDialogIconWrap}>
              <Ionicons name="notifications-outline" size={32} color="#D93A2B" />
            </View>
            <Text style={[styles.permDialogTitle, { color: isDark ? "#F5EDE4" : "#2B211C" }]}>
              {t("pomodoro.permDialogTitle", "开启专注到期提醒")}
            </Text>
            <Text style={[styles.permDialogDesc, { color: isDark ? "#A6988D" : "#6B5B4F" }]}>
              {t("pomodoro.permDialogDesc", "仅在番茄钟到期或休息结束时提醒，不发送任何无关通知")}
            </Text>
            <TouchableOpacity
              style={styles.permDialogPrimaryBtn}
              onPress={handleAllowPermAndStart}
              activeOpacity={0.8}
            >
              <Text style={styles.permDialogPrimaryBtnText}>
                {t("pomodoro.permAllow", "允许提醒")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.permDialogLaterBtn}
              onPress={handleDismissPermAndStart}
              activeOpacity={0.7}
            >
              <Text style={[styles.permDialogLaterBtnText, { color: isDark ? "#8C7D73" : "#8C7D73" }]}>
                {t("pomodoro.permLater", "以后再说")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Toast 提示 */}
      {toast.visible && (
        <View style={styles.toastWrap} pointerEvents="none">
          <View style={styles.toastCard}>
            <Text style={styles.toastText}>{toast.message}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  idleRoot: {
    flex: 1,
    alignSelf: 'stretch',
  },
  idleScrollContent: {
    flexGrow: 1,
    paddingTop: 8,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 100,
  },
  toastCard: {
    minWidth: 220,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: 'rgba(43, 31, 26, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
    textAlign: 'center',
  },

  // 2. 今日摘要行
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 4,
    marginBottom: 8,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#B33427',
  },
  summaryTextEmpty: {
    color: '#A6988D',
    fontWeight: '500',
  },

  // 3. 分类标题行
  catHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    minHeight: 28,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2B211C',
  },
  helpLink: {
    fontSize: 13,
    color: '#8C7D73',
    fontWeight: '500',
  },

  // 4. 分类横向滚动条（紧凑连接目标输入框）
  catScrollWrapper: {
    position: 'relative',
    width: '100%',
    minHeight: 44,
    marginBottom: 10,
  },
  // 4.4 最近任务名快捷选择芯片
  recentGoalsWrap: {
    width: '100%',
    marginBottom: 8,
  },
  recentGoalsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  recentGoalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  recentGoalChipText: {
    fontSize: 12,
    maxWidth: 160,
  },
  // 4.5 目标备注输入框
  noteInputWrap: {
    width: '100%',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  noteInputCard: {
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  pencilIcon: {
    marginRight: 8,
  },
  noteInputText: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
    fontWeight: '500',
  },
  catScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  catFadeRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 24,
    backgroundColor: 'transparent',
  },
  catChip: {
    minHeight: 38,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EADFD0',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 7,
  },
  catChipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  catChipLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#2B211C',
  },

  // 5. 番茄计时器放大居中（在分类区与时长档位之间垂直居中，小屏自适应）
  idleDialArea: {
    flex: 1,
    width: '100%',
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 24,
  },
  tomatoBox: {
    width: 240,
    height: 240,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idleDialCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '57.5%',
    transform: [{ translateY: -30 }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  idleDialMinutes: {
    fontWeight: '700',
    color: '#1F2B14',
  },
  idleDialUnitText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2B14',
    marginTop: 1,
  },
  slideHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 8,
  },
  slideHintText: {
    fontSize: 12,
    fontWeight: '500',
  },

  // 底部操作区总容器（整体下移靠近开始按钮）
  bottomControlsWrap: {
    width: '100%',
    marginTop: 'auto',
    paddingBottom: 4,
  },

  // 6. 时长快捷档位
  durGrid: {
    width: '100%',
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 6,
    marginBottom: 16,
  },
  durPill: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EADFD0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durPillActive: {
    borderColor: '#C63D31',
    backgroundColor: '#FFF1EC',
  },
  durPillText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#2B211C',
  },
  durPillTextActive: {
    fontWeight: '700',
    color: '#B33427',
  },
  durPillCustom: {
    flex: 1.15,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C9B8A8',
    borderStyle: 'dashed',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durPillCustomActive: {
    borderStyle: 'solid',
    borderColor: '#C63D31',
    backgroundColor: '#FFF1EC',
  },
  durPillCustomText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#5E4F44',
  },
  durPillCustomTextActive: {
    fontWeight: '700',
    color: '#B33427',
  },

  // 8. 开始按钮（下移贴近底部单手拇指热区，长按 1 秒开始进度填充）
  startBtnBottomWrap: {
    width: '100%',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  startBtn: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: '#C63D31',
    overflow: 'hidden',
  },
  startBtnInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    position: 'relative',
  },
  startBtnFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#8E2A20',
  },
  startBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // 专注中页面
  runningContainer: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  runningScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  runTopWrap: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 8,
    gap: 8,
  },
  runCountText: {
    fontSize: 13,
    color: '#6B5B4F',
  },
  runCatCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFE5D8',
    maxWidth: '88%',
  },
  runCatName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2B211C',
  },
  runGoalText: {
    fontSize: 15,
    color: '#5E4F44',
    flexShrink: 1,
  },
  runTomatoWrap: {
    width: '100%',
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  runTimerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  runClockText: {
    fontSize: 68,
    fontWeight: '700',
    lineHeight: 72,
    fontVariant: ['tabular-nums'],
    color: '#2B211C',
  },
  runStageText: {
    fontSize: 14,
    color: '#6B5B4F',
    marginTop: 4,
  },
  add5MinWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  add5MinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 32,
  },
  add5MinText: {
    fontSize: 13,
    fontWeight: '600',
  },
  runControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginTop: 24,
    marginBottom: 20,
  },
  runQuitBtn: {
    minWidth: 104,
    height: 56,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9C9BA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  runQuitBtnText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#5E4F44',
  },
  runPauseBtn: {
    minWidth: 160,
    height: 64,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: '#C63D31',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  runPauseBtnText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  runAmbientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFE5D8',
    marginTop: 10,
  },
  runAmbientText: {
    fontSize: 13,
    color: '#6B5B4F',
    fontWeight: '500',
  },
  ambientStripWrap: {
    width: '100%',
    marginTop: 10,
    marginBottom: 20,
  },
  ambientStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  ambientStripChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 38,
  },
  ambientStripChipActive: {
    backgroundColor: '#C63D31',
    borderColor: '#C63D31',
  },
  ambientStripChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  ambientStripChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // 收获页面
  doneContainer: {
    flex: 1,
    alignSelf: 'stretch',
  },
  doneScroll: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  harvestVisualWrap: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginTop: 10,
    marginBottom: 8,
  },
  burstDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  harvestTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2B211C',
    marginTop: 6,
  },
  harvestSub: {
    fontSize: 13,
    color: '#5E4F44',
    marginTop: 4,
  },
  harvestTaskText: {
    fontSize: 13,
    color: '#5E4F44',
    marginTop: 2,
  },
  postCatHint: {
    fontSize: 12,
    color: '#5E4F44',
    marginTop: 12,
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  catGridDone: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catBtnDone: {
    width: '31.5%',
    height: 42,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EADFD0',
    gap: 8,
    paddingHorizontal: 4,
  },
  catBtnDoneSelected: {
    borderColor: '#C63D31',
    borderWidth: 1.5,
    backgroundColor: '#FFF1EC',
  },
  catBtnDoneText: {
    fontSize: 13,
    color: '#2B211C',
    fontWeight: '500',
  },
  catBtnDoneTextSelected: {
    fontWeight: '700',
  },
  doneBtnGroup: {
    width: '100%',
    marginTop: 14,
    gap: 8,
  },
  doneSaveBtn: {
    width: '100%',
    height: 52,
    borderRadius: 999,
    backgroundColor: '#C63D31',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneSaveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  doneRestBtn: {
    width: '100%',
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneRestBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  doneOnlySaveBtn: {
    width: '100%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  doneOnlySaveBtnText: {
    fontSize: 14,
    fontWeight: '500',
  },

  // 休息中
  restContainer: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  restContent: {
    width: '100%',
    alignItems: 'center',
  },
  restTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 24,
  },
  restTimerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  restBreatheRing: {
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restTimer: {
    fontSize: 54,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  restHint: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 36,
    paddingHorizontal: 20,
  },
  restSkipBtn: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EADFD0',
    backgroundColor: '#FFFFFF',
  },
  restSkipBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6B5B4F',
  },

  // 模态弹窗
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#2B211C',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalRow: {
    marginBottom: 12,
    backgroundColor: '#FAF4EC',
    padding: 12,
    borderRadius: 12,
  },
  modalRowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2B211C',
    marginBottom: 4,
  },
  modalRowDesc: {
    fontSize: 13,
    color: '#6B5B4F',
    lineHeight: 18,
  },
  modalClose: {
    marginTop: 10,
    backgroundColor: '#C63D31',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalCloseText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  ambientGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 10,
  },
  ambientOption: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#FAF4EC',
    borderWidth: 1,
    borderColor: '#EADFD0',
  },
  ambientOptionActive: {
    backgroundColor: '#FFF1EC',
    borderColor: '#C63D31',
  },
  ambientOptionText: {
    fontSize: 14,
    color: '#2B211C',
    fontWeight: '500',
  },
  customDurDialog: {
    width: '85%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
  },
  customDurInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 18,
  },
  customDurInput: {
    width: 100,
    height: 48,
    borderWidth: 1.5,
    borderColor: '#C63D31',
    borderRadius: 14,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    color: '#2B211C',
  },
  customDurBtnRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  customDurBtnCancel: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FAF4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customDurBtnCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2B211C',
  },
  customDurBtnConfirm: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#C63D31',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customDurBtnConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  // 5 秒撤销条
  undoBarWrap: {
    width: '100%',
    paddingHorizontal: 20,
    marginBottom: 10,
    alignItems: 'center',
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  undoBarText: {
    fontSize: 13,
    fontWeight: '600',
    marginRight: 10,
  },
  undoBtn: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(217, 58, 43, 0.12)',
  },
  undoBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D93A2B',
  },
  // 权限被拒轻提示条
  permBanner: {
    marginHorizontal: 20,
    marginBottom: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  permBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  permBannerBtn: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  // 权限说明对话框
  permDialogCard: {
    width: 290,
    borderRadius: 22,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  permDialogIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(217, 58, 43, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  permDialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  permDialogDesc: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
  permDialogPrimaryBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#D93A2B',
    alignItems: 'center',
    marginBottom: 8,
  },
  permDialogPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  permDialogLaterBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  permDialogLaterBtnText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
