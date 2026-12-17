import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Vibration,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  saveRecord,
  updateRecord,
  deleteRecord,
  updateTripName,
  getLastMode,
} from '../storage/store';
import { computePathStats, placeKey } from '../utils/stats';
import { groupTripRecords } from '../utils/travelRules';
import { getTimeContextPlaceOptions } from '../utils/travelInsights';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { refreshTravelWidgets } from '../utils/widgetRefresh';
import { notifyDataChanged } from '../backup/schedule';
import RouteMapScreen from './RouteMapScreen';
import TripReceiptModal from '../components/TripReceiptModal';
import BackfillModal from '../components/BackfillModal';
import UndoBar from '../components/travel/UndoBar';
import PointEditSheet from '../components/travel/PointEditSheet';
import SegmentModeSheet from '../components/travel/SegmentModeSheet';
import TripRenameModal from '../components/travel/TripRenameModal';
import { useTripCheckIn } from './home/useTripCheckIn';
import TravelScene from './home/TravelScene';
import { makeRecordId } from '../services/quickCheckIn';
import FirstUseTip from './home/FirstUseTip';
import { useHomeData } from './home/HomeData';

const LOCATION_MESSAGES = {
  pending: 'home.locPending',
  permission: 'home.locDenied',
  'services-off': 'home.locServices',
  timeout: 'home.locFailed',
  'no-address': 'travel_noAddress',
};

export default function TravelScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { t, formatDate } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { today: records, trips, history, loadedAt, loadToday, tipsEnabled } = useHomeData();
  const activeTripId = trips.find((trip) => trip.isActive)?.id ?? null;
  const commonPlaces = useMemo(() => getTimeContextPlaceOptions(history.records, 6, loadedAt), [history.records, loadedAt]);
  const pathStats = useMemo(() => computePathStats(history.records), [history.records]);
  const estimate = useMemo(() => {
    const last = records[records.length - 1];
    if (!last) return null;
    const key = placeKey(last);
    const match = pathStats.find((path) => path.fromKey === key);
    return match ? { locationName: match.toName, estimatedSec: match.medianSec } : null;
  }, [records, pathStats]);
  const [mode, setMode] = useState('walk');

  // 弹窗与抽屉状态
  const [renameTripTarget, setRenameTripTarget] = useState(/** @type {any} */ (null));
  const [renameTarget, setRenameTarget] = useState(/** @type {any} */ (null));
  const [backfill, setBackfill] = useState(/** @type {{mode: string, timestamp?: number, tripId?: string} | null} */ (null));
  const [segmentTarget, setSegmentTarget] = useState(/** @type {any} */ (null));
  const [mapTrip, setMapTrip] = useState(/** @type {any} */ (null));
  const [receiptTrip, setReceiptTrip] = useState(/** @type {any} */ (null));

  // 出行打卡与定位 Hook
  const {
    loading,
    success,
    locStatus,
    clearLocation,
    locationRecordId,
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
  } = useTripCheckIn({
    mode,
    activeTripId,
    loadToday,
    t,
  });

  // 初始化上次出行方式
  useEffect(() => {
    (async () => setMode(await getLastMode()))();
  }, []);

  // ---- 打卡点编辑抽屉 ----
  const savingPoint = React.useRef(false);
  const handleSavePointEdit = async (data) => {
    if (!data?.id || savingPoint.current) return;
    const changedTime = data.timestamp !== renameTarget?.timestamp;
    savingPoint.current = true;
    try {
      await updateRecord(data.id, {
        locationName: data.locationName,
        mode: data.mode,
        ...(changedTime ? { timestamp: data.timestamp } : {}),
      });
    } catch (error) {
      Alert.alert(t(error.message === 'POINT_DATE' ? 'travel_sameDayOnly' : 'home.failBody'));
      return;
    } finally {
      savingPoint.current = false;
    }
    if (changedTime) dismissUndo();
    notifyDataChanged();
    if (locStatus === 'no-address' && data.locationName) clearLocation(data.id);
    setRenameTarget(null);
    if (changedTime) await reconcileTripReminder();
    await loadToday();
    refreshTravelWidgets();
  };

  const handleDeletePoint = async (id) => {
    if (!id) return;
    await deleteRecord(id);
    clearLocation(id);
    setRenameTarget(null);
    await loadToday();
    refreshTravelWidgets();
  };

  const handleModalEndTrip = () => {
    if (renameTarget?.tripId) handleDirectEndTrip(renameTarget.tripId);
    setRenameTarget(null);
  };

  // ---- 行内快捷设常用地点 ----
  const handleQuickName = async (recordId, placeName) => {
    await updateRecord(recordId, { locationName: placeName });
    if (locStatus === 'no-address') clearLocation(recordId);
    await loadToday();
    refreshTravelWidgets();
  };

  // ---- 行程重命名 ----
  const handleSaveTripName = async (tripId, name) => {
    await updateTripName(tripId, name);
    setRenameTripTarget(null);
    await loadToday();
  };

  // ---- 补记打卡（BackfillModal） ----
  const handleSaveBackfill = async (data) => {
    try {
      const id = makeRecordId();
      await saveRecord({
        id,
        timestamp: data.timestamp,
        tripId: data.tripId,
        locationName: data.locationName,
        lat: null,
        lng: null,
        mode: data.mode,
      });
      Vibration.vibrate(25);
      setBackfill(null);
      await loadToday();
      refreshTravelWidgets();
      notifyDataChanged();
    } catch (e) {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
    }
  };

  // ---- 修改路段出行方式 ----
  const handleConfirmSegmentMode = async (newMode) => {
    if (!segmentTarget) return;
    await updateRecord(segmentTarget.id, { mode: newMode });
    setSegmentTarget(null);
    await loadToday();
    refreshTravelWidgets();
  };

  // ---- 统计计算 ----
  const dateStr = formatDate(new Date());

  const travelRecords = records;
  const travelCount = travelRecords.length;

  const tripGroups = useMemo(() => {
    const names = new Map(trips.map((trip) => [trip.id, trip.name]));
    return groupTripRecords(travelRecords)
      .sort((a, b) => b.startTs - a.startTs)
      .map((group) => ({ ...group, name: names.get(group.tripId) || null }));
  }, [travelRecords, trips]);

  const travelDurationSec = useMemo(() => {
    if (travelRecords.length < 2) return 0;
    const minT = Math.min(...travelRecords.map((r) => r.timestamp));
    const maxT = Math.max(...travelRecords.map((r) => r.timestamp));
    return Math.max(0, Math.round((maxT - minT) / 1000));
  }, [travelRecords]);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Text style={styles.title}>{t('tab_travel')}</Text>
        <Text style={styles.date}>{dateStr}</Text>
      </View>
      {locStatus && records.some(record => record.id === locationRecordId) && (
        <TouchableOpacity style={[styles.location, { backgroundColor: locStatus === 'pending' ? colors.chip : colors.warnBg }]}
          accessibilityRole={locStatus === 'pending' ? 'text' : 'button'}
          disabled={locStatus === 'pending'} onPress={handleLocBarPress}>
          {locStatus === 'pending' && <ActivityIndicator color={colors.primary} />}
          <Text accessibilityLiveRegion="polite" style={{
            color: locStatus === 'pending' ? colors.ink : colors.warn, fontSize: 14, flex: 1,
          }}>
            {t('travel_saved')} · {t(LOCATION_MESSAGES[locStatus] || 'travel_unavailable')}
          </Text>
        </TouchableOpacity>
      )}

      <TravelScene
        tip={tipsEnabled && !history.records.length && <FirstUseTip task="travel" />}
        tripGroups={tripGroups}
        estimate={estimate}
        travelCount={travelCount}
        travelDurationSec={travelDurationSec}
        mode={mode}
        setMode={setMode}
        activeTripId={activeTripId}
        commonPlaces={commonPlaces}
        loading={loading}
        success={success}
        checkinScale={checkinScale}
        chargeProgress={chargeProgress}
        onCheckinPressIn={handleCheckinPressIn}
        onCheckinPressOut={handleCheckinPressOut}
        onCheckinPress={handleCheckinPress}
        onCheckinLongPress={handleCheckinLongPress}
        onOpenBackfill={() => setBackfill({ mode })}
        onRenamePoint={setRenameTarget}
        onShowMap={setMapTrip}
        onShowReceipt={setReceiptTrip}
        onChangeSegmentMode={setSegmentTarget}
        onEndTrip={handleDirectEndTrip}
        onRenameTrip={setRenameTripTarget}
        onAddStopBetween={setBackfill}
        onQuickName={handleQuickName}
        onDeleteRecord={handleDeletePoint}
      >
        <UndoBar
          visible={!!undoAction}
          message={undoAction?.message}
          onUndo={handleUndo}
          key={undoAction?.expiresAt}
          onDismiss={dismissUndo}
        />
      </TravelScene>

      {backfill && (
        <BackfillModal
          visible={focused}
          onClose={() => setBackfill(null)}
          onSave={handleSaveBackfill}
          commonPlaces={commonPlaces}
          initial={backfill}
        />
      )}

      {/* 打卡点分层编辑抽屉 */}
      <PointEditSheet
        visible={focused && !!renameTarget}
        record={renameTarget}
        commonPlaces={commonPlaces}
        hasActiveTrip={activeTripId !== null && renameTarget?.tripId === activeTripId}
        onSave={handleSavePointEdit}
        onDelete={handleDeletePoint}
        onEndTrip={handleModalEndTrip}
        onClose={() => setRenameTarget(null)}
      />

      {/* 修改路段出行方式抽屉 */}
      <SegmentModeSheet
        visible={focused && !!segmentTarget}
        currentMode={segmentTarget?.mode || 'walk'}
        onSelectMode={handleConfirmSegmentMode}
        onClose={() => setSegmentTarget(null)}
      />

      {/* 行程命名弹窗 */}
      <TripRenameModal
        visible={focused && !!renameTripTarget}
        trip={renameTripTarget}
        onSave={handleSaveTripName}
        onClose={() => setRenameTripTarget(null)}
      />

      {/* 轨迹地图模态框 */}
      {mapTrip && (
        <RouteMapScreen
          visible={focused && !!mapTrip}
          tripRecords={mapTrip?.records || []}
          onClose={() => setMapTrip(null)}
        />
      )}

      {/* 行程小票模态框 */}
      {receiptTrip && (
        <TripReceiptModal
          visible={focused && !!receiptTrip}
          trip={receiptTrip}
          onClose={() => setReceiptTrip(null)}
        />
      )}
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    header: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    title: {
      fontSize: 26,
      fontWeight: '800',
      color: colors.ink,
      lineHeight: 32,
    },
    date: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.ink3,
      marginTop: 2,
    },
    location: {
      flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48,
      marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 14,
    },
  });
