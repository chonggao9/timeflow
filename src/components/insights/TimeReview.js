import Page, { usePage } from '../Page';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touch } from '../Surface';
import Animated from 'react-native-reanimated';
import { useContentTransition, useIndicator } from './InsightsMotion';
import { Dialog } from '../Controls';
import ReviewCalendar from './ReviewCalendar';
import useReviewSwipe from './useReviewSwipe';
import { metricArt } from './Bento';
import RollingValue from './RollingValue';
import { BasisBar, ReviewColumn, TimelineEvent, useReviewEntrance } from './ReviewMotion';
import RangeChip from './RangeChip';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { getCurrentTripId } from '../../storage/store';
import { habitTarget, habitLogs } from '../../utils/habits';
import { dayKey } from '../../utils/planner';
import { progressLabel, quantity, habitSources } from '../habits/Parts';
import { buildReview } from '../../utils/timeReview';
import { addDays, formatLocalTime, dayStart } from '../../utils/dateUtils';
import { formatTripDuration, isPlaceholderName } from '../../utils/stats';
import { getCategoryMeta, normalizeCategory } from '../../utils/focusCategories';
import { isUnnamedFocus } from '../../utils/focusRules';

export default function TimeReview({ initialPeriod, initialDate = null, now, status, refresh, records, focusSessions, plans = [], onClose, onNavigate, onTrip }) {
  const page = usePage(true, onClose);
  const { colors, reduced } = useTheme();
  const { t, lang, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  const [period, setPeriod] = useState(initialPeriod);
  const calendarCache = useRef(null);
  const [calendar, setCalendar] = useState(false);
  const [anchor, setAnchor] = useState(initialDate);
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
  const day = dayKey(start);
  const daily = useMemo(() => {
    if (week) return [];
    const log = habitLogs(plans.filter(r => r.day === day || r.kind === 'link'), sessions);
    return plans.filter(h => h.kind === 'habit').map(h => {
      const entry = log.get(h.id)?.get(day);
      return { h, entry, amount: entry?.amount || 0, goal: habitTarget(h, day) };
    }).filter(row => row.goal || row.amount);
  }, [plans, sessions, day, week]);
  const periods = useIndicator(period);
  const metrics = useIndicator(metric);
  const { dateStyle, contentStyle } = useContentTransition(start, period);
  const category = requestedFilter?.category;
  const listed = useMemo(() => category ? sessions.filter(row => normalizeCategory(row.category) === category) : sessions,
    [sessions, category]);
  const filter = (requestedFilter === 'travel' ? trips : listed).length
    ? category ? 'focus' : requestedFilter : null;
  useEffect(() => {
    if (!filter && requestedFilter) setFilter(null);
  }, [filter, requestedFilter]);
  const elapsed = useReviewEntrance(period, start, ready && !filter && !report.empty, reduced);
  const numbers = useRef({ currentValues: {}, from: null });
  const reveal = useRef(null);
  useEffect(() => {
    if (!ready || filter || report.empty) {
      numbers.current.from = null;
      reveal.current = null;
    }
  }, [ready, filter, report.empty]);
  const singlePoint = trips.length === 1 && trips[0].count === 1;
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
    numbers.current.from = nextPeriod === period && !restore ? {
      focus: sessions.length ? { text: metricValue('focus'), amount: totals.focus } : undefined,
      travel: trips.length && !singlePoint ? { text: metricValue('travel'), amount: totals.travel } : undefined,
    } : null;
    reveal.current = null;
    if (!restore) position.current[nextPeriod] = 0;
    setExpanded(restore?.expanded ?? false);
    setPeriod(nextPeriod);
    setAnchor(nextAnchor);
    setOrigin(!week && nextPeriod === 'day' ? origin : parent);
    setFilter(null);
    setCompare(restore?.compare ?? false);
  }
  const previous = !filter && (report.canGoBack || (!week && plans.some(h => h.kind === 'habit' && h.day < day))) ? () => change(period, addDays(date, week ? -7 : -1)) : null;
  const next = !filter && !current ? () => change(period, Math.min(now, addDays(date, week ? 7 : 1))) : null;
  const swipe = useReviewSwipe(width, reduced, previous, next);
  function back() {
    if (calendar) setCalendar(false);
    else if (filter) {
      numbers.current.from = null;
      reveal.current = null;
      setFilter(null);
    } else if (origin) change('week', origin.anchor, null, origin);
    else page.close();
  }
  const drill = d => change('day', d.start, { anchor: anchor ?? date, expanded, compare });
  const duration = seconds => formatTripDuration(seconds, lang);
  const metricValue = key => key === 'travel' && singlePoint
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
    const Label = filter ? View : Touch;
    return (
      <Animated.View style={[{ flex: 1 }, dateStyle]}>
        <Label accessible accessibilityLabel={[to ? from + ' – ' + to : from, caption, !filter && t('review_pick')].filter(Boolean).join(' · ')}
          {...(!filter && { onPress: () => setCalendar(true) })} style={{ gap: 2, minHeight: 48, justifyContent: 'center' }}>
          <View style={s.dateRange}>
            <Text style={[s.date, ink]}>{from}{to ? ' – ' : ''}</Text>
            {!!to && <Text style={[s.date, ink]}>{to}</Text>}
          </View>
          {(!filter || !!caption) && <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 3 }}>
            {!!caption && <Text style={[sub, s.center]}>{caption}</Text>}
            {!filter && <Ionicons name="chevron-down" color={colors.primaryStrong} size={14} />}
          </View>}
        </Label>
      </Animated.View>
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
      <Touch key={key} cardFeedback={!!count} activeOpacity={count ? 0.9 : 1} disabled={!count}
        accessibilityLabel={[label(key), count ? metricValue(key) : t('review_empty'), count && caption].filter(Boolean).join(' · ')}
        accessibilityState={{ disabled: !count }}
        style={[s.metric, !compact && { flex: 1 }]} onPress={() => setFilter(key)}>
        {metricArt(!focus, tint(key), true)}
        <Text style={[s.bold, { color: tint(key) }]}>{label(key)}{count ? ' ›' : ''}</Text>
        {count ? <>
          {!focus && singlePoint ? <Text style={[s.bold, ink]}>{metricValue(key)}</Text> :
            <RollingValue history={numbers} label={key} amount={totals[key]} unitSize={15}
              numberOfLines={fontScale > 1.15 ? 0 : 1} adjustsFontSizeToFit={fontScale <= 1.15}
              style={{ ...s.number, ...ink, fontSize: compact ? 28 : 30 }}>{metricValue(key)}</RollingValue>}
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
            {metrics.indicator}
            {['focus', 'travel'].map(key => (
              <RangeChip key={key} sliding={!reduced} onLayout={e => metrics.measure(key, e.nativeEvent.layout)}
                label={label(key)} selected={key === metric} onPress={() => {
                  if (key !== metric) { setChart(key); setCompare(false); setExpanded(false); }
                }} />
            ))}
          </View>
        </View>
        <ScrollView horizontal contentContainerStyle={s.chart}>
          {days.map((d, index) => {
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
                <ReviewColumn elapsed={elapsed} index={index} peak={peak} travel={metric === 'travel'}
                  today={d.start === dayStart(now)} height={value ? Math.max(3, value / max * 94) : 0} />
                <Text style={[sub, peak && s.peak]}>{weekday}</Text>
              </Touch>
            );
          })}
        </ScrollView>
        <Text style={sub}>{t('insights.unitMinutes')}</Text>
        {cross && <Text style={sub}>{t('review_cross')}</Text>}
        {!!peaks.length && <View style={[s.row, s.peakRow, { backgroundColor: metric === 'travel' ? colors.travelTint : colors.primaryTint }]}>
          <View style={s.chips}>
            <Ionicons name="trending-up-outline" size={18} color={tint(metric)} />
            <Text style={[s.bold, { color: tint(metric), flexShrink: 1 }]}>{label(metric)} · {t('review_peak')}</Text>
          </View>
          {peaks.map(d => button(formatDate(new Date(d.start)) + ' · ' + duration(d[metric]) + ' ›', () => drill(d)))}
        </View>}
      </View>
    );
  }

  function comparison(key, value, prior, currentText, priorText) {
    const max = Math.max(value, prior) || 1;
    return (
      <View style={s.gap}>
        <Text style={sub}>{dates(start, current ? now + 1 : end)} · {currentText}</Text>
        {week && <BasisBar ratio={value / max} color={tint(metric)} animate={reveal.current === key} />}
        <Text style={sub}>{dates(report.prevStart, report.prevEnd)} · {priorText}</Text>
        {week && <BasisBar ratio={prior / max} color={colors.outline} animate={reveal.current === key} />}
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
    const highlight = share ? String(insight.percent) : duration(Math.abs(diff));
    const at = headline.indexOf(highlight);
    const summary = [
      !share && t(current ? 'review_same' : 'review_compare'),
      average ? duration(insight.previous) + ' → ' + duration(insight.current)
        : t('review_days') + ' · ' + insight.days + ' · ' + duration(insight.current),
    ].filter(Boolean).join(' · ');
    const basis = (seconds, n, total) => average
      ? t('review_avgBasis', { avg: duration(seconds), days: n, total: duration(total) }) : duration(seconds);
    return (
      <View>
        <Touch style={s.disclosure} onPress={() => { reveal.current = 'insight'; setExpanded(!expanded); }}
          accessibilityState={{ expanded }} accessibilityLabel={headline + ' · ' + summary}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[s.title, ink]}>{at < 0 ? headline : <>
              {headline.slice(0, at)}<Text style={[s.highlight, { color: tint(metric) }]}>{highlight}</Text>{headline.slice(at + highlight.length)}
            </>}</Text>
            <Text style={sub}>{summary}</Text>
          </View>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
        </Touch>
        {expanded && <View style={s.gap}>
          {share ? <Text style={sub}>{label(metric)} · {duration(totals.focus)}</Text> :
            comparison('insight', insight.current, insight.previous,
              basis(insight.current, insight.days, totals.travel),
              basis(insight.previous, insight.previousDays, report.previous.travel))}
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
      <View style={card} {...swipe.handlers}>
        {week && <View style={s.row}>
          <View style={s.chips}>
            <Ionicons name="sparkles-outline" size={18} color={tint(metric)} />
            <Text accessibilityRole="header" style={[s.title, ink]}>{t('review_insights')}</Text>
          </View>
          <Text style={sub}>{label(metric)}</Text>
        </View>}
        {!!insight && weeklyInsight()}
        {!!insight && showDelta && <View style={{ height: 1, backgroundColor: colors.divider }} />}
        {showDelta && button(label(metric) + ' · ' + basis + ' ' + (delta > 0 ? '+' : '−') + duration(Math.abs(delta)) +
          (compare ? ' ⌃' : ' ⌄'), () => { reveal.current = 'total'; setCompare(!compare); })}
        {compare && showDelta && comparison('total', totals[metric], report.previous[metric],
          duration(totals[metric]), duration(report.previous[metric]))}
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
        t(session.countUp ? 'today_up' : session.partial ? 'insights_partial' : 'review_ended');
      const last = index === rows.length - 1;
      return (
        <TimelineEvent elapsed={elapsed} index={index} last={last} clock={clock}
          accessibilityLabel={[clock, label(kind), name, statusText, value].filter(Boolean).join(' · ')}
          onPress={trip ? () => onTrip(trip, start, end) : undefined}>
          <View style={compact ? { gap: 3 } : s.row}>
            <Text style={[s.eventTitle, ink]}>{name}{trip ? ' ›' : ''}</Text>
            <Text style={[s.duration, { color: tint(kind) }]}>{value}</Text>
          </View>
          <Text style={[sub, session?.partial && { color: colors.warn },
            trip && trip.tripId === activeId && { color: colors.travel }]}>
            {trip ? [label(kind), statusText].filter(Boolean).join(' · ') : statusText}
          </Text>
        </TimelineEvent>
      );
    }
    const endDate = trip && dayStart(time) !== dayStart(trip.endTs) ? formatDate(new Date(trip.endTs)) + ' · ' : '';
    return (
      <Row style={[card, s.record]} {...(trip ? { cardFeedback: true, activeOpacity: 0.9, onPress: () => onTrip(trip, start, end) } : {})}>
        <Text style={sub}>{week ? formatDate(new Date(time)) + ' · ' : ''}{formatLocalTime(time)}
          {trip && trip.count > 1 ? ' – ' + endDate + formatLocalTime(trip.endTs) : ''}
          {trip && trip.tripId === activeId ? ' · ' + t('home.tripOngoing') : ''}
          {session?.countUp ? ' · ' + t('today_up') : session?.partial ? ' · ' + t('insights_partial') : ''}</Text>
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
          {periods.indicator}
          {['day', 'week'].map(key => (
            <RangeChip key={key} sliding={!reduced} onLayout={e => periods.measure(key, e.nativeEvent.layout)}
              label={t(key === 'day' ? 'review_day' : 'review_week')}
              selected={period === key} onPress={() => { if (period !== key) change(key, anchor); }} />
          ))}
        </View>}
        <View style={s.period} {...swipe.handlers}>
          {!filter && button('‹', previous, !previous, t('review_prev'))}
          {periodLabel()}
          {!filter && button('›', next, !next, t('review_next'))}
        </View>
        {!current && !filter && button(t(week ? 'insights.rangeWeek' : 'insights.rangeToday'), () => change(period, null))}
      </View>
      <Animated.View style={[s.gap, contentStyle, swipe.style]}>
        {!filter && daily.length > 0 && <View style={card} {...swipe.handlers}>
          <Text style={[s.title, ink]}>{t('today_habits')}  {daily.filter(row => row.goal && row.amount >= row.goal).length} / {daily.filter(row => row.goal).length}</Text>
          {daily.map(({h, amount, goal, entry}) => <View key={h.id} style={s.row}>
            <View style={{flex: 1}}>
              <Text style={ink}>{goal && amount >= goal ? '✓  ' : ''}{h.name}</Text>
              {!!entry && <Text style={sub}>{habitSources(h, entry, t)}</Text>}
            </View>
            <Text style={sub}>{goal ? progressLabel(h, amount, goal, t) : quantity(h, amount, t)}</Text>
          </View>)}
        </View>}
        {report.empty ? daily.length ? null : <View style={card} {...swipe.handlers}>
          <Text style={[s.title, ink]}>{t('review_empty')}</Text>
          {button(t('tab_focus'), () => onNavigate('Home'))}
          {button(t('tab_travel'), () => onNavigate('Travel'))}
        </View> : filter ? <View style={card}>
          <Text style={[s.title, ink]}>{category
            ? categoryName(category) + ' · ' + duration(listed.reduce((sum, item) => sum + item.duration, 0))
            : label(filter) + ' · ' + metricValue(filter)}</Text>
          <Text style={sub}>{t('review_recordTime')}</Text>
        </View> : <>
          <View style={s.gap} {...swipe.handlers}>
            <View style={[s.metrics, { backgroundColor: colors.card, flexDirection: compact ? 'column' : 'row' }]}>
              {metricCard('focus')}
              <View style={[{ backgroundColor: colors.divider }, compact ? { height: 1, marginHorizontal: 14 } : { width: 1, marginVertical: 16 }]} />
              {metricCard('travel')}
            </View>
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
      </Animated.View>
    </View>
  );
  return (
    <Page page={page} onRequestClose={back}>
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
            ListHeaderComponent={header} renderItem={info => <Animated.View style={[contentStyle, swipe.style]} {...swipe.handlers}>{renderRow(info)}</Animated.View>} />
        ) : status === 'failed' ? (
          <View style={card}>
            <Text style={ink}>{t('insights_loadFailed')}</Text>
            {button(t('error_reload'), refresh)}
          </View>
        ) : <ActivityIndicator color={colors.primary} />}
        <Dialog visible={calendar} sheet onClose={() => setCalendar(false)}>
          {calendar && <ReviewCalendar plans={week ? undefined : plans} cache={calendarCache} date={date} now={now} week={week} records={records} sessions={focusSessions}
            onClose={() => setCalendar(false)} onPick={value => {
              setCalendar(false);
              change(period, value);
            }} />}
        </Dialog>
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' },
  metrics: { borderRadius: 22, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  period: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  dateRange: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  date: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  center: { textAlign: 'center' },
  button: { minHeight: 48, minWidth: 48, maxWidth: '100%', justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  gap: { gap: 10 },
  card: { padding: 15, borderRadius: 18, gap: 8 },
  metric: { gap: 5, minHeight: 68, padding: 15, overflow: 'hidden' },
  bold: { fontSize: 14, fontWeight: '600' },
  small: { fontSize: 13 },
  title: { fontSize: 17, fontWeight: '600' },
  peakRow: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  number: { lineHeight: 40, fontWeight: '600', fontVariant: ['tabular-nums'] },
  chart: { flexGrow: 1, flexDirection: 'row', alignItems: 'flex-end' },
  bar: { flex: 1, minHeight: 148, justifyContent: 'flex-end', alignItems: 'center', gap: 6 },
  peak: { fontWeight: '700', textDecorationLine: 'underline' },
  highlight: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 6 },
  eventTitle: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  duration: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  record: { marginTop: 10 },
});
