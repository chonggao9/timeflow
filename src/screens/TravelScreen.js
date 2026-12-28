import { Ionicons } from '@expo/vector-icons';
import { FeedbackMotion } from '../components/FeedbackMotion';
import { Btn, Dialog } from '../components/Controls';
import { Scene, Touch } from '../components/Surface';
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Vibration,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  saveRecord,
  updateRecord,
  deleteRecord,
  updateTripName,
} from '../storage/store';
import { formatLocalTime } from '../utils/dateUtils';
import { groupTripRecords, travelSeconds, isPlaceholderName } from '../utils/travelRules';
import { getTimeContextPlaceOptions } from '../utils/travelInsights';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { notifyDataChanged } from '../backup/schedule';
import RouteMapScreen from './RouteMapScreen';
import TripReceiptModal from '../components/TripReceiptModal';
import BackfillModal from '../components/BackfillModal';
import UndoBar from '../components/travel/UndoBar';
import PointEditSheet from '../components/travel/PointEditSheet';
import SegmentModeSheet from '../components/travel/SegmentModeSheet';
import TripRenameModal from '../components/travel/TripRenameModal';
import { useTripCheckIn } from './home/useTripCheckIn';
import { RouteRow } from '../components/travel/Routes';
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
  const { t } = useI18n();
  const { colors, reduced } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { today: records, guide, recentRoute, mode, setMode, trips, history, loadedAt, loadToday, tipsEnabled } = useHomeData();
  const activeTripId = trips.find((trip) => trip.isActive)?.id ?? null;
  const commonPlaces = useMemo(() => getTimeContextPlaceOptions(history.records, 6, loadedAt), [history.records, loadedAt]);

  // 同级弹层与抽屉统一互斥，保留打卡点编辑 → 结束确认的父子层级。
  const [overlay, setOverlay] = useState(/** @type {any} */ (null));
  const openOverlay = (kind, data) => setOverlay(current => current ?? { kind, data });
  const closeOverlay = kind => setOverlay(current => current?.kind === kind ? null : current);
  const renameTripTarget = overlay?.kind === 'renameTrip' ? overlay.data : null;
  const renameTarget = overlay?.kind === 'renamePoint' ? overlay.data : null;
  const backfill = overlay?.kind === 'backfill' ? overlay.data : null;
  const openBackfill = data => openOverlay('backfill', { ...data, id: makeRecordId() });
  const segmentTarget = overlay?.kind === 'segment' ? overlay.data : null;
  const [routesOpen, setRoutesOpen] = useState(false);
  const mapTrip = overlay?.kind === 'map' ? overlay.data : null;
  const receiptTrip = overlay?.kind === 'receipt' ? overlay.data : null;
  const endingTrip = overlay?.kind === 'endTrip' ? overlay.tripId
    : overlay?.kind === 'renamePoint' ? overlay.endingTrip : null;
  const modesOpen = overlay?.kind === 'modes';
  const routeOverlay = overlay?.kind === 'routes' || overlay?.kind === 'adjusting' ? overlay.kind : null;

  // 出行打卡与定位 Hook
  const {
    loading,
    blocked,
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
    handleDirectEndTrip, handleCheckIn, changeTarget,
  } = useTripCheckIn({
    reduced,
    guide,
    mode,
    activeTripId,
    loadToday,
    t,
  });

  // 定位状态提示条稳定后 3 秒自动收起（站点卡片仍保留无定位标记）
  useEffect(() => {
    if (!locStatus || locStatus === 'pending' || !locationRecordId) return undefined;
    const timer = setTimeout(() => {
      clearLocation(locationRecordId);
    }, 3000);
    timer?.unref?.();
    return () => clearTimeout(timer);
  }, [locStatus, locationRecordId, clearLocation]);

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
    closeOverlay('renamePoint');
    if (changedTime) await reconcileTripReminder();
    await loadToday(true);
  };

  const saveChange = async write => {
    try {
      await write();
      notifyDataChanged();
      return true;
    } catch {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
      return false;
    }
  };

  const handleDeletePoint = async (id) => {
    if (!id) return;
    if (!await saveChange(() => deleteRecord(id))) return;
    dismissUndo();
    reconcileTripReminder();
    clearLocation(id);
    closeOverlay('renamePoint');
    await loadToday(true);
  };

  // ---- 行内快捷设常用地点 ----
  const handleQuickName = async (recordId, placeName) => {
    if (!await saveChange(() => updateRecord(recordId, { locationName: placeName }))) return;
    if (locStatus === 'no-address') clearLocation(recordId);
    await loadToday(true);
  };

  // ---- 行程重命名 ----
  const handleSaveTripName = async (tripId, name) => {
    if (!await saveChange(() => updateTripName(tripId, name))) return;
    closeOverlay('renameTrip');
    await loadToday(true);
  };

  // ---- 补记打卡（BackfillModal） ----
  const handleSaveBackfill = async (data) => {
    if (!await saveChange(() => saveRecord({
      id: backfill.id,
      timestamp: data.timestamp,
      tripId: data.tripId,
      locationName: data.locationName,
      lat: null, lng: null, mode: data.mode,
    }))) return;
    closeOverlay('backfill');
    reconcileTripReminder();
    Vibration.vibrate(25);
    await loadToday(true);
  };

  // ---- 修改路段出行方式 ----
  const handleConfirmSegmentMode = async (newMode) => {
    if (!segmentTarget) return;
    if (!await saveChange(() => updateRecord(segmentTarget.id, { mode: newMode }))) return;
    closeOverlay('segment');
    await loadToday(true);
  };

  // ---- 统计计算 ----

  const travelRecords = records;
  const travelCount = travelRecords.length;

  const tripGroups = useMemo(() => {
    const names = new Map(trips.map((trip) => [trip.id, trip.name]));
    return groupTripRecords(travelRecords)
      .sort((a, b) => b.startTs - a.startTs)
      .map((group) => ({ ...group, name: names.get(group.tripId) || null }));
  }, [travelRecords, trips]);

  const activeStops = tripGroups.find(group => group.tripId === activeTripId)?.records;
  const lastStop = activeStops?.[activeStops.length - 1];
  const confirmEndTrip = () => {
    if (!lastStop || savingPoint.current || loading || blocked || success) return;
    setOverlay(current => {
      if (!current) return { kind: 'endTrip', tripId: activeTripId };
      if (current.kind === 'renamePoint' && !current.endingTrip) return { ...current, endingTrip: activeTripId };
      return current;
    });
  };
  const closeEndTrip = () => setOverlay(current => {
    if (!current) return null;
    if (current.kind === 'endTrip') return null;
    if (current.kind === 'renamePoint' && current.endingTrip) return { ...current, endingTrip: null };
    return current;
  });
  useEffect(() => {
    if (endingTrip && (!focused || endingTrip !== activeTripId || !lastStop)) closeEndTrip();
  }, [focused, endingTrip, activeTripId, lastStop]);

  const travelDurationSec = useMemo(() => travelSeconds(tripGroups), [tripGroups]);

  return (
    <Scene style={styles.screen}>
      <TravelScene
        covered={!!(routesOpen || overlay)}
        modesOpen={focused && modesOpen}
        onModesChange={open => open ? openOverlay('modes') : closeOverlay('modes')}
        tip={tipsEnabled && !history.hasRecords && <FirstUseTip task="travel" />}
        tripGroups={tripGroups}
        travelCount={travelCount}
        travelDurationSec={travelDurationSec}
        mode={guide?.mode || mode}
        guide={guide}
        routeRow={(!activeTripId || guide) && <RouteRow onCover={setRoutesOpen} guide={guide} recent={recentRoute}
          openOverlay={focused ? routeOverlay : null}
          onRequestOpen={kind => openOverlay(kind)}
          onRequestClose={closeOverlay}
          disabled={blocked || loading || !!success} places={commonPlaces} refresh={loadToday}
          onStart={route => handleCheckIn(false, route)} onTemporary={() => handleCheckIn(false, null, true)}
          onTarget={index => changeTarget(index)} />}
        setMode={guide ? value => changeTarget(guide.nextIndex, value) : setMode}
        activeTripId={activeTripId}
        commonPlaces={commonPlaces}
        blocked={blocked}
        loading={loading}
        success={success}
        arrivalId={locationRecordId}
        checkinScale={checkinScale}
        chargeProgress={chargeProgress}
        onCheckinPressIn={handleCheckinPressIn}
        onCheckinPressOut={handleCheckinPressOut}
        onCheckinPress={handleCheckinPress}
        onCheckinLongPress={handleCheckinLongPress}
        onOpenBackfill={() => openBackfill({ mode })}
        onRenamePoint={target => openOverlay('renamePoint', target)}
        onShowMap={trip => openOverlay('map', trip)}
        onShowReceipt={trip => openOverlay('receipt', trip)}
        onChangeSegmentMode={target => openOverlay('segment', target)}
        onEndTrip={confirmEndTrip}
        onRenameTrip={trip => openOverlay('renameTrip', trip)}
        onAddStopBetween={openBackfill}
        onQuickName={handleQuickName}
      >
        {locStatus && records.some(record => record.id === locationRecordId) && (
          <FeedbackMotion>
            <Touch style={[styles.location, { backgroundColor: locStatus === 'pending' ? colors.surfaceSecondary : colors.warnBg }]}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole={locStatus === 'pending' ? 'text' : 'button'}
              disabled={locStatus === 'pending'} onPress={handleLocBarPress}>
              {locStatus === 'pending' ? <ActivityIndicator size="small" color={colors.primary} /> :
                <Ionicons accessible={false} size={17} color={colors.warn}
                  name={locStatus === 'permission' || locStatus === 'services-off' ? 'settings-outline' : 'refresh'} />}
              <Text accessibilityLiveRegion="polite" style={{
                color: locStatus === 'pending' ? colors.textSecondary : colors.warn, fontSize: 12, lineHeight: 16, flex: 1,
              }}>
                {t('travel_saved')} · {t(LOCATION_MESSAGES[locStatus] || 'travel_unavailable')}
              </Text>
            </Touch>
          </FeedbackMotion>
        )}
        <UndoBar
          visible={!!undoAction}
          message={undoAction?.message}
          onUndo={handleUndo}
          expiresAt={undoAction?.expiresAt}
          onDismiss={dismissUndo}
        />
      </TravelScene>

      {backfill && (
        <BackfillModal
          visible={focused}
          onClose={() => closeOverlay('backfill')}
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
        isLastActiveStop={!!lastStop && renameTarget?.id === lastStop.id}
        onSave={handleSavePointEdit}
        onDelete={handleDeletePoint}
        onEndTrip={confirmEndTrip}
        onClose={() => closeOverlay('renamePoint')}
      />

      <Dialog visible={focused && !!endingTrip && endingTrip === activeTripId && !!lastStop}
        busy={loading} onClose={closeEndTrip}>
        {lastStop && endingTrip && <>
          <Text accessibilityRole="header" style={{ color: colors.textPrimary, fontSize: 19, fontWeight: '700' }}>
            {t('trip.endConfirmTitle')}
          </Text>
          <View style={{ backgroundColor: colors.surfaceSecondary, borderRadius: 14, padding: 14, gap: 6 }}>
            <Text style={{ color: colors.primaryStrong, fontWeight: '600', fontSize: 13 }}>{t('map.end')}</Text>
            <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 17 }}>
              {isPlaceholderName(lastStop.locationName) ? t('common.unnamed') : lastStop.locationName}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {formatLocalTime(lastStop.timestamp)} · {t('map.stops', { n: activeStops.length })}
            </Text>
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{t('trip.endConfirmBody')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Btn variant="secondary" label={t('common.cancel')} disabled={loading} onPress={closeEndTrip} />
            <Btn label={t('trip.end')} loading={loading} onPress={() => handleDirectEndTrip(endingTrip, () => {
              setOverlay(null);
            })} />
          </View>
        </>}
      </Dialog>

      {/* 修改路段出行方式抽屉 */}
      <SegmentModeSheet
        visible={focused && !!segmentTarget}
        currentMode={segmentTarget?.mode || 'walk'}
        onSelectMode={handleConfirmSegmentMode}
        onClose={() => closeOverlay('segment')}
      />

      {/* 行程命名弹窗 */}
      <TripRenameModal
        visible={focused && !!renameTripTarget}
        trip={renameTripTarget}
        onSave={handleSaveTripName}
        onClose={() => closeOverlay('renameTrip')}
      />

      {/* 轨迹地图模态框 */}
      {mapTrip && (
        <RouteMapScreen
          visible={focused && !!mapTrip}
          tripRecords={mapTrip?.records || []}
          onClose={() => closeOverlay('map')}
        />
      )}

      {/* 行程小票模态框 */}
      {receiptTrip && (
        <TripReceiptModal
          visible={focused && !!receiptTrip}
          trip={receiptTrip}
          onClose={() => closeOverlay('receipt')}
        />
      )}
    </Scene>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    location: {
      flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34,
      marginHorizontal: 16, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    },
  });
