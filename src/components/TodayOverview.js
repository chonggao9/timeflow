import React, { useCallback, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Touch } from './Surface';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { deriveDisplay, elapsedSeconds } from '../pomodoro/engine';
import { formatTripDuration } from '../utils/stats';
import { scenePeriod } from '../utils/todayOverview';

const scenes = {
  morning: require('../../assets/today/morning.jpg'),
  afternoon: require('../../assets/today/afternoon.jpg'),
  dusk: require('../../assets/today/dusk.jpg'),
  night: require('../../assets/today/night.jpg'),
};

export function Landscape({ period }) {
  const { colors } = useTheme();
  return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Image source={scenes[period]} accessible={false} fadeDuration={0} resizeMode="stretch"
      style={{ width: '100%', height: '100%' }} />
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="paper" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor={colors.card} />
          <Stop offset="0.4" stopColor={colors.card} stopOpacity={0.95} />
          <Stop offset="0.54" stopColor={colors.card} stopOpacity={0.86} />
          <Stop offset="0.69" stopColor={colors.card} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#paper)" />
    </Svg>
  </View>;
}

function Metric({ travel, label, value, onPress, stacked }) {
  const { colors } = useTheme();
  const ink = travel ? colors.travel : colors.primary;
  return <Touch onPress={onPress} accessibilityLabel={[label, value].filter(Boolean).join(' · ')}
    style={[s.row, s.metric, !stacked && s.flex]}>
    <View style={[s.badge, { backgroundColor: travel ? colors.travelTint : colors.primaryTint }]}>
      {travel ? <Svg width={21} height={21} viewBox="0 0 24 24">
        <Path d="M8 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9"
          fill="none" stroke={ink} strokeWidth={1.8} strokeLinecap="round" />
      </Svg> : <Ionicons name="stopwatch-outline" size={21} color={ink} />}
    </View>
    <View style={s.flex}>
      <Text style={{ color: ink, fontSize: value ? 13 : 15, fontWeight: '600' }}>{label}</Text>
      {!!value && <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 19 }}>
        {value.split(/([0-9]+)/).map((part, i) => <Text key={i}
          style={i % 2 ? undefined : { fontSize: 13, fontWeight: '500' }}>{part}</Text>)}
      </Text>}
    </View>
    <Ionicons name="chevron-forward" size={15} color={colors.textSecondary} />
  </Touch>;
}

function Activity({ travel, label, value, onPress }) {
  const { colors } = useTheme();
  const color = travel ? colors.travel : colors.primaryStrong;
  return <Touch onPress={onPress} style={[s.row, s.activity,
    { backgroundColor: travel ? colors.travelTint : colors.primaryTint }]}>
    <Ionicons name={travel ? 'navigate-outline' : 'pulse-outline'} size={20} color={color} />
    <Text style={[s.flex, { color, fontWeight: '500' }]}>{label}</Text>
    {!!value && <Text style={{ color, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}</Text>}
    <Ionicons name="chevron-forward" size={16} color={color} />
  </Touch>;
}

// 秒级刷新只更新状态条，计时和结算仍由专注页负责。
function TimerActivity({ timer, onPress }) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    if (!timer.running || (timer.endAt && timer.endAt <= Date.now())) return;
    const id = setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      if (timer.endAt && tick >= timer.endAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [timer]));
  const display = deriveDisplay(timer, now);
  if (display.ended || !timer.sessionId) {
    const label = display.ended && timer.mode !== 'focus' ? t('pomodoro.restEndTitle') : t('pomodoro.pendingLimitDesc');
    return <Activity label={label} onPress={onPress} />;
  }
  const seconds = timer.countUp ? elapsedSeconds(timer, now) : display.remainingSec;
  const clock = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  const focus = timer.mode === 'focus';
  const status = focus ? t('today_focusing') : t('pomodoro.restTitle');
  const title = timer.running ? status : t('pomodoro.pausedLabel');
  const description = focus ? timer.goalName || (!timer.running && t('tab_focus')) : !timer.running && status;
  return <Activity label={[title, description].filter(Boolean).join(' · ')} value={clock} onPress={onPress} />;
}

export default function TodayOverview({ now, day, today, done, count, spent, budget, activity, timer,
  onBudget, onAdd, onReview, onFocus, onTravel }) {
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.15;
  const period = scenePeriod(now);
  const current = day === today;
  const future = day > today;
  const { sessions, trips, focus, travel, activeTrip } = activity;
  const duration = seconds => formatTripDuration(seconds, lang);
  const focusValue = sessions.length ? duration(focus) : null;
  const travelValue = trips.length === 1 && trips[0].count === 1 ? t('review_only') : trips.length ? duration(travel) : null;
  const ink = { color: colors.textPrimary };
  const date = new Date(day + 'T12:00:00').toLocaleDateString(lang, { month: 'short', day: 'numeric', weekday: 'short' });
  const greeting = current ? t(`today_${period}`) : date;
  const summary = future ? t('today_budget') + ' ' + duration(budget * 60) : t('today_invested') + ' ' + duration(spent);
  const empty = focusValue ? t('tab_focus') + ' ' + focusValue : t('today_empty');
  return <View style={{ backgroundColor: colors.card, borderRadius: 22, overflow: 'hidden' }}>
    <View style={s.scene}>
      <Landscape period={period} />
      <View style={s.copy}>
        <Text style={[ink, s.greeting]}>{greeting}</Text>
        <Touch onPress={count ? onBudget : onAdd} style={{ gap: 6, minHeight: 48 }}>
          {count ? <>
            <Text style={[ink, { fontWeight: '500' }]}>
              <Text style={s.count}>{done}</Text> / <Text style={s.total}>{count}</Text> {t('today_done')}
            </Text>
            <View style={[s.track, { backgroundColor: colors.track }]}>
              <View style={{ width: (100 * done / count) + '%', height: 6, backgroundColor: colors.primary }} />
            </View>
            <Text style={[ink, s.small]}>{summary}</Text>
          </> : <>
            <Text style={[ink, s.total]}>{empty}</Text>
            <Text style={{ color: colors.primaryStrong }}>＋ {t('today_add')}</Text>
          </>}
        </Touch>
      </View>
      {!future && <Touch onPress={onReview} accessibilityLabel={t('review_day')} style={s.review}>
        <View style={[s.row, s.pill, { backgroundColor: colors.card }]}>
          <Text style={[ink, s.small, { flexShrink: 1 }]}>{t('review_entry')}</Text>
          <Ionicons name="chevron-forward" size={13} color={colors.textPrimary} />
        </View>
      </Touch>}
    </View>
    {!future && <View style={[s.metrics, !stacked && s.row]}>
      <Metric stacked={stacked} label={current && !focusValue ? t('pomodoro.startFocus') : t('tab_focus')}
        value={focusValue || (!current && '—')} onPress={current ? onFocus : onReview} />
      <View style={[{ backgroundColor: colors.hairline }, stacked ? { height: 1, marginHorizontal: 16 } : { width: 1, height: 40 }]} />
      <Metric travel stacked={stacked} label={current && !travelValue ? t('home.btnStartTrip') : t('tab_travel')}
        value={travelValue || (!current && '—')} onPress={current ? onTravel : onReview} />
    </View>}
    {current && !!(timer?.sessionId || timer?.pendingHarvests?.length) &&
      <TimerActivity timer={timer} onPress={onFocus} />}
    {current && !!activeTrip && <Activity travel onPress={onTravel}
      label={[t('today_travelling'), activeTrip.name].filter(Boolean).join(' · ')} value={t('today_checkIn')} />}
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  scene: { minHeight: 142, justifyContent: 'center', paddingVertical: 14 },
  copy: { width: '54%', paddingLeft: 16, gap: 4 },
  greeting: { fontSize: 16, fontWeight: '600' },
  count: { fontSize: 34, fontWeight: '700' },
  total: { fontSize: 18, fontWeight: '600' },
  track: { width: '84%', borderRadius: 4, overflow: 'hidden', marginBottom: 3 },
  small: { fontSize: 13, fontWeight: '500' },
  review: { position: 'absolute', top: 3, right: 6, minHeight: 48, maxWidth: '41%', paddingHorizontal: 6, justifyContent: 'center' },
  pill: { borderRadius: 18, paddingVertical: 5, paddingLeft: 10, paddingRight: 6, gap: 3 },
  metrics: { paddingVertical: 7 },
  metric: { minHeight: 54, gap: 7, paddingVertical: 4, paddingHorizontal: 12 },
  badge: { width: 35, height: 35, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activity: { minHeight: 48, paddingVertical: 9, paddingHorizontal: 16, gap: 8 },
});
