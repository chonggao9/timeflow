import Page, { usePage } from '../components/Page';
import { Touch, Scene } from '../components/Surface';
import { Btn, Dialog, Field } from '../components/Controls';
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  AppState,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  readInsightsSnapshot,
  renameFocusTask,
  getDataRevision,
  updateRecord,
  updateFocusSession,
  deleteFocusSession,
} from '../storage/store';
import { computeLikeForLikeProgress } from '../utils/analytics';
import { notifyDataChanged } from '../backup/schedule';
import { focusGoalGroup, isUnnamedFocus } from '../utils/focusRules';
import { startOfCalendarRange } from '../utils/dateUtils';
import { filterTravelRecords, groupTrips } from '../utils/travelInsights';
import { computePathStats, isPlaceholderName } from '../utils/stats';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { radius, typography } from '../theme';

import { RouteEditor } from '../components/travel/Routes';
import FocusInsights from '../components/insights/FocusInsights';
import TimeReview from '../components/insights/TimeReview';
import Animated from 'react-native-reanimated';
import { ChoiceLabel, useContentTransition, useIndicator } from '../components/insights/InsightsMotion';
import RangeChip from '../components/insights/RangeChip';
import TravelInsights from '../components/insights/TravelInsights';
import TravelHistoryModal from '../components/insights/TravelHistoryModal';
import FocusHistoryModal from '../components/FocusHistoryModal';
import RouteMapScreen from './RouteMapScreen';
import TripReceiptModal from '../components/TripReceiptModal';
import TripDetailView from '../components/TripDetailView';

const STORAGE_KEY_TAB = 'timeflow_insights_tab';
const STORAGE_KEY_RANGE = 'timeflow_insights_range';

const PLACE_PRESETS = ['presetHome', 'presetWork', 'presetGym', 'presetSchool', 'presetMall', 'presetStation'];
const FOCUS_PRESETS_KEYS = [
  'pomodoro.helpWork',
  'pomodoro.helpStudy',
  'pomodoro.helpCreate',
  'pomodoro.helpBodyMind',
  'pomodoro.helpLife',
  'pomodoro.helpPlan',
];

function useInsightsData(scope) {
  const [{ records, focusSessions, revision, plans }, setHistory] = useState({ records: [], focusSessions: [] });
  const [now, setNow] = useState(Date.now);
  const [loadStatus, setLoadStatus] = useState('loading');
  const loadedRevision = useRef(null);
  const latestLoad = useRef(0);

  const loadData = useCallback(async () => {
    const request = ++latestLoad.current;
    setLoadStatus(status => status === 'failed' ? 'loading' : status);
    try {
      const snapshot = await readInsightsSnapshot(loadedRevision.current, scope);
      if (request !== latestLoad.current) return;
      if (snapshot) {
        loadedRevision.current = snapshot.revision;
        setHistory(snapshot);
      }
      setNow(Date.now());
      setLoadStatus('ready');
    } catch {
      if (request === latestLoad.current) {
        setLoadStatus('failed');
      }
    }
  }, [scope]);

  useFocusEffect(
    useCallback(() => {
      loadData();
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') loadData();
      });
      return () => subscription.remove();
    }, [loadData])
  );

  return { records, focusSessions, revision, plans, now, setNow, loadData, loadStatus };
}

function useTripActions(loadData, styles) {
  const { t } = useI18n();
  const [mapTrip, setMapTrip] = useState(null);
  const [receiptTrip, setReceiptTrip] = useState(null);

  // 重命名弹窗
  const [namingRecord, setNamingRecord] = useState(null);
  const savingPlace = useRef(false);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeDraftName, setPlaceDraftName] = useState('');
  const [nameRequired, setNameRequired] = useState(false);

  const handleStartRenamePlace = useCallback((rec) => {
    if (!rec || savingPlace.current) return;
    setNameRequired(false);
    setNamingRecord(rec);
    setPlaceDraftName(isPlaceholderName(rec.locationName) ? '' : (rec.locationName || ''));
  }, []);

  const closePlace = () => { if (!savingPlace.current) setNamingRecord(null); };

  const confirmRenamePlace = useCallback(async () => {
    if (!namingRecord || savingPlace.current) return;
    const name = placeDraftName.trim();
    if (!name) {
      setNameRequired(true);
      return;
    }
    savingPlace.current = true;
    setPlaceBusy(true);
    try {
      await updateRecord(namingRecord.id, { locationName: name });
    } catch {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
      return;
    } finally {
      savingPlace.current = false;
      setPlaceBusy(false);
    }
    notifyDataChanged();
    setNamingRecord(null);
    setPlaceDraftName('');
    await loadData();
  }, [namingRecord, placeDraftName, t, loadData]);

  const tripModals = (
    <React.Fragment>
      {/* 轨迹地图 Modal */}
      {mapTrip && (
        <RouteMapScreen
          visible={Boolean(mapTrip)}
          tripRecords={mapTrip?.records || []}
          onClose={() => setMapTrip(null)}
        />
      )}

      {/* 行程小票 Modal */}
      {receiptTrip && (
        <TripReceiptModal
          visible={Boolean(receiptTrip)}
          trip={receiptTrip}
          onClose={() => setReceiptTrip(null)}
        />
      )}

      {/* 地点命名 Modal */}
      <Dialog busy={placeBusy} visible={Boolean(namingRecord)} onClose={closePlace}>
        <Text style={styles.dialogTitle}>{t('insights.renamePlaceTitle')}</Text>
        <Field clearable label={t('insights.renamePlaceTitle')}
          editable={!placeBusy}
          error={nameRequired && !placeDraftName.trim() && t('home.renameEmpty')} value={placeDraftName}
          onChangeText={setPlaceDraftName}
          placeholder={t('insights.renamePlacePlaceholder')}
          autoFocus
        />
        <View style={styles.presetRow}>
          {PLACE_PRESETS.map((key) => {
            const label = t(`insights.${key}`);
            return (
              <Touch
                key={key}
                accessibilityRole="button" style={styles.presetChip}
                disabled={placeBusy} accessibilityState={{ disabled: placeBusy }}
                onPress={() => setPlaceDraftName(label)}
              >
                <Text style={styles.presetText}>{label}</Text>
              </Touch>
            );
          })}
        </View>
        <View style={styles.dialogActions}>
          <Btn variant="ghost" label={t('common.cancel')} disabled={placeBusy} onPress={closePlace} />
          <Btn label={t('common.save')} loading={placeBusy} onPress={confirmRenamePlace} />
        </View>
      </Dialog>
    </React.Fragment>
  );

  return {
    tripActions: { onShowMap: setMapTrip, onShowReceipt: setReceiptTrip, onRenameStop: handleStartRenamePlace },
    tripModals,
  };
}

export function TimeReviewScreen({ navigation, onBack, reviewDate }) {
  const insets = useSafeAreaInsets();
  const { colors, layout } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);
  const { records, focusSessions, plans, now, loadData, loadStatus } = useInsightsData('review');
  const { tripActions, tripModals } = useTripActions(loadData, styles);
  const [reviewSelection, setReviewSelection] = useState(null);
  const [routeDraft, setRouteDraft] = useState(null);
  const reviewDetail = useMemo(() => {
    if (!reviewSelection) return null;
    const { tripId, start, end } = reviewSelection;
    const rows = records.filter(r => r.timestamp >= start && r.timestamp < end && r.timestamp <= now);
    const trips = groupTrips(rows);
    const trip = trips.find(item => item.tripId === tripId);
    return trip ? { trip, trips, paths: computePathStats(rows) } : null;
  }, [reviewSelection, records, now]);
  const detailPage = usePage(!!reviewSelection, () => setReviewSelection(null));

  return (
    <React.Fragment>
      <TimeReview plans={plans} initialPeriod="day" initialDate={reviewDate} records={records} focusSessions={focusSessions}
        now={now} status={loadStatus} refresh={loadData} onClose={onBack}
        onNavigate={target => navigation.navigate(target)}
        onTrip={(trip, start, end) => setReviewSelection({ tripId: trip.tripId, start, end })} />
      {reviewSelection && (
        <Page page={detailPage} onRequestClose={detailPage.close}>
          <View style={[styles.screen, { paddingTop: insets.top }]}>
            {!reviewDetail || loadStatus !== 'ready' ? (
              <View style={{ padding: 16, gap: 12 }}>
                <Text style={{ color: colors.textPrimary }}>{t(loadStatus === 'failed' ? 'insights_loadFailed' : 'trip.refreshHint')}</Text>
                <Btn label={t('error_reload')} onPress={loadData} />
                <Btn label={t('common_back')} onPress={detailPage.close} />
              </View>
            ) : <TripDetailView
              trip={reviewDetail.trip}
              onEditRoute={initial => setRouteDraft({ initial, tripId: reviewDetail.trip.tripId })}
              allTrips={reviewDetail.trips}
              discoveredRoutes={reviewDetail.paths}
              onClose={detailPage.close}
              {...tripActions}
            />}
          </View>
        </Page>
      )}
      {routeDraft && <RouteEditor initial={routeDraft.initial} sourceTripId={routeDraft.tripId}
        fromHistory onClose={() => setRouteDraft(null)} />}

      {tripModals}
    </React.Fragment>
  );
}

export default function InsightsScreen({ navigation, onBack }) {
  const insets = useSafeAreaInsets();
  const { reduced, colors, layout } = useTheme();
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const [tab, setTab] = useState('focus'); // 'focus' | 'travel'
  const [range, setRange] = useState('week'); // 'today' | 'week' | 'month' | 'all'
  const tabs = useIndicator(tab, true);
  const ranges = useIndicator(range);
  const shownCharts = useMemo(() => new Set(), [range]);
  const { contentStyle } = useContentTransition(tab);
  const numbers = useRef({ currentValues: {}, from: null });
  useEffect(() => { numbers.current.from = null; }, [range, tab]);
  const { records, focusSessions, revision, now, setNow, loadData, loadStatus } = useInsightsData();
  const { tripActions, tripModals } = useTripActions(loadData, styles);
  // 范围起点未变且没有未来打卡时，保留分组和路线统计的输入引用。
  const latestPoint = useMemo(() => tab === 'travel'
    ? records.reduce((last, point) => Math.max(last, point.timestamp), -Infinity) : -Infinity, [tab, records]);
  const rangeStart = startOfCalendarRange(now, range);
  const cutoff = Math.min(now, latestPoint);
  const scopedRecords = useMemo(() => tab === 'travel'
    ? filterTravelRecords(records, range, cutoff, rangeStart) : [], [tab, records, range, cutoff, rangeStart]);
  const paths = useMemo(() => scopedRecords.length ? computePathStats(scopedRecords) : [], [scopedRecords]);

  // 弹窗状态
  const [showTravelHistory, setShowTravelHistory] = useState(false);
  const [showFocusHistory, setShowFocusHistory] = useState(false);
  const [detailRecordId, setDetailRecordId] = useState(null);
  const scopedTrips = useMemo(() => tab === 'travel' ? groupTrips(scopedRecords) : [], [tab, scopedRecords]);
  const detailTrip = detailRecordId && scopedTrips.find(trip => trip.records.some(r => r.id === detailRecordId));
  const detailPage = usePage(!!detailTrip, () => setDetailRecordId(null));

  const [renameFocusTarget, setRenameFocusTarget] = useState(null);
  const [focusDraftName, setFocusDraftName] = useState('');

  const renaming = useRef(false);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState(null);
  const [nameRequired, setNameRequired] = useState(false);
  const renameScope = useMemo(() => {
    if (!renameFocusTarget) return { total: 0, outside: 0 };
    const matches = focusSessions.filter(row => focusGoalGroup(row.goalName) === renameFocusTarget);
    const { curRecords } = computeLikeForLikeProgress(matches, range, now);
    return { total: matches.length, outside: matches.length - curRecords.length };
  }, [focusSessions, renameFocusTarget, range, now]);

  const tabChanged = useRef(false);
  const rangeChanged = useRef(false);
  // 恢复上次筛选时，优先保留本次打开后用户已点选的项。
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedTab, savedRange] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_TAB),
          AsyncStorage.getItem(STORAGE_KEY_RANGE),
        ]);
        if (!active) return;
        if (!tabChanged.current && (savedTab === 'focus' || savedTab === 'travel')) {
          setTab(savedTab);
        }
        if (!rangeChanged.current && ['today', 'week', 'month', 'all'].includes(savedRange)) {
          setRange(savedRange);
        }
      } catch {}
    })();
    return () => { active = false; };
  }, []);

  const handleSwitchTab = useCallback((newTab) => {
    numbers.current.from = null;
    tabChanged.current = true;
    setTab(newTab);
    AsyncStorage.setItem(STORAGE_KEY_TAB, newTab).catch(() => {});
  }, []);

  const handleSwitchRange = useCallback((newRange) => {
    numbers.current.from = { ...numbers.current.currentValues };
    setNow(Date.now());
    rangeChanged.current = true;
    setRange(newRange);
    AsyncStorage.setItem(STORAGE_KEY_RANGE, newRange).catch(() => {});
  }, []);

  // 专注任务重命名
  const handleStartRenameFocus = useCallback((taskName) => {
    if (!taskName) return;
    setRenameError(null);
    setNameRequired(false);
    setRenameFocusTarget(taskName);
    setFocusDraftName(isUnnamedFocus(taskName) ? '' : taskName);
  }, []);

  const confirmRenameFocus = useCallback(async () => {
    if (!renameFocusTarget || renaming.current || !renameScope.total) return;
    const name = focusDraftName.trim();
    if (!name) {
      setNameRequired(true);
      return;
    }
    renaming.current = true;
    setRenameBusy(true);
    setRenameError(null);
    try {
      if (await getDataRevision() !== revision) {
        await loadData();
        setRenameError('backup_conflict');
        return;
      }
      await renameFocusTask(renameFocusTarget, name, revision, renameScope.total);
      notifyDataChanged();
      setRenameFocusTarget(null);
      setFocusDraftName('');
      await loadData();
    } catch (error) {
      if (error.code === 'CONFLICT') await loadData();
      setRenameError(error.code === 'CONFLICT' ? 'backup_conflict' : 'home.failBody');
    } finally {
      renaming.current = false;
      setRenameBusy(false);
    }
  }, [renameFocusTarget, renameScope.total, focusDraftName, revision, t, loadData]);

  const rangeOptions = [
    { key: 'today', label: t('insights.rangeToday') },
    { key: 'week', label: t('insights.rangeWeek'), short: t('insights.shortWeek') },
    { key: 'month', label: t('insights.rangeMonth'), short: t('insights.shortMonth') },
    { key: 'all', label: t('insights.rangeAll'), short: t('insights.shortAll') },
  ];
  const hasHistory = (tab === 'focus' ? focusSessions : records).length > 0;
  const canExpand = range !== 'all' && hasHistory;
  const emptyTitle = tab === 'travel'
    ? t(canExpand ? 'insights_noTrips' : 'insights_firstTrip')
    : t(canExpand ? { today: 'insights.emptyToday', week: 'insights.emptyWeek', month: 'insights.emptyMonth' }[range] : 'insights.emptyAll');
  const emptyState = (
    <View style={styles.emptyCard}>
      <Ionicons name={tab === 'focus' ? 'timer-outline' : 'map-outline'} size={44} color={colors.textSecondary} />
      <Text style={{ color: colors.textPrimary, ...typography.section }}>{emptyTitle}</Text>
      <Touch
        accessibilityRole="button"
        style={{ minHeight: 48, justifyContent: 'center' }}
        onPress={() => canExpand ? handleSwitchRange('all') : navigation.navigate(tab === 'travel' ? 'Travel' : 'Home')}
      >
        <Text style={{ color: colors.primaryStrong, fontWeight: '600' }}>
          {canExpand ? t('insights_viewAll') : tab === 'focus' ? t('pomodoro.startFocus') : t('home.btnStartTrip')}
        </Text>
      </Touch>
    </View>
  );

  const historyButton = (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={t('insights.history')}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      disabled={loadStatus !== 'ready'}
      accessibilityState={{ disabled: loadStatus !== 'ready' }}
      style={[styles.historyBtn, loadStatus !== 'ready' && { opacity: 0.5 }]}
      onPress={() => {
        if (tab === 'focus') setShowFocusHistory(true);
        else setShowTravelHistory(true);
      }}
    >
      <Ionicons name="time-outline" size={17} color={colors.textPrimary} />
    </Touch>
  );

  const rangeStrip = useRef(null);
  const rangeBounds = useRef({});
  const revealRange = useCallback(() => {
    const { width: visible, [range]: item } = rangeBounds.current;
    if (!item || !visible) return;
    rangeStrip.current?.scrollTo({ x: Math.max(0, item.x + item.width - visible), animated: false });
  }, [range]);
  useEffect(revealRange, [revealRange]);

  const rangeRow = (
    <View style={[styles.rangeRow, compact && { paddingHorizontal: 0, paddingBottom: 0 }]}>
      <ScrollView ref={rangeStrip} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
        onLayout={event => {
          rangeBounds.current.width = event.nativeEvent.layout.width;
          revealRange();
        }}
        contentContainerStyle={{ gap: compact ? 4 : 8, alignItems: 'center' }}>
        {ranges.indicator}
        {rangeOptions.map(opt => (
          <RangeChip sliding={!reduced} key={opt.key} label={opt.short || opt.label} accessibilityLabel={opt.label} selected={range === opt.key}
            onLayout={event => {
              ranges.measure(opt.key, event.nativeEvent.layout);
              rangeBounds.current[opt.key] = event.nativeEvent.layout;
              if (range === opt.key) revealRange();
            }}
            dense={width < 400 || compact} onPress={() => handleSwitchRange(opt.key)} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <Scene style={[styles.screen, { paddingTop: insets.top }]}>
      {/* 合并顶栏：标题 + 内嵌专注/行程分段器 + 轻图标历史按钮 */}
      <View style={styles.topBar}>
        {onBack && <Touch accessibilityLabel={t('common_close')} onPress={onBack} style={{minHeight:48,minWidth:40,justifyContent:'center'}}>
          <Ionicons name="chevron-back" size={24} color={colors.primaryStrong}/>
        </Touch>}
        <Text accessibilityRole="header" style={{ color: colors.textPrimary, ...typography.pageTitle, letterSpacing: -0.3 }}>
          {t('tab.insights')}
        </Text>
        {compact && historyButton}
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, compact && { width: '100%' }]}>
          <View style={[styles.segmentedControl, compact && { flex: 1 }]}>
            {tabs.indicator}
            <Touch
              onLayout={event => tabs.measure('focus', event.nativeEvent.layout)}
              style={[styles.segmentBtn, compact && { flex: 1 }, reduced && tab === 'focus' && styles.segmentBtnActive]}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'focus' }}
              onPress={() => handleSwitchTab('focus')}
              activeOpacity={0.8}
            >
              <ChoiceLabel selected={tab === 'focus'} style={[styles.segmentText, tab === 'focus' && styles.segmentTextActive]}>
                {t('insights.segFocus')}
              </ChoiceLabel>
            </Touch>
            <Touch
              onLayout={event => tabs.measure('travel', event.nativeEvent.layout)}
              style={[styles.segmentBtn, compact && { flex: 1 }, reduced && tab === 'travel' && styles.segmentBtnActive]}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'travel' }}
              onPress={() => handleSwitchTab('travel')}
              activeOpacity={0.8}
            >
              <ChoiceLabel selected={tab === 'travel'} style={[styles.segmentText, tab === 'travel' && styles.segmentTextActive]}>
                {t('insights.segTravel')}
              </ChoiceLabel>
            </Touch>
          </View>
          {!compact && historyButton}
        </View>
      </View>

      {!compact && rangeRow}
      <ScrollView
        key={tab}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {compact && rangeRow}
        <Animated.View style={contentStyle}>
          {loadStatus === 'loading' ? (
            <ActivityIndicator accessibilityLabel={t('insights_loading')} color={colors.primary} />
          ) : loadStatus === 'failed' ? (
            <View style={styles.emptyCard}>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textPrimary }}>{t('insights_loadFailed')}</Text>
              <Btn label={t('error_reload')} onPress={loadData} />
            </View>
          ) : tab === 'focus' ? (
            <FocusInsights
              focusSessions={focusSessions}
              emptyState={emptyState}
              shownCharts={shownCharts}
              numbers={numbers}
              key={range}
              now={now}
              range={range}
              onRenameTask={handleStartRenameFocus}
            />
          ) : (
            <TravelInsights
              rangeLabel={rangeOptions.find(option => option.key === range)?.label}
              travelRecords={scopedRecords}
              paths={paths}
              emptyState={emptyState}
              shownCharts={shownCharts}
              numbers={numbers}
              key={range}
              now={now}
              range={range}
              onOpenAllHistory={() => setShowTravelHistory(true)}
              onStartRenameRecord={tripActions.onRenameStop}
              allTrips={scopedTrips}
              onSelectRecord={setDetailRecordId}
            />
          )}
        </Animated.View>
      </ScrollView>

      {/* 全屏弹层：出行历史 */}
      <TravelHistoryModal
        visible={showTravelHistory}
        onClose={() => setShowTravelHistory(false)}
        records={records}
        {...tripActions}
      />

      {/* 全屏弹层：专注历史 */}
      <FocusHistoryModal
        visible={showFocusHistory}
        onClose={() => setShowFocusHistory(false)}
        historyRevision={revision}
        onUpdateFocusSession={async (id, patch) => {
          await updateFocusSession(id, patch);
          notifyDataChanged();
          await loadData();
        }}
        onDeleteFocusSession={async (id) => {
          await deleteFocusSession(id);
          notifyDataChanged();
          await loadData();
        }}
      />

      {detailTrip && (
        <Page page={detailPage} onRequestClose={detailPage.close}>
          <View style={[styles.screen, { paddingTop: insets.top }]}>
            <TripDetailView trip={detailTrip} allTrips={scopedTrips} discoveredRoutes={paths}
              onClose={detailPage.close} {...tripActions} />
          </View>
        </Page>
      )}
      {tripModals}

      {/* 专注任务批量重命名 Modal */}
      <Dialog busy={renameBusy} visible={Boolean(renameFocusTarget)} onClose={() => setRenameFocusTarget(null)}>
        <Text style={styles.dialogTitle}>{t('insights_batchTitle')}</Text>
        <Text style={[styles.dialogSubTitle, { fontWeight: '600' }]}>
          {isUnnamedFocus(renameFocusTarget) ? t('home.unnamedFocus') : renameFocusTarget}
        </Text>
        <Text style={styles.dialogSubTitle}>{t('insights.renameBatchDesc')}</Text>
        {renameScope.outside > 0 && (
          <Text style={styles.dialogSubTitle}>{t('insights_outsideRange', { n: renameScope.outside })}</Text>
        )}
        <Field clearable label={t('home.renameFocusTitle')} editable={!renameBusy}
          error={nameRequired && !focusDraftName.trim() && t('home.renameEmpty')} value={focusDraftName}
          onChangeText={setFocusDraftName}
          placeholder={t('home.renameFocusPlaceholder')}
          autoFocus
        />
        <View style={styles.presetRow}>
          {FOCUS_PRESETS_KEYS.map((k) => {
            const label = t(k);
            return (
              <Touch
                key={k}
                accessibilityRole="button" style={styles.presetChip}
                disabled={renameBusy} onPress={() => setFocusDraftName(label)}
              >
                <Text style={styles.presetText}>{label}</Text>
              </Touch>
            );
          })}
        </View>
        {renameError && <Text accessibilityLiveRegion="polite" style={{ color: colors.err }}>{t(renameError)}</Text>}
        <View style={[styles.dialogActions, compact && { flexWrap: 'wrap' }]}>
          <Btn variant="ghost" disabled={renameBusy} label={t('common.cancel')} onPress={() => setRenameFocusTarget(null)} />
          <Btn label={t('insights_batchSave', { n: renameScope.total })} loading={renameBusy}
            disabled={!renameScope.total} onPress={confirmRenameFocus} />
        </View>
      </Dialog>
    </Scene>
  );
}

const makeStyles = (colors, layout) =>
  StyleSheet.create({
    emptyCard: {
      backgroundColor: colors.card, borderColor: colors.hairline, borderWidth: 0.5,
      borderRadius: radius.lg, alignItems: 'center', padding: 20, gap: 10, marginVertical: 12,
    },
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topBar: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: layout.inset + 2,
      paddingTop: 10,
      paddingBottom: 6,
      gap: 8,
    },
    segmentedControl: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 11,
      padding: 2.5,
    },
    segmentBtn: {
      alignItems: 'center',
      minHeight: 32,
      justifyContent: 'center',
      paddingHorizontal: 13,
      paddingVertical: 5,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    segmentBtnActive: {
      backgroundColor: colors.primaryTint,
      borderColor: colors.primary,
    },
    segmentText: {
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: colors.primaryStrong,
      fontWeight: '600',
    },
    historyBtn: {
      width: 36,
      minHeight: 36,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 99,
      backgroundColor: colors.surfaceSecondary,
    },
    rangeRow: {
      flexDirection: 'row', alignItems: 'center', gap: 8,
      paddingHorizontal: layout.inset + 2, paddingBottom: 4,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: layout.inset + 2,
      paddingTop: 2,
      paddingBottom: 28,
      gap: 16,
    },
    dialogTitle: {
      ...typography.section,
      color: colors.textPrimary,
    },
    dialogSubTitle: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    presetChip: {
      minWidth: 48,
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.hairline,
    },
    presetText: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    dialogActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 4,
    },
  });
