import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touch } from '../Surface';
import RangeChip from './RangeChip';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { getCurrentTripId } from '../../storage/store';
import { buildReview } from '../../utils/timeReview';
import { addDays, formatLocalTime, dayStart } from '../../utils/dateUtils';
import { formatTripDuration, isPlaceholderName } from '../../utils/stats';
import { getCategoryMeta, normalizeCategory } from '../../utils/focusCategories';
import { isUnnamedFocus } from '../../utils/focusRules';

export default function TimeReview({ initialPeriod, now, status, refresh, records, focusSessions, onClose, onNavigate, onTrip }) {
  const { colors, reduced } = useTheme();
  const { t, lang, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  const [period, setPeriod] = useState(initialPeriod);
  const [anchor, setAnchor] = useState(null);
  const [origin, setOrigin] = useState(null);
  const [chart, setChart] = useState(null);
  const [requestedFilter, setFilter] = useState(null);
  const [timeHelp, setTimeHelp] = useState(false);
  const [compare, setCompare] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(null);
  const activeId = active && active.records === records ? active.id : undefined;
  const list = useRef(null);
  const position = useRef({ day: 0, week: 0 });
  const week = period === 'week';
  const ready = status === 'ready';
  const date = Math.min(anchor ?? now, now);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    getCurrentTripId({ readOnly: true }).then(id => {
      if (live) setActive({ records, id });
    }).catch(() => { if (live) setActive(null); });
    const timer = setTimeout(refresh, Math.max(1, dayStart(now, 1) - Date.now()));
    return () => { live = false; clearTimeout(timer); };
  }, [now, ready, refresh, records]);

  const report = useMemo(() => buildReview({ records, focusSessions }, date, period, now, chart, activeId),
    [records, focusSessions, date, period, now, chart, activeId]);
  const { start, end, current, sessions, trips, days, metric, totals, peaks, longest, delta, insight } = report;
  const category = requestedFilter?.category;
  const listed = useMemo(() => category ? sessions.filter(row => normalizeCategory(row.category) === category) : sessions,
    [sessions, category]);
  const filter = (requestedFilter === 'travel' ? trips : listed).length
    ? category ? 'focus' : requestedFilter : null;
  useEffect(() => {
    if (!filter && requestedFilter) setFilter(null);
  }, [filter, requestedFilter]);
  const rows = useMemo(() => {
    if (week && !filter) return [];
    const focus = filter === 'travel' ? [] : (filter ? listed : sessions).map(item => ({
      id: 'f-' + item.id, time: item.timestamp, session: item,
    }));
    const travel = filter === 'focus' ? [] : trips.map(trip => ({
      id: 't-' + trip.tripId, time: trip.startTs, trip,
    }));
    return [...focus, ...travel].sort((a, b) => a.time - b.time);
  }, [sessions, listed, trips, week, filter]);

  function change(nextPeriod, nextAnchor, parent = null, restore = null) {
    if (!restore) position.current[nextPeriod] = 0;
    setExpanded(restore?.expanded ?? false);
    setPeriod(nextPeriod);
    setAnchor(nextAnchor);
    setOrigin(parent);
    setFilter(null);
    setCompare(restore?.compare ?? false);
  }
  function back() {
    if (filter) setFilter(null);
    else if (origin) change('week', origin.anchor, null, origin);
    else onClose();
  }
  const drill = d => change('day', d.start, { anchor: anchor ?? date, expanded, compare });
  const duration = seconds => formatTripDuration(seconds, lang);
  const metricValue = key => key === 'travel' && trips.length === 1 && trips[0].count === 1
    ? t('review_only') : duration(totals[key]);
  const label = key => t(key === 'focus' ? 'tab_focus' : 'tab_travel');
  const tint = key => key === 'focus' ? colors.primaryStrong : colors.travel;
  const ink = { color: colors.textPrimary };
  const sub = [s.small, { color: colors.textSecondary }];
  const card = [s.card, { backgroundColor: colors.card }];
  const stamp = value => new Date(value).toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric' });
  const dates = (from, until) => week ? stamp(from) + ' – ' + stamp(until - 1)
    : new Date(from).toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' });
  function periodLabel() {
    const first = new Date(start);
    const last = new Date(end - 1);
    const year = new Date(now).getFullYear();
    const showYear = first.getFullYear() !== year || last.getFullYear() !== year;
    const yesterday = !week && start === dayStart(now, -1);
    const caption = current ? t(week ? 'insights.rangeWeek' : 'insights.rangeToday')
      : yesterday ? t('date_yesterday') : week ? '' : first.toLocaleDateString(lang, { weekday: 'short' });
    const eastAsian = /^(zh|ja|ko)/.test(lang);
    const options = { month: eastAsian ? 'long' : 'short', day: 'numeric', year: showYear ? 'numeric' : undefined };
    const sameMonth = week && first.getMonth() === last.getMonth();
    const monthFirst = eastAsian || lang === 'en';
    const shortDay = value => value.toLocaleDateString(lang, { day: 'numeric' });
    const trailingYear = sameMonth && lang === 'en' && showYear;
    const from = sameMonth && !monthFirst
      ? shortDay(first) + (lang === 'de-DE' ? '.' : '')
      : first.toLocaleDateString(lang, trailingYear ? { ...options, year: undefined } : options);
    const to = !week ? '' : sameMonth && monthFirst
      ? shortDay(last) + (trailingYear ? ', ' + last.getFullYear() : '')
      : last.toLocaleDateString(lang, options);
    return (
      <View style={{ flex: 1, gap: 2 }}>
        <View accessible accessibilityLabel={to ? from + ' – ' + to : from} style={s.dateRange}>
          <Text style={[s.date, ink]}>{from}{to ? ' – ' : ''}</Text>
          {!!to && <Text style={[s.date, ink]}>{to}</Text>}
        </View>
        {!!caption && <Text style={[sub, s.center]}>{caption}</Text>}
      </View>
    );
  }
  function tripLabel(trip) {
    const place = r => isPlaceholderName(r.locationName) ? t('common.unnamed') : r.locationName;
    const first = place(trip.records[0]);
    return trip.count === 1 ? first : first + ' → ' + place(trip.records[trip.count - 1]);
  }
  function button(text, onPress, disabled = false, name) {
    return (
      <Touch key={name || text} accessibilityLabel={name || text} accessibilityState={{ disabled }}
        disabled={disabled} onPress={onPress}
        style={[s.button, disabled && { opacity: 0.35 }]}>
        <Text style={[s.bold, { color: colors.primary }, name && { fontSize: 24 }]}>{text}</Text>
      </Touch>
    );
  }

  function metricCard(key) {
    const focus = key === 'focus';
    const count = focus ? sessions.length : trips.length;
    const recorded = days.filter(d => d[key + 'Count']).length;
    const caption = week ? t('review_days') + ' · ' + recorded :
      t(focus ? 'insights.recordsCount' : 'home.statTrips', { n: count });
    return (
      <Touch key={key} disabled={!count} style={[compact ? s.full : s.metric, {
        padding: 10, borderRadius: 14, backgroundColor: focus ? colors.primaryTint : colors.travelTint,
      }]} onPress={() => setFilter(key)}>
        <Text style={[s.bold, { color: tint(key) }]}>{label(key)}{count ? ' ›' : ''}</Text>
        {count ? <>
          <Text style={[s.number, ink]}>{metricValue(key)}</Text>
          <Text style={sub}>{caption}</Text>
        </> : <Text style={sub}>{t('review_empty')}</Text>}
      </Touch>
    );
  }

  function distribution() {
    const max = Math.max(1, ...days.map(d => d[metric]));
    const cross = trips.some(trip => dayStart(trip.startTs) !== dayStart(trip.endTs));
    return (
      <View style={card}>
        <View style={s.row}>
          <Text style={[s.bold, ink]}>{t('review_distribution')}</Text>
          <View style={s.chips}>
            {['focus', 'travel'].map(key => (
              <RangeChip key={key} label={label(key)} selected={key === metric} onPress={() => {
                if (key !== metric) { setChart(key); setCompare(false); setExpanded(false); }
              }} />
            ))}
          </View>
        </View>
        <ScrollView horizontal contentContainerStyle={s.chart}>
          {days.map(d => {
            const peak = peaks.includes(d);
            const value = d[metric];
            const hasData = d[metric + 'Count'] > 0;
            const weekday = new Date(d.start).toLocaleDateString(lang, { weekday: 'short' });
            const single = metric === 'travel' && d.singlePoint;
            const detail = d.future ? t('review_future') : single ? t('review_only') : hasData ? duration(value) : t('review_empty');
            return (
              <Touch key={d.start} disabled={d.future} onPress={() => drill(d)}
                accessibilityLabel={[formatDate(new Date(d.start)), label(metric), detail].join(' · ')}
                style={[s.bar, { minWidth: (single ? 96 : 48) * Math.max(1, fontScale), opacity: d.future ? 0.35 : 1 }]}>
                <Text style={sub}>{d.future ? '' : single ? detail : hasData ? (value && value < 60 ? '<1' : Math.round(value / 60)) : '–'}</Text>
                <View style={{ width: 20, height: value ? Math.max(3, value / max * 94) : 0,
                  borderRadius: 5, borderWidth: value && peaks.length && !peak ? 1 : 0, borderColor: tint(metric),
                  backgroundColor: peak || !peaks.length ? tint(metric) :
                    metric === 'travel' ? colors.travelTint : colors.primaryTint }} />
                <Text style={[sub, peak && s.peak]}>{weekday}</Text>
              </Touch>
            );
          })}
        </ScrollView>
        <Text style={sub}>{t('insights.unitMinutes')}</Text>
        {cross && <Text style={sub}>{t('review_cross')}</Text>}
        {!!peaks.length && <View style={s.row}>
          <Text style={sub}>{label(metric)} · {t('review_peak')}</Text>
          {peaks.map(d => button(formatDate(new Date(d.start)) + ' · ' + duration(d[metric]) + ' ›', () => drill(d)))}
        </View>}
      </View>
    );
  }

  function weeklyInsight() {
    const average = insight.kind === 'average';
    const share = insight.kind === 'share';
    const name = average ? t('review_dailyAvg') : categoryName(insight.category);
    const diff = share ? 0 : insight.current - insight.previous;
    const headline = share ? t('review_share', { category: name, percent: insight.percent })
      : t(diff > 0 ? 'review_more' : 'review_less', { name, duration: duration(Math.abs(diff)) });
    const summary = [
      !share && t(current ? 'review_same' : 'review_compare'),
      average ? duration(insight.previous) + ' → ' + duration(insight.current)
        : t('review_days') + ' · ' + insight.days + ' · ' + duration(insight.current),
    ].filter(Boolean).join(' · ');
    const basis = (seconds, n, total) => average
      ? t('review_avgBasis', { avg: duration(seconds), days: n, total: duration(total) }) : duration(seconds);
    return (
      <View>
        <Touch style={s.disclosure} onPress={() => setExpanded(!expanded)}
          accessibilityState={{ expanded }} accessibilityLabel={headline + ' · ' + summary}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[s.bold, { color: tint(metric) }]}>{headline}</Text>
            <Text style={sub}>{summary}</Text>
          </View>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
        </Touch>
        {expanded && <View style={s.gap}>
          {share ? <Text style={sub}>{label(metric)} · {duration(totals.focus)}</Text> : <>
            <Text style={sub}>{dates(start, current ? now + 1 : end)} · {basis(insight.current, insight.days, totals.travel)}</Text>
            <Text style={sub}>{dates(report.prevStart, report.prevEnd)} · {basis(insight.previous, insight.previousDays, report.previous.travel)}</Text>
          </>}
          {button(t('review_related') + ' ›', () => setFilter(average ? 'travel' : { category: insight.category }))}
        </View>}
      </View>
    );
  }

  function findings() {
    if (!delta && !insight && !longest.length) return null;
    const showDelta = !!delta && !insight?.merged;
    const basis = t(current ? 'review_same' : 'review_compare');
    return (
      <View style={card}>
        {week && <View style={s.row}>
          <Text accessibilityRole="header" style={[s.title, ink]}>{t('review_insights')}</Text>
          <Text style={sub}>{label(metric)}</Text>
        </View>}
        {!!insight && weeklyInsight()}
        {!!insight && showDelta && <View style={{ height: 1, backgroundColor: colors.divider }} />}
        {showDelta && button(label(metric) + ' · ' + basis + ' ' + (delta > 0 ? '+' : '−') + duration(Math.abs(delta)) +
          (compare ? ' ⌃' : ' ⌄'), () => setCompare(!compare))}
        {compare && showDelta && <View style={s.gap}>
          <Text style={sub}>{dates(start, current ? now + 1 : end)} · {duration(totals[metric])}</Text>
          <Text style={sub}>{dates(report.prevStart, report.prevEnd)} · {duration(report.previous[metric])}</Text>
        </View>}
        {!!longest.length && button(t('review_longest') + ' · ' + (longest.length === 1
          ? tripLabel(longest[0]) : t('home.statTrips', { n: longest.length })) + ' · ' +
          duration(longest[0].durationMs / 1000) + ' ›',
          () => longest.length === 1 ? onTrip(longest[0], start, end) : setFilter('travel'))}
      </View>
    );
  }

  function categoryName(key) {
    const meta = getCategoryMeta(key, t);
    return meta.name.replace(meta.emoji, '').trim();
  }

  function renderRow({ item, index }) {
    const { session, trip, time } = item;
    const Row = trip ? Touch : View;
    const task = session && (isUnnamedFocus(session.goalName) ? t('home.unnamedFocus') : session.goalName);
    if (!filter) {
      const kind = trip ? 'travel' : 'focus';
      const name = trip ? tripLabel(trip) : task;
      const clock = formatLocalTime(time);
      const value = trip?.count === 1 ? t('review_only') : duration(session ? session.duration : trip.durationMs / 1000);
      const statusText = trip ? [
        trip.count > 1 && t('review_lastPoint', { time: formatLocalTime(trip.endTs) }),
        trip.tripId === activeId && t('home.tripOngoing'),
      ].filter(Boolean).join(' · ') : categoryName(session.category) + ' · ' +
        t(session.partial ? 'insights_partial' : 'review_ended');
      const first = index === 0, last = index === rows.length - 1;
      return (
        <Row accessible accessibilityLabel={[clock, label(kind), name, statusText, value].filter(Boolean).join(' · ')}
          style={[s.event, { backgroundColor: colors.card }, first && s.first, last && s.last]}
          {...(trip ? { onPress: () => onTrip(trip, start, end) } : {})}>
          <Text style={[s.clock, ink]}>{clock}</Text>
          <View style={s.rail}>
            {!first && <View style={[s.stem, { backgroundColor: colors.divider }]} />}
            <View style={[s.node, { backgroundColor: trip ? colors.travelTint : colors.primaryTint }]}>
              <Ionicons name={trip ? 'location-outline' : 'timer-outline'} size={16} color={tint(kind)} />
            </View>
            {!last && <View style={[s.tail, { backgroundColor: colors.divider }]} />}
          </View>
          <View style={s.eventText}>
            <View style={compact ? { gap: 3 } : s.row}>
              <Text style={[s.bold, ink, { flexShrink: 1 }]}>{name}{trip ? ' ›' : ''}</Text>
              <Text style={[ink, s.bold]}>{value}</Text>
            </View>
            <Text style={sub}>{trip ? [label(kind), statusText].filter(Boolean).join(' · ') : statusText}</Text>
          </View>
        </Row>
      );
    }
    const endDate = trip && dayStart(time) !== dayStart(trip.endTs) ? formatDate(new Date(trip.endTs)) + ' · ' : '';
    return (
      <Row style={[card, s.record]} {...(trip ? { onPress: () => onTrip(trip, start, end) } : {})}>
        <Text style={sub}>{week ? formatDate(new Date(time)) + ' · ' : ''}{formatLocalTime(time)}
          {trip && trip.count > 1 ? ' – ' + endDate + formatLocalTime(trip.endTs) : ''}
          {trip && trip.tripId === activeId ? ' · ' + t('home.tripOngoing') : ''}
          {session?.partial ? ' · ' + t('insights_partial') : ''}</Text>
        <View style={s.row}>
          <Text style={[s.bold, { flexShrink: 1, color: tint(trip ? 'travel' : 'focus') }]}>
            {trip ? tripLabel(trip) + ' ›' : task}
          </Text>
          <Text style={ink}>{trip?.count === 1 ? t('review_only') : duration(session ? session.duration : trip.durationMs / 1000)}</Text>
        </View>
      </Row>
    );
  }

  function restorePosition() {
    const offset = position.current[period];
    if (!filter && offset > 0) list.current?.scrollToOffset({ offset, animated: false });
  }

  const header = (
    <View style={s.gap} onLayout={week && !filter ? restorePosition : undefined}>
      <View>
        {!filter && <View style={s.chips}>
          {['day', 'week'].map(key => (
            <RangeChip key={key} label={t(key === 'day' ? 'review_day' : 'review_week')}
              selected={period === key} onPress={() => { if (period !== key) change(key, anchor); }} />
          ))}
        </View>}
        <View style={s.period}>
          {!filter && button('‹', () => change(period, addDays(date, week ? -7 : -1)), !report.canGoBack, t('review_prev'))}
          {periodLabel()}
          {!filter && button('›', () => change(period, Math.min(now, addDays(date, week ? 7 : 1))), current, t('review_next'))}
        </View>
        {!current && !filter && button(t(week ? 'insights.rangeWeek' : 'insights.rangeToday'), () => change(period, null))}
      </View>
      {report.empty ? <View style={card}>
        <Text style={[s.title, ink]}>{t('review_empty')}</Text>
        {button(t('tab_focus'), () => onNavigate('Home'))}
        {button(t('tab_travel'), () => onNavigate('Travel'))}
      </View> : filter ? <View style={card}>
        <Text style={[s.title, ink]}>{category
          ? categoryName(category) + ' · ' + duration(listed.reduce((sum, item) => sum + item.duration, 0))
          : label(filter) + ' · ' + metricValue(filter)}</Text>
        <Text style={sub}>{t('review_recordTime')}</Text>
      </View> : <>
        <View style={s.gap}>
          <View style={s.metrics}>{metricCard('focus')}{metricCard('travel')}</View>
          <Text style={sub}>{t('review_overlap')}</Text>
        </View>
        {week && distribution()}
        {findings()}
        {!week && <>
          <View style={s.row}>
            <Text accessibilityRole="header" style={[s.title, ink]}>{t('review_timeline')}</Text>
            <Touch style={s.button} accessibilityState={{ expanded: timeHelp }} onPress={() => setTimeHelp(!timeHelp)}>
              <Text style={[s.small, { color: colors.primaryStrong }]}>{t('review_timeHelp')}</Text>
            </Touch>
          </View>
          {timeHelp && <Text style={[sub, { marginBottom: 10 }]}>{t('review_recordTime')}</Text>}
        </>}
      </>}
    </View>
  );
  return (
    <Modal visible statusBarTranslucent animationType={reduced ? 'none' : 'slide'} onRequestClose={back}>
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.background }}>
        <View style={s.period}>
          {button('‹', back, false, t('common_back'))}
          <Text accessibilityRole="header" style={[s.title, ink, s.center, { flex: 1 }]}>
            {t(filter ? 'review_records' : 'review_title')}
          </Text>
          <View style={{ width: 48 }} />
        </View>
        {ready ? (
          <FlashList ref={list}
            onScroll={filter ? undefined : event => { position.current[period] = event.nativeEvent.contentOffset.y; }}
            onLoad={week ? undefined : restorePosition}
            extraData={activeId}
            key={period + start + filter} data={rows} keyExtractor={row => row.id} estimatedItemSize={90}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
            ListHeaderComponent={header} renderItem={renderRow} />
        ) : status === 'failed' ? (
          <View style={card}>
            <Text style={ink}>{t('insights_loadFailed')}</Text>
            {button(t('error_reload'), refresh)}
          </View>
        ) : <ActivityIndicator color={colors.primary} />}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  period: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  dateRange: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  date: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  center: { textAlign: 'center' },
  button: { minHeight: 48, minWidth: 48, maxWidth: '100%', justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  gap: { gap: 10 },
  card: { padding: 15, borderRadius: 18, gap: 8 },
  metric: { flex: 1, gap: 4, minHeight: 48 },
  full: { width: '100%', gap: 4, minHeight: 48 },
  bold: { fontSize: 14, fontWeight: '600' },
  small: { fontSize: 13 },
  title: { fontSize: 17, fontWeight: '600' },
  number: { fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  chart: { flexGrow: 1, flexDirection: 'row', alignItems: 'flex-end' },
  bar: { flex: 1, minHeight: 135, justifyContent: 'flex-end', alignItems: 'center', gap: 6 },
  peak: { fontWeight: '700', textDecorationLine: 'underline' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 6 },
  event: { flexDirection: 'row', gap: 9, paddingHorizontal: 12, minHeight: 64 },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  clock: { fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '600', paddingTop: 14 },
  rail: { alignItems: 'center', paddingTop: 12 },
  stem: { position: 'absolute', top: 0, width: 1, height: 12 },
  node: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tail: { width: 1, flex: 1 },
  eventText: { flex: 1, paddingVertical: 13, gap: 4 },
  record: { marginTop: 10 },
});
