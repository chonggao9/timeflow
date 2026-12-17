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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  readInsightsSnapshot,
  renameFocusTask,
  updateRecord,
  updateFocusSession,
  deleteFocusSession,
} from '../storage/store';
import { isUnnamedFocus } from '../utils/focusRules';
import { filterTravelRecords, groupTrips } from '../utils/travelInsights';
import { computePathStats, isPlaceholderName } from '../utils/stats';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { radius, shadow } from '../theme';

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
  const { reduced, colors, isDark } = useTheme();
  const { t, lang } = useI18n();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [tab, setTab] = useState('focus'); // 'focus' | 'travel'
  const [range, setRange] = useState('week'); // 'today' | 'week' | 'month' | 'all'
  const [{ records, focusSessions }, setHistory] = useState({ records: [], focusSessions: [] });
  const [now, setNow] = useState(Date.now);
  const scopedRecords = useMemo(() => filterTravelRecords(records, range, now), [records, range, now]);
  const paths = useMemo(() => computePathStats(scopedRecords), [scopedRecords]);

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
    const snapshot = await readInsightsSnapshot(loadedRevision.current);
    if (request !== latestLoad.current) return;
    setNow(Date.now());
    if (!snapshot) return;
    loadedRevision.current = snapshot.revision;
    setHistory(snapshot);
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
    await updateRecord(namingRecord.id, { locationName: name });
    setNamingRecord(null);
    setPlaceDraftName('');
    await loadData();
  }, [namingRecord, placeDraftName, t, loadData]);

  // 专注任务重命名
  const handleStartRenameFocus = useCallback((taskName) => {
    if (!taskName) return;
    setRenameFocusTarget(taskName);
    setFocusDraftName(isUnnamedFocus(taskName) ? '' : taskName);
  }, []);

  const confirmRenameFocus = useCallback(async () => {
    if (!renameFocusTarget) return;
    const name = focusDraftName.trim();
    if (!name) {
      Alert.alert(t('common.tip'), t('home.renameEmpty'));
      return;
    }
    await renameFocusTask(renameFocusTarget, name);
    setRenameFocusTarget(null);
    setFocusDraftName('');
    await loadData();
  }, [renameFocusTarget, focusDraftName, t, loadData]);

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
      <Ionicons name={tab === 'focus' ? 'timer-outline' : 'map-outline'} size={44} color={colors.ink3} />
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '700' }}>{emptyTitle}</Text>
      <Touch
        accessibilityRole="button"
        style={{ minHeight: 48, justifyContent: 'center' }}
        onPress={() => canExpand ? handleSwitchRange('all') : navigation.navigate(tab === 'travel' ? 'Travel' : 'Home')}
      >
        <Text style={{ color: colors.primaryStrong, fontWeight: '700' }}>
          {canExpand ? t('insights_viewAll') : tab === 'focus' ? t('pomodoro.startFocus') : t('home.btnStartTrip')}
        </Text>
      </Touch>
    </View>
  );

  const historyButton = (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={t('insights.history')}
      style={[styles.historyBtn, colors.apple && { maxWidth: '48%' }]}
      onPress={() => {
        if (tab === 'focus') setShowFocusHistory(true);
        else setShowTravelHistory(true);
      }}
    >
      <Ionicons name="time-outline" size={20} color={colors.ink} />
      <Text style={styles.historyBtnText}>{t('insights.history')}</Text>
    </Touch>
  );

  return (
    <Scene aura={colors.blue} style={[styles.screen, { paddingTop: insets.top }]}>
      {colors.apple && <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.ink, fontSize: 28, fontWeight: '700' }}>{t('tab.insights')}</Text>
        {historyButton}
      </View>}
      {/* 顶部主导航栏 */}
      <View style={styles.topBar}>
        {/* 专注 / 行程 分段控制器 */}
        <View style={styles.segmentedControl}>
          <Touch
            style={[styles.segmentBtn, tab === 'focus' && styles.segmentBtnActive]}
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
            style={[styles.segmentBtn, tab === 'travel' && styles.segmentBtnActive]}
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

        {!colors.apple && historyButton}
      </View>

      {/* 统一时间范围胶囊筛选器 */}
      <View style={styles.rangeRow}>
        {rangeOptions.map((opt) => {
          const isActive = range === opt.key;
          return (
            <Touch
              key={opt.key}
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

      {/* 统计主内容滚动区 */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {tab === 'focus' ? (
          <FocusInsights
            focusSessions={focusSessions}
            emptyState={emptyState}
            key={range}
            now={now}
            range={range}
            onRenameTask={handleStartRenameFocus}
            onOpenHistory={() => setShowFocusHistory(true)}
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
        focusSessions={focusSessions}
        onUpdateFocusSession={async (id, patch) => {
          await updateFocusSession(id, patch);
          await loadData();
        }}
        onDeleteFocusSession={async (id) => {
          await deleteFocusSession(id);
          await loadData();
        }}
      />

      {/* 单条行程详情弹层（从最近 3 条行程预览点击打开） */}
      {detailTrip && (
        <Modal visible={Boolean(detailTrip)} animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setDetailRecordId(null)}>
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
        <Modal visible={Boolean(mapTrip)} animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setMapTrip(null)}>
          <RouteMapScreen route={{ params: { trip: mapTrip } }} navigation={{ goBack: () => setMapTrip(null) }} />
        </Modal>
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
      <Dialog visible={Boolean(renameFocusTarget)} onClose={() => setRenameFocusTarget(null)}>
        <Text style={styles.dialogTitle}>{t('home.renameFocusTitle')}</Text>
        <Text style={styles.dialogSubTitle}>{t('insights.renameBatchDesc')}</Text>
        <Field label={t('home.renameFocusTitle')}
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
                onPress={() => setFocusDraftName(label)}
              >
                <Text style={styles.presetText}>{label}</Text>
              </Touch>
            );
          })}
        </View>
        <View style={styles.dialogActions}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={() => setRenameFocusTarget(null)} />
          <Btn label={t('common.save')} onPress={confirmRenameFocus} />
        </View>
      </Dialog>
    </Scene>
  );
}

const makeStyles = (colors, isDark) =>
  StyleSheet.create({
    emptyCard: {
      backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1,
      borderRadius: radius.lg, alignItems: 'center', padding: 24, gap: 10, marginVertical: 12,
    },
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    topBar: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    segmentedControl: {
      ...(colors.apple && { flex: 1, borderRadius: 16 }),
      flexDirection: 'row',
      backgroundColor: colors.chip,
      borderRadius: 20,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.line,
    },
    segmentBtn: {
      ...(colors.apple && { flex: 1, alignItems: 'center' }),
      minWidth: 48,
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 16,
    },
    segmentBtnActive: {
      backgroundColor: colors.surface,
      ...shadow.sm,
    },
    segmentText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink2,
    },
    segmentTextActive: {
      color: colors.primaryStrong,
      fontWeight: '700',
    },
    historyBtn: {
      minWidth: 48,
      minHeight: 48,
      justifyContent: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      ...shadow.sm,
    },
    historyBtnText: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink,
    },
    rangeRow: colors.apple ? {
      flexDirection: 'row', borderRadius: 16, backgroundColor: colors.chip, padding: 4, marginHorizontal: 16, marginBottom: 12, gap: 4,
    } : {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingBottom: 12,
      gap: 8,
    },
    rangeChip: colors.apple ? {
      flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    } : {
      minWidth: 48,
      minHeight: 48,
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      ...shadow.sm,
    },
    rangeChipActive: colors.apple ? { backgroundColor: colors.surface, ...colors.shadow.sm } : {
      backgroundColor: colors.primaryStrong,
      borderColor: colors.primaryStrong,
    },
    rangeChipText: {
      textAlign: 'center',
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink2,
    },
    rangeChipTextActive: {
      color: colors.apple ? colors.ink : colors.onPrimary,
      fontWeight: '700',
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingBottom: 28,
      gap: 12,
    },
    dialogTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.ink,
    },
    dialogSubTitle: {
      fontSize: 13,
      color: colors.ink3,
      marginTop: -8,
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
      backgroundColor: colors.chip,
      borderWidth: 1,
      borderColor: colors.line,
    },
    presetText: {
      fontSize: 13,
      color: colors.ink2,
    },
    dialogActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 4,
    },
  });
