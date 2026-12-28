import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn } from '../Controls';
import { Touch } from '../Surface';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { dayStart, startOfMonth, startOfWeek } from '../../utils/dateUtils';

export default function ReviewCalendar({ cache, date, now, week, records, sessions, plans, onClose, onPick }) {
  const { colors } = useTheme();
  const { lang, t } = useI18n();
  const [month, setMonth] = useState(() => startOfMonth(date));
  const today = dayStart(now);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { first, marked } = useMemo(() => {
    const last = cache.current;
    if (last && last.records === records && last.sessions === sessions && last.plans === plans && last.today === today &&
        last.zone === zone && now >= last.now && now < last.nextRecord) return last;
    let first = today;
    let nextRecord = Infinity;
    const marked = new Set();
    for (const rows of [records, sessions]) {
      for (const { timestamp } of rows) {
        if (timestamp > now) {
          nextRecord = Math.min(nextRecord, timestamp);
          continue;
        }
        const day = dayStart(timestamp);
        first = Math.min(first, day);
        marked.add(day);
      }
    }
    for (const row of plans || []) {
      if (row.kind === 'habit') first = Math.min(first, Date.parse(row.day + 'T00:00:00'));
      if ((row.kind === 'check' && row.amount) || (row.kind === 'manual' && row.habitId)) {
        const day = Date.parse(row.day + 'T00:00:00');
        if (day <= today) marked.add(day);
      }
    }
    cache.current = { first, marked, today, records, sessions, plans, now, nextRecord, zone };
    return cache.current;
  }, [cache, today, records, sessions, plans, now, zone]);
  const lower = week ? +startOfWeek(first) : first;
  const selected = week ? +startOfWeek(date) : dayStart(date);
  const grid = +startOfWeek(month);
  const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const row = { flexDirection: 'row', alignItems: 'center' };
  const title = { color: colors.textPrimary, fontSize: 16, fontWeight: '600', flex: 1 };
  const icon = (name, label, press, disabled = false) => (
    <Touch accessibilityLabel={t(label)} accessibilityState={{ disabled }} disabled={disabled} onPress={press}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
      <Ionicons name={name} size={20} color={colors.primaryStrong} />
    </Touch>
  );
  const columns = [0, 1, 2, 3, 4, 5, 6];
  return (
    <>
      <View style={row}>
        <Text accessibilityRole="header" style={title}>{t('review_pick')}</Text>
        {icon('close', 'common_close', onClose)}
      </View>
      <View style={row}>
        {icon('chevron-back', 'review_prevMonth', () => setMonth(startOfMonth(dayStart(month, -1))), +month <= lower)}
        <Text accessibilityLiveRegion="polite" style={[title, { textAlign: 'center' }]}>
          {month.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}
        </Text>
        {icon('chevron-forward', 'review_nextMonth', () => setMonth(next), +next > today)}
      </View>
      <View style={row}>
        {columns.map(i => <Text key={i} style={{ flex: 1, textAlign: 'center', color: colors.textSecondary }}>
          {new Date(dayStart(grid, i)).toLocaleDateString(lang, { weekday: 'narrow' })}
        </Text>)}
      </View>
      <View>
        {[0, 1, 2, 3, 4, 5].map(index => {
          const monday = dayStart(grid, index * 7);
          if (monday >= +next) return null;
          const band = week && monday === selected;
          return <View key={monday} style={[row, band && { backgroundColor: colors.primaryTint, borderRadius: 16 }]}>
            {columns.map(i => {
              const day = dayStart(monday, i);
              const d = new Date(day);
              const disabled = day < lower || day > today;
              const active = !week && selected === day;
              const color = active ? colors.onPrimary : band || day === today ? colors.primaryStrong : colors.textPrimary;
              const label = [d.toLocaleDateString(lang, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), day === today && t('insights.rangeToday'),
                marked.has(day) && t('review_hasData')].filter(Boolean).join(' · ');
              return <Touch key={day} accessibilityLabel={label} accessibilityState={{ selected: active || band, disabled }}
                disabled={disabled} onPress={() => onPick(day)}
                style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center',
                  opacity: disabled ? 0.35 : d.getMonth() !== month.getMonth() && !band && !active ? 0.85 : 1 }}>
                <View style={{ width: '100%', maxWidth: 40, aspectRatio: 1, borderRadius: 24, alignItems: 'center',
                  justifyContent: 'center', backgroundColor: active ? colors.primary : undefined,
                  borderWidth: day === today ? 1.5 : 0, borderColor: active ? colors.onPrimary : colors.primary }}>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ color, fontSize: 14, paddingBottom: 4, fontWeight: active || band ? '700' : '500' }}>
                    {d.getDate()}
                  </Text>
                  {marked.has(day) && <View style={{ position: 'absolute', bottom: 3, width: 4, height: 4,
                    borderRadius: 2, backgroundColor: color }} />}
                </View>
              </Touch>;
            })}
          </View>;
        })}
      </View>
      <Btn variant="secondary" label={t(week ? 'insights.rangeWeek' : 'insights.rangeToday')} onPress={() => onPick(null)} />
    </>
  );
}
