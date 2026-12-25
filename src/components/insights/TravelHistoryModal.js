import Page, { usePage } from '../Page';
import { Touch } from '../Surface';
import React, { useState, useMemo, useCallback, useRef } from 'react';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import usePresence from '../usePresence';
import { View, Text, StyleSheet, Keyboard, ScrollView, useWindowDimensions } from 'react-native';
import { Highlight } from '../Search';
import { HistoryFilters, HistoryEmpty, useHistoryFilters } from './HistoryFilters';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { groupTrips, groupTripsByDate, tripTitle } from '../../utils/travelInsights';
import { computePathStats, formatTripDuration } from '../../utils/stats';
import { formatLocalTime, startOfCalendarRange } from '../../utils/dateUtils';
import ModeIcon from '../ModeIcon';
import { TRANSPORT_MODES, recordedMode } from '../../utils/travelRules';
import TripDetailView from '../TripDetailView';

const hasCoords = (records) => (records || []).filter(r => r.lat != null && r.lng != null).length >= 2;

export default function TravelHistoryModal({
  visible,
  onClose,
  records = [],
  onShowMap,
  onShowReceipt,
  onRenameStop,
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { reduced, colors } = useTheme();
  const { t, lang, formatDate } = useI18n();

  const state = useHistoryFilters();
  const { kind: modeFilter, range } = state.filters;
  const { query } = state;
  const [selectedId, setSelectedId] = useState(null);
  const page = usePage(visible, () => {
    setSelectedId(null);
    state.reset();
    onClose();
  });
  const close = page.close;
  const allTrips = useMemo(() => visible ? groupTrips(records) : [], [records, visible]);
  const selectedTrip = selectedId && allTrips.find(trip => trip.tripId === selectedId);
  React.useEffect(() => {
    if (selectedId && !selectedTrip) setSelectedId(null);
  }, [selectedId, selectedTrip]);
  const { present, progress } = usePresence(!!selectedTrip, reduced, 260, 220);
  // 只有两站详情会展示同路段比较，同一个快照下连续查看时复用统计。
  const getRoutes = useMemo(() => {
    let paths;
    return () => paths ??= computePathStats(records);
  }, [records]);
  const previousTrip = useRef(null);
  if (selectedTrip || !present) previousTrip.current = selectedTrip;
  const detailStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.value) * width }],
  }));
  const { flatItems, count } = useMemo(() => {
    const now = Date.now();
    const start = startOfCalendarRange(now, range);
    let trips = allTrips.filter(tr => tr.records.some(r => r.timestamp >= start && r.timestamp <= now));
    const q = query.trim().toLowerCase();
    if (q) {
      trips = trips.filter(tr =>
        tr.records.some(r => (r.locationName || '').toLowerCase().includes(q))
      );
    }
    if (modeFilter) {
      trips = trips.filter(tr =>
        tr.records.some((r, i) => recordedMode(r, i) === modeFilter)
      );
    }
    const grouped = groupTripsByDate(trips);

    // 扁平化为 header 与 trip 混合数组供 FlashList 使用
    const items = [];
    grouped.forEach(g => {
      items.push({ type: 'header', key: `hdr-${g.ts}`, ts: g.ts, count: g.list.length });
      g.list.forEach(tr => {
        items.push({ type: 'trip', key: `tr-${tr.tripId}-${tr.startTs}`, trip: tr });
      });
    });
    return { flatItems: items, count: trips.length };
  }, [allTrips, query, modeFilter, range]);

  const renderItem = useCallback(({ item }) => {
    if (item.type === 'header') {
      return (
        <View style={styles.dateHeader}>
          <Text style={[styles.dateHeaderText, { color: colors.textSecondary }]}>
            {formatDate(new Date(item.ts))}
          </Text>
          <Text style={[styles.dateHeaderCount, { color: colors.textSecondary }]}>
            {item.count}
          </Text>
        </View>
      );
    }

    const { trip } = item;
    const title = tripTitle(trip.route, t);
    const term = query.trim().toLowerCase();
    const station = term && !title.toLowerCase().includes(term)
      ? trip.records.find(r => r.locationName?.toLowerCase().includes(term))?.locationName : null;
    const dur = formatTripDuration(trip.durationMs / 1000, lang);
    const canShowMap = onShowMap && hasCoords(trip.records);

    return (
      <Touch
        style={[styles.tripCard, { backgroundColor: colors.card, borderColor: colors.hairline }]}
        accessibilityRole="button" onPress={() => { Keyboard.dismiss(); setSelectedId(current => current ?? trip.tripId); }}
        activeOpacity={0.7}
      >
        <View style={styles.tripHead}>
          <View style={[styles.modeWrap, { backgroundColor: colors.travelTint }]}>
            <ModeIcon mode={trip.mode} size={16} color={colors.travel} />
          </View>
          <Text style={[styles.tripTitle, { color: colors.textPrimary }]} numberOfLines={2}>
            <Highlight text={title} query={query} />
          </Text>
          <Text style={[styles.tripDur, { color: colors.textPrimary }]}>{dur}</Text>
        </View>

        {!!station && <Text style={{ color: colors.textSecondary }}><Highlight text={station} query={query} /></Text>}
        <View style={styles.tripMeta}>
          <Text style={[styles.tripMetaText, { color: colors.textSecondary }]}>
            {formatLocalTime(trip.startTs)} · {t('history.stops', { n: trip.count })}
          </Text>
          <View style={styles.metaActions}>
            {onShowReceipt && (
              <Touch
                style={styles.actionIconBtn}
                accessibilityRole="button" accessibilityLabel={t('receipt.btn')}
                onPress={() => { Keyboard.dismiss(); onShowReceipt(trip); }}
              >
                <Ionicons name="receipt-outline" size={15} color={colors.textSecondary} />
              </Touch>
            )}
            {canShowMap && (
              <Touch
                style={styles.actionIconBtn}
                accessibilityRole="button" accessibilityLabel={t('timeline.mapBtn')}
                onPress={() => { Keyboard.dismiss(); onShowMap(trip); }}
              >
                <Ionicons name="map-outline" size={15} color={colors.primary} />
              </Touch>
            )}
            <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
          </View>
        </View>
      </Touch>
    );
  }, [colors, t, lang, query, formatDate, onShowMap, onShowReceipt]);

  if (!visible) return null;

  return (
    <Page page={page} onRequestClose={present ? () => setSelectedId(null) : close}>
      <View style={[styles.modalRoot, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Animated.View style={styles.listContainer} pointerEvents={present ? 'none' : 'auto'}
          importantForAccessibility={present ? 'no-hide-descendants' : 'auto'}>
          <HistoryFilters state={state} count={count} allKinds={t('insights.tripHistoryAllModes')} title={t('insights.tripHistoryTitle')} onClose={close}
            placeholder={t('insights.tripHistorySearchPlaceholder')}
            options={TRANSPORT_MODES.map(key => ({ key, label: t('mode.' + key) }))} />
          {/* FlashList 渲染 */}
          <View style={styles.listWrap}>
            {flatItems.length === 0 ? (
              <ScrollView keyboardShouldPersistTaps="handled">
                <HistoryEmpty reset={state.active ? state.reset : null} hasRecords={!!records.length} label={t('insights.tripHistoryEmpty')} />
              </ScrollView>
            ) : (
              <FlashList keyboardShouldPersistTaps="handled"
                extraData={query}
                data={flatItems}
                renderItem={renderItem}
                estimatedItemSize={72}
                contentContainerStyle={styles.listContent}
                keyExtractor={(item) => item.key}
              />
            )}
          </View>
        </Animated.View>
        {present && previousTrip.current && <Animated.View
          pointerEvents={selectedTrip ? 'auto' : 'none'} importantForAccessibility={selectedTrip ? 'auto' : 'no-hide-descendants'}
          style={[StyleSheet.absoluteFill, { top: insets.top, bottom: insets.bottom, backgroundColor: colors.background }, detailStyle]}>
          <TripDetailView
            trip={previousTrip.current}
            allTrips={allTrips}
            discoveredRoutes={previousTrip.current.records.length === 2 ? getRoutes() : []}
            onClose={() => setSelectedId(null)}
            onRenameStop={onRenameStop}
            onShowMap={onShowMap}
            onShowReceipt={onShowReceipt}
          />
        </Animated.View>}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  listContainer: {
    flex: 1,
  },
  listWrap: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  dateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
    paddingBottom: 6,
  },
  dateHeaderText: {
    fontSize: 12,
    fontWeight: '600',
  },
  dateHeaderCount: {
    fontSize: 11,
  },
  tripCard: {
    borderRadius: 18,
    borderWidth: 0.5,
    padding: 15,
    marginBottom: 10,
    gap: 8,
  },
  tripHead: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeWrap: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripTitle: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 100,
    fontSize: 14,
    fontWeight: '600',
  },
  tripDur: {
    fontSize: 13,
    fontWeight: '600',
  },
  tripMeta: {
    flexWrap: 'wrap',
    columnGap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 34,
  },
  tripMetaText: {
    fontSize: 12,
  },
  metaActions: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIconBtn: {
    minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center',
  },
});
