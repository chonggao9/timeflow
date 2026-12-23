import { Touch, Scene } from '../components/Surface';
import { Btn, Dialog, Field } from '../components/Controls';
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Modal,
  Alert,
  BackHandler,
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
import { filterTravelRecords, groupTrips } from '../utils/travelInsights';
import { computePathStats, isPlaceholderName } from '../utils/stats';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { radius, shadow, typography } from '../theme';

import FocusInsights from '../components/insights/FocusInsights';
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

export default function InsightsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { reduced, colors, layout } = useTheme();
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const [tab, setTab] = useState('focus'); // 'focus' | 'travel'
  const [range, setRange] = useState('week'); // 'today' | 'week' | 'month' | 'all'
  const [{ records, focusSessions, revision }, setHistory] = useState({ records: [], focusSessions: [] });
  const [now, setNow] = useState(Date.now);
  const scopedRecords = useMemo(() => tab === 'travel' ? filterTravelRecords(records, range, now) : [],
    [tab, records, range, now]);
  const paths = useMemo(() => scopedRecords.length ? computePathStats(scopedRecords) : [], [scopedRecords]);

  // 弹窗状态
  const [showTravelHistory, setShowTravelHistory] = useState(false);
  const historyPaths = useMemo(() => showTravelHistory ? computePathStats(records) : [], [records, showTravelHistory]);
  const [showFocusHistory, setShowFocusHistory] = useState(false);
  const [detailRecordId, setDetailRecordId] = useState(null);
  const scopedTrips = useMemo(() => tab === 'travel' ? groupTrips(scopedRecords) : [], [tab, scopedRecords]);
  const detailTrip = detailRecordId && scopedTrips.find(trip => trip.records.some(r => r.id === detailRecordId));
  const [mapTrip, setMapTrip] = useState(null);
  const [receiptTrip, setReceiptTrip] = useState(null);

  // 重命名弹窗
  const [namingRecord, setNamingRecord] = useState(null);
  const [placeDraftName, setPlaceDraftName] = useState('');
  const [renameFocusTarget, setRenameFocusTarget] = useState(null);
  const [focusDraftName, setFocusDraftName] = useState('');

  const renaming = useRef(false);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState(null);
  const renameScope = useMemo(() => {
    if (!renameFocusTarget) return { total: 0, outside: 0 };
    const matches = focusSessions.filter(row => focusGoalGroup(row.goalName) === renameFocusTarget);
    const { curRecords } = computeLikeForLikeProgress(matches, range, now);
    return { total: matches.length, outside: matches.length - curRecords.length };
  }, [focusSessions, renameFocusTarget, range, now]);

  const [loadStatus, setLoadStatus] = useState('loading');
  const loadedRevision = useRef(null);
  const latestLoad = useRef(0);

  // 读取持久化的 Tab 和 Range
  useEffect(() => {
    (async () => {
      try {
        const [savedTab, savedRange] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_TAB),
          AsyncStorage.getItem(STORAGE_KEY_RANGE),
        ]);
        if (savedTab === 'focus' || savedTab === 'travel') {
          setTab(savedTab);
        }
        if (['today', 'week', 'month', 'all'].includes(savedRange)) {
          setRange(savedRange);
        }
      } catch {}
    })();
  }, []);

  const handleSwitchTab = useCallback((newTab) => {
    setTab(newTab);
    AsyncStorage.setItem(STORAGE_KEY_TAB, newTab).catch(() => {});
  }, []);

  const handleSwitchRange = useCallback((newRange) => {
    setNow(Date.now());
    setRange(newRange);
    AsyncStorage.setItem(STORAGE_KEY_RANGE, newRange).catch(() => {});
  }, []);

  // 硬件返回键处理
  useEffect(() => {
    if (!detailTrip) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setDetailRecordId(null);
      return true;
    });
    return () => sub.remove();
  }, [detailTrip]);

  const loadData = useCallback(async () => {
    const request = ++latestLoad.current;
    setLoadStatus(status => status === 'failed' ? 'loading' : status);
    try {
      const snapshot = await readInsightsSnapshot(loadedRevision.current);
      if (request !== latestLoad.current) return;
      if (snapshot) {
        loadedRevision.current = snapshot.revision;
        setHistory(snapshot);
      }
      setNow(Date.now());
      setLoadStatus('ready');
    } catch {
      if (request === latestLoad.current) setLoadStatus('failed');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') loadData();
      });
      return () => subscription.remove();
    }, [loadData])
  );

  // 地点命名
  const handleStartRenamePlace = useCallback((rec) => {
    if (!rec) return;
    setNamingRecord(rec);
    setPlaceDraftName(isPlaceholderName(rec.locationName) ? '' : (rec.locationName || ''));
  }, []);

  const confirmRenamePlace = useCallback(async () => {
    if (!namingRecord) return;
    const name = placeDraftName.trim();
    if (!name) {
      Alert.alert(t('common.tip'), t('home.renameEmpty'));
      return;
    }
    try {
      await updateRecord(namingRecord.id, { locationName: name });
    } catch {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
      return;
    }
    notifyDataChanged();
    setNamingRecord(null);
    setPlaceDraftName('');
    await loadData();
  }, [namingRecord, placeDraftName, t, loadData]);

  // 专注任务重命名
  const handleStartRenameFocus = useCallback((taskName) => {
    if (!taskName) return;
    setRenameError(null);
    setRenameFocusTarget(taskName);
    setFocusDraftName(isUnnamedFocus(taskName) ? '' : taskName);
  }, []);

  const confirmRenameFocus = useCallback(async () => {
    if (!renameFocusTarget || renaming.current || !renameScope.total) return;
    const name = focusDraftName.trim();
    if (!name) {
      Alert.alert(t('common.tip'), t('home.renameEmpty'));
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
    { key: 'week', label: t('insights.rangeWeek') },
    { key: 'month', label: t('insights.rangeMonth') },
    { key: 'all', label: t('insights.rangeAll') },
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

  const rangeRow = (
    <View style={[styles.rangeRow, compact && { paddingHorizontal: 0, paddingBottom: 0 }]}>
      {rangeOptions.map((opt) => {
        const isActive = range === opt.key;
        return (
          <Touch
            key={opt.key}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            style={[styles.rangeChip, isActive && styles.rangeChipActive]}
            onPress={() => handleSwitchRange(opt.key)}
            activeOpacity={0.7}
          >
            <Text style={[styles.rangeChipText, isActive && styles.rangeChipTextActive]}>
              {opt.label}
            </Text>
          </Touch>
        );
      })}
    </View>
  );

  return (
    <Scene aura={colors.blue} style={[styles.screen, { paddingTop: insets.top }]}>
      {/* 合并顶栏：标题 + 内嵌专注/行程分段器 + 轻图标历史按钮 */}
      <View style={styles.topBar}>
        <Text accessibilityRole="header" style={{ color: colors.textPrimary, ...typography.pageTitle, letterSpacing: -0.3 }}>
          {t('tab.insights')}
        </Text>
        {compact && historyButton}
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, compact && { width: '100%' }]}>
          <View style={[styles.segmentedControl, compact && { flex: 1 }]}>
            <Touch
              style={[styles.segmentBtn, compact && { flex: 1 }, tab === 'focus' && styles.segmentBtnActive]}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'focus' }}
              onPress={() => handleSwitchTab('focus')}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, tab === 'focus' && styles.segmentTextActive]}>
                {t('insights.segFocus')}
              </Text>
            </Touch>
            <Touch
              style={[styles.segmentBtn, compact && { flex: 1 }, tab === 'travel' && styles.segmentBtnActive]}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'travel' }}
              onPress={() => handleSwitchTab('travel')}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, tab === 'travel' && styles.segmentTextActive]}>
                {t('insights.segTravel')}
              </Text>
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
            key={range}
            now={now}
            range={range}
            onOpenAllHistory={() => setShowTravelHistory(true)}
            onStartRenameRecord={handleStartRenamePlace}
            allTrips={scopedTrips}
            onSelectRecord={setDetailRecordId}
          />
        )}
      </ScrollView>

      {/* 全屏弹层：出行历史 */}
      <TravelHistoryModal
        visible={showTravelHistory}
        onClose={() => setShowTravelHistory(false)}
        records={records}
        discoveredRoutes={historyPaths}
        onShowMap={(tr) => setMapTrip(tr)}
        onShowReceipt={(tr) => setReceiptTrip(tr)}
        onRenameStop={handleStartRenamePlace}
      />

      {/* 全屏弹层：专注历史 */}
      <FocusHistoryModal
        visible={showFocusHistory}
        onClose={() => setShowFocusHistory(false)}
        historyRevision={loadedRevision.current}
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

      {/* 单条行程详情弹层（从最近 3 条行程预览点击打开） */}
      {detailTrip && (
        <Modal visible={Boolean(detailTrip)} statusBarTranslucent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setDetailRecordId(null)}>
          <View style={[styles.screen, { paddingTop: insets.top }]}>
            <TripDetailView
              trip={detailTrip}
              allTrips={scopedTrips}
              discoveredRoutes={paths}
              onClose={() => setDetailRecordId(null)}
              onRenameStop={handleStartRenamePlace}
              onShowMap={(tr) => setMapTrip(tr)}
              onShowReceipt={(tr) => setReceiptTrip(tr)}
            />
          </View>
        </Modal>
      )}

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
      <Dialog visible={Boolean(namingRecord)} onClose={() => setNamingRecord(null)}>
        <Text style={styles.dialogTitle}>{t('insights.renamePlaceTitle')}</Text>
        <Field label={t('insights.renamePlaceTitle')}
          value={placeDraftName}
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
                onPress={() => setPlaceDraftName(label)}
              >
                <Text style={styles.presetText}>{label}</Text>
              </Touch>
            );
          })}
        </View>
        <View style={styles.dialogActions}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={() => setNamingRecord(null)} />
          <Btn label={t('common.save')} onPress={confirmRenamePlace} />
        </View>
      </Dialog>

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
        <Field label={t('home.renameFocusTitle')} editable={!renameBusy}
          value={focusDraftName}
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
    },
    segmentBtnActive: {
      backgroundColor: colors.card,
      ...shadow.sm,
    },
    segmentText: {
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: colors.textPrimary,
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
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: layout.inset + 2,
      paddingTop: 2,
      paddingBottom: 10,
      gap: 8,
    },
    rangeChip: {
      minHeight: 32,
      paddingHorizontal: 14,
      paddingVertical: 5,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 99,
      backgroundColor: 'transparent',
    },
    rangeChipActive: { backgroundColor: colors.primaryTint },
    rangeChipText: {
      textAlign: 'center',
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    rangeChipTextActive: {
      color: colors.primaryStrong,
      fontWeight: '600',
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
