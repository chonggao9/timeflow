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
  routeCheckIn, adjustRoute, undoTripAction,
  endTrip,
  setLastMode,
} from '../../storage/store';
import { hasPermission, requestForegroundPermission, servicesEnabled } from '../../utils/location';
import { makeRecordId, quickCheckIn, fillCheckInLocation, retryCheckInLocation } from '../../services/quickCheckIn';
import { notifyDataChanged } from '../../backup/schedule';
import { scheduleTripReminder, cancelTripReminder } from '../../services/tripNotifications';

/**
 * @typedef {import('../../types').UndoState} UndoState
 * @typedef {import('../../types').TransportMode} TransportMode
 */

/**
 * @param {Object} params
 * @param {boolean} [params.reduced]
 * @param {TransportMode | string} params.mode
 * @param {import('../../types').Guidance | null} [params.guide]
 * @param {string | null} params.activeTripId
 * @param {(committed?: boolean, options?: {waitForAlert: boolean}) => Promise<any>} params.loadToday
 * @param {(key: string, defaultVal?: any, opt?: any) => string} params.t
 */
export function useTripCheckIn({ reduced = false, mode, guide, activeTripId, loadToday, t }) {
  const [blocked, setBlocked] = useState(false);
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
  const [reverting, setReverting] = useState(false);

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
      const updated = !reason || reason === 'no-address';
      if (updated) notifyDataChanged();
      if (seq !== fillSeqRef.current) return;
      setLocStatus(reason || null);
      if (updated) {
        await loadToday(true);
      }
    } catch {
      if (seq === fillSeqRef.current) setLocStatus('unavailable');
    }
  }, [loadToday]);

  // ---- 行程提醒对账逻辑 ----
  const reconcileTripReminder = useCallback(() =>
    scheduleTripReminder(t('notification.tripReminderTitle'), t('notification.tripReminderBody')), [t]);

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
              notifyDataChanged();
              await loadToday(true);
            }
          }
        }
      }
    });
    return () => sub.remove();
  }, [loadToday, reconcileTripReminder]);

  // 一键打卡（轻按打卡，长按结束行程）
  /** @param {boolean} [isEndTrip] @param {import('../../types').RouteTemplate|null} [route] @param {boolean} [temporary] */
  const handleCheckIn = useCallback(async (isEndTrip = false, route = null, temporary = false) => {
    if (checkingInRef.current || undoing.current) return;
    checkingInRef.current = true;
    setBlocked(true);
    setLoading(true);
    const endTripId = isEndTrip ? activeTripId : null;
    setUndoAction(null);
    let saved = false;
    let showUntil = 0;
    try {
      const targetMode = /** @type {TransportMode} */ (mode);
      const guided = route || guide ? await routeCheckIn(
        { id: makeRecordId(), timestamp: Date.now(), mode: targetMode },
        { route: route || undefined, guide: guide || undefined, temporary, end: isEndTrip }) : null;
      const { id, tripId } = guided || await quickCheckIn({ mode: targetMode, endTripId });
      saved = true;
      fillSeqRef.current++;
      locTargetRef.current = id;
      setLocStatus('pending');
      if (!guided) await setLastMode(mode).catch(() => {});

      const didEndTrip = guided ? guided.undo.type === 'endTrip' : !!endTripId;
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

      notifyDataChanged();
      showUntil = Date.now() + (didEndTrip ? 1500 : 1200);

      await requestForegroundPermission().catch(() => false);
      if (id === locTargetRef.current) fillLocation(id);

      // 系统权限弹窗消失后才开始计时。
      setUndoAction({
        ...guided?.undo,
        type: didEndTrip ? 'endTrip' : 'checkin',
        recordId: id,
        tripId,
        expiresAt: Date.now() + 5000,
        message: didEndTrip ? t('trip.undoEnded') : t('trip.undoCheckIn'),
      });
      await loadToday(true);
    } catch (e) {
      setLoading(false);
      Vibration.vibrate([0, 40, 30, 40]);
      if (saved) Alert.alert(t('checkin.done'), t('trip.refreshHint'));
      else {
        if (guide || route) await loadToday();
        Alert.alert(t('home.failTitle'), t(guide || route ? 'trip.refreshHint' : 'home.failBody'));
      }
    } finally {
      const release = () => {
        checkingInRef.current = false;
        setBlocked(false);
        setSuccess(false);
      };
      const remaining = showUntil - Date.now();
      if (remaining > 0) setTimeout(release, remaining);
      else release();
    }
  }, [activeTripId, guide, mode, loadToday, t, fillLocation]);

  const changeTarget = useCallback(async (index, value) => {
    if (!guide || checkingInRef.current || undoing.current) return;
    checkingInRef.current = true;
    setBlocked(true);
    try {
      await adjustRoute(guide, index, value);
      setUndoAction(null);
    } catch {
      Alert.alert(t('trip.refreshHint'));
    } finally {
      try {
        await loadToday();
      } finally {
        checkingInRef.current = false;
        setBlocked(false);
      }
    }
  }, [guide, loadToday, t]);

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
    if (reduced) return;
    Animated.spring(checkinScale, {
      toValue: 0.97,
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
  }, [reduced, loading, success, checkinScale, chargeProgress, activeTripId]);

  const handleCheckinPressOut = useCallback(() => {
    if (reduced) return;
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
  }, [reduced, checkinScale, chargeProgress]);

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
  const handleDirectEndTrip = useCallback(async (tripId, onEnded) => {
    if (loading || success) return;
    if (checkingInRef.current || undoing.current) return;
    checkingInRef.current = true;
    setLoading(true);
    try {
      if (!await endTrip(tripId, guide?.revision ?? null)) {
        await loadToday();
        return;
      }
      onEnded();
      setUndoAction(null);
      await cancelTripReminder();
      notifyDataChanged();
      // 刷新和失败弹窗结束后，撤销按钮才可用。
      await loadToday(true, { waitForAlert: true });
      setUndoAction({
        type: 'endTrip',
        guide: guide || undefined,
        tripId,
        expiresAt: Date.now() + 5000,
        message: t('trip.undoEnded'),
      });
    } catch {
      Alert.alert(t('trip.end'), t('trip.refreshHint'));
    } finally {
      checkingInRef.current = false;
      setLoading(false);
    }
  }, [guide, loadToday, t, loading, success]);

  const dismissUndo = useCallback(() => setUndoAction(null), []);
  const handleUndo = useCallback(async () => {
    if (!undoAction || undoing.current || loading) return;
    undoing.current = true;
    setReverting(true);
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
      notifyDataChanged();
      await reconcileTripReminder();
      await loadToday(true);
    } catch {
      Alert.alert(t('trip.undoUnavailable'), t('trip.refreshHint'));
    } finally {
      undoing.current = false;
      setReverting(false);
    }
  }, [undoAction, loading, loadToday, t, reconcileTripReminder, clearLocation]);

  return {
    blocked: blocked || reverting,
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
    handleCheckIn, changeTarget,
  };
}
