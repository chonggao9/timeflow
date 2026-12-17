// @ts-check
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Animated,
  Easing,
  Alert,
  Vibration,
  Linking,
  Platform,
  AppState,
} from 'react-native';
import {
  undoTripAction,
  endTrip,
  setLastMode,
  getCurrentTripId,
  getTodayRecords,
} from '../../storage/store';
import { hasPermission, requestForegroundPermission, servicesEnabled } from '../../utils/location';
import { refreshTravelWidgets } from '../../utils/widgetRefresh';
import { quickCheckIn, fillCheckInLocation, retryCheckInLocation } from '../../services/quickCheckIn';
import { notifyDataChanged } from '../../backup/schedule';
import { scheduleTripReminder, cancelTripReminder, REMINDER_DELAY_SEC } from '../../services/tripNotifications';

/**
 * @typedef {import('../../types').UndoState} UndoState
 * @typedef {import('../../types').TransportMode} TransportMode
 */

/**
 * @param {Object} params
 * @param {TransportMode | string} params.mode
 * @param {string | null} params.activeTripId
 * @param {() => Promise<any>} params.loadToday
 * @param {(key: string, defaultVal?: any, opt?: any) => string} params.t
 */
export function useTripCheckIn({ mode, activeTripId, loadToday, t }) {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(/** @type {boolean | 'ended'} */ (false));

  const [undoAction, setUndoAction] =
    /** @type {[UndoState | null, import('react').Dispatch<import('react').SetStateAction<UndoState | null>>]} */ (
      useState(null)
    );

  const [locStatus, setLocStatus] = useState(/** @type {string | null} */ (null));
  const locTargetRef = useRef(/** @type {string | null} */ (null));
  const fillSeqRef = useRef(0);
  const checkingInRef = useRef(false);
  const undoing = useRef(false);

  // 主打卡按钮物理下潜与环形蓄力充能进度
  const checkinScale = useRef(new Animated.Value(1)).current;
  const chargeProgress = useRef(new Animated.Value(0)).current;
  const isChargingLongRef = useRef(false);

  const clearLocation = useCallback((id) => {
    if (id !== locTargetRef.current) return;
    fillSeqRef.current++;
    locTargetRef.current = null;
    setLocStatus(null);
  }, []);

  const fillLocation = useCallback(async (id, retry = false) => {
    const seq = ++fillSeqRef.current;
    locTargetRef.current = id;
    setLocStatus('pending');
    try {
      const reason = await (retry ? retryCheckInLocation(id) : fillCheckInLocation(id));
      if (seq !== fillSeqRef.current) return;
      setLocStatus(reason || null);
      if (!reason || reason === 'no-address') {
        await loadToday();
        refreshTravelWidgets();
      }
    } catch {
      if (seq === fillSeqRef.current) setLocStatus('unavailable');
    }
  }, [loadToday]);

  // ---- 行程提醒对账逻辑 ----
  // 残留缺口说明：
  // 由于桌面小组件运行在独立进程（Android AppWidgetProvider），无法直接调用 Expo Notifications 调度原生提醒；
  // 当用户在桌面小组件打卡顺延行程后，若 App 一直未打开，此前在 App 进程排期的旧提醒仍会误弹。
  // 只有当用户打开或切回 App 时，此处的对账逻辑才会触发，读取最新打卡时间并重新校准/顺延定时提醒。
  const reconcileTripReminder = useCallback(async () => {
    try {
      const activeTripId = await getCurrentTripId();
      if (!activeTripId) {
        await cancelTripReminder();
        return;
      }
      const today = await getTodayRecords();
      const tripRecords = today.filter((r) => r.tripId === activeTripId);
      if (!tripRecords.length) {
        await cancelTripReminder();
        return;
      }
      const lastRecord = tripRecords[tripRecords.length - 1];
      const elapsedSec = (Date.now() - lastRecord.timestamp) / 1000;
      const remainingSec = REMINDER_DELAY_SEC - elapsedSec;
      if (remainingSec > 0) {
        await scheduleTripReminder(
          t('notification.tripReminderTitle'),
          t('notification.tripReminderBody'),
          remainingSec
        );
      } else {
        await cancelTripReminder();
      }
    } catch (e) {}
  }, [t]);

  // 前台唤醒时静默补定位与行程提醒对账
  useEffect(() => {
    reconcileTripReminder();
    const sub = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'active') {
        reconcileTripReminder();
        const { today } = await loadToday();
        if (today && today.length) {
          const latest = today[today.length - 1];
          const age = Date.now() - latest.timestamp;
          if (
            latest.tripId != null &&
            (latest.lat == null || latest.lng == null) &&
            age >= 0 && age < 30_000
          ) {
            const result = await fillCheckInLocation(latest.id, true).catch(() => 'unavailable');
            if (!result || result === 'no-address') {
              if (latest.id === locTargetRef.current) setLocStatus(result || null);
              await loadToday();
            }
          }
        }
      }
    });
    return () => sub.remove();
  }, [loadToday, reconcileTripReminder]);

  // 一键打卡（轻按打卡，长按结束行程）
  const handleCheckIn = useCallback(async (isEndTrip = false) => {
    if (checkingInRef.current || undoing.current) return;
    checkingInRef.current = true;
    setLoading(true);
    const endTripId = isEndTrip ? activeTripId : null;
    setUndoAction(null);
    let saved = false;
    try {
      const targetMode = /** @type {TransportMode} */ (mode);
      const { id, tripId } = await quickCheckIn({ mode: targetMode, endTripId });
      saved = true;
      fillSeqRef.current++;
      locTargetRef.current = id;
      setLocStatus('pending');
      await setLastMode(mode).catch(() => {});

      const didEndTrip = !!endTripId;
      if (didEndTrip) {
        await cancelTripReminder();
      } else {
        await scheduleTripReminder(t('notification.tripReminderTitle'), t('notification.tripReminderBody'));
      }

      setLoading(false);
      setSuccess(didEndTrip ? 'ended' : true);
      if (didEndTrip) {
        Vibration.vibrate(40);
      } else {
        Vibration.vibrate(15);
      }

      refreshTravelWidgets();
      notifyDataChanged();
      setTimeout(() => setSuccess(false), didEndTrip ? 1500 : 1200);

      await requestForegroundPermission().catch(() => false);
      if (id === locTargetRef.current) fillLocation(id);

      // 系统权限弹窗消失后才开始计时。
      setUndoAction({
        type: didEndTrip ? 'endTrip' : 'checkin',
        recordId: id,
        tripId,
        expiresAt: Date.now() + 5000,
        message: didEndTrip ? t('trip.undoEnded') : t('trip.undoCheckIn'),
      });
      await loadToday();
    } catch (e) {
      setLoading(false);
      Vibration.vibrate([0, 40, 30, 40]);
      if (saved) Alert.alert(t('checkin.done'), t('trip.refreshHint'));
      else Alert.alert(t('home.failTitle'), t('home.failBody'));
    } finally {
      setTimeout(() => {
        checkingInRef.current = false;
      }, 1000);
    }
  }, [activeTripId, mode, loadToday, t, fillLocation]);

  const retrying = useRef(false);
  const handleLocBarPress = useCallback(async () => {
    const id = locTargetRef.current;
    if (!id || !locStatus || locStatus === 'pending' || retrying.current) return;
    retrying.current = true;
    try {
      if (locStatus === 'permission' && !await hasPermission()) {
        await Linking.openSettings();
      } else if (locStatus === 'services-off' && !await servicesEnabled()) {
        if (Platform.OS === 'android') await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
        else await Linking.openSettings();
      } else if (id === locTargetRef.current) {
        await fillLocation(id, true);
      }
    } catch {
      if (id === locTargetRef.current) setLocStatus('unavailable');
    } finally {
      retrying.current = false;
    }
  }, [locStatus, fillLocation]);

  // 主打卡按钮手势交互
  const handleCheckinPressIn = useCallback(() => {
    if (loading || success) return;
    isChargingLongRef.current = false;
    Animated.spring(checkinScale, {
      toValue: 0.95,
      friction: 6,
      tension: 140,
      useNativeDriver: true,
    }).start();

    chargeProgress.setValue(0);
    if (!activeTripId) return;
    Animated.timing(chargeProgress, {
      toValue: 1,
      duration: 650,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [loading, success, checkinScale, chargeProgress, activeTripId]);

  const handleCheckinPressOut = useCallback(() => {
    Animated.spring(checkinScale, {
      toValue: 1,
      friction: 5,
      tension: 100,
      useNativeDriver: true,
    }).start();

    Animated.timing(chargeProgress, {
      toValue: 0,
      duration: 160,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [checkinScale, chargeProgress]);

  const handleCheckinLongPress = useCallback(() => {
    if (loading || success) return;
    isChargingLongRef.current = true;
    handleCheckIn(true);
  }, [loading, success, handleCheckIn]);

  const handleCheckinPress = useCallback(() => {
    if (isChargingLongRef.current) return;
    handleCheckIn(false);
  }, [handleCheckIn]);

  // 显式结束当前行程
  const handleDirectEndTrip = useCallback((tripId) => {
    if (loading || success) return;
    Alert.alert(t('trip.endConfirmTitle', '结束当前行程？'), t('trip.endConfirmBody', '结束后，下次打卡将开启新的行程'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('trip.end', '结束行程'),
        style: 'destructive',
        onPress: async () => {
          if (checkingInRef.current || undoing.current) return;
          checkingInRef.current = true;
          setLoading(true);
          try {
            if (!await endTrip(tripId)) {
              await loadToday();
              return;
            }
            await cancelTripReminder();
            setUndoAction({
              type: 'endTrip',
              tripId,
              expiresAt: Date.now() + 5000,
              message: t('trip.undoEnded'),
            });
            await loadToday();
            refreshTravelWidgets();
            notifyDataChanged();
          } catch {
            Alert.alert(t('trip.end'), t('trip.refreshHint'));
          } finally {
            checkingInRef.current = false;
            setLoading(false);
          }
        },
      },
    ]);
  }, [loadToday, t, loading, success]);

  const dismissUndo = useCallback(() => setUndoAction(null), []);
  const handleUndo = useCallback(async () => {
    if (!undoAction || undoing.current || loading) return;
    undoing.current = true;
    setUndoAction(null);
    try {
      if (Date.now() >= undoAction.expiresAt || !await undoTripAction(undoAction)) {
        Alert.alert(t('trip.undoUnavailable'), t('trip.refreshHint'));
        await loadToday();
        return;
      }
      if (undoAction.recordId) clearLocation(undoAction.recordId);
      setSuccess(false);
      Vibration.vibrate(20);
      await reconcileTripReminder();
      await loadToday();
      refreshTravelWidgets();
      notifyDataChanged();
    } catch {
      Alert.alert(t('trip.undoUnavailable'), t('trip.refreshHint'));
    } finally {
      undoing.current = false;
    }
  }, [undoAction, loading, loadToday, t, reconcileTripReminder, clearLocation]);

  return {
    loading,
    success,
    locStatus,
    clearLocation,
    locationRecordId: locTargetRef.current,
    handleLocBarPress,
    undoAction,
    dismissUndo,
    reconcileTripReminder,
    handleUndo,
    checkinScale,
    chargeProgress,
    handleCheckinPressIn,
    handleCheckinPressOut,
    handleCheckinLongPress,
    handleCheckinPress,
    handleDirectEndTrip,
    handleCheckIn,
  };
}
