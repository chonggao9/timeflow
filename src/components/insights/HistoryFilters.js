import { Touch } from '../Surface';
import React, { useEffect, useState } from 'react';
import { Keyboard, View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import EmptyState from '../EmptyState';
import { SearchField } from '../Search';
import { Btn, Dialog } from '../Controls';

const initial = { range: 'all', query: '', kind: null };

export function useHistoryFilters() {
  const [filters, set] = useState(initial);
  const [applied, apply] = useState('');
  const input = filters.query;
  useEffect(() => {
    if (!input.trim()) {
      apply('');
      return;
    }
    const timer = setTimeout(() => apply(input), 150);
    return () => clearTimeout(timer);
  }, [input]);
  const reset = () => set(initial);
  const active = filters.range !== 'all' || !!filters.query || !!filters.kind;
  return { filters, set, reset, active, query: input.trim() ? applied : '' };
}

export function HistoryFilters({ state, count, title, placeholder, allKinds, options, onClose }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { filters, active, reset, set } = state;

  const { width, fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(null);

  function chips(field, choices) {
    const current = choices.find(item => item.key === filters[field]) || choices[0];
    const quick = width < 360 || fontScale > 1.15 ? [current]
      : [choices[0], current === choices[0] ? choices[1] : current];
    const select = key => {
      Keyboard.dismiss();
      set({ ...filters, [field]: key });
      setOpen(null);
    };
    const showOptions = () => { Keyboard.dismiss(); setOpen(field); };
    const option = ({ key, label }) => {
      const selected = filters[field] === key;
      return (
        <Touch key={key ?? 'any'} accessibilityRole="button" accessibilityState={{ selected }}
          onPress={() => selected && open === null ? showOptions() : select(key)}
          style={[styles.chip, { backgroundColor: selected ? colors.primaryTint : colors.surfaceSecondary,
            borderColor: selected ? colors.primary : 'transparent' }]}>
          <Text style={{ textAlign: 'center', fontSize: 13, fontWeight: selected ? '600' : '500', color: selected ? colors.primaryStrong : colors.textSecondary }}>
            {label}
          </Text>
        </Touch>
      );
    };
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {quick.map(option)}
        <Touch accessibilityRole="button" accessibilityLabel={choices[0].label + ' · ' + t('focus_more')}
          style={styles.action} onPress={showOptions}>
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.primaryStrong} />
        </Touch>
        <Dialog sheet visible={open === field} onClose={() => setOpen(null)}>
          {open === field && choices.map(option)}
          <Btn variant="ghost" label={t('common.cancel')} onPress={() => setOpen(null)} />
        </Dialog>
      </View>
    );
  }

  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.textPrimary, fontSize: 18, fontWeight: '600' }}>{title}</Text>
        <Touch style={styles.action} accessibilityRole="button" accessibilityLabel={t('common_close')} onPress={onClose}>
          <Ionicons name="close" color={colors.textPrimary} size={24} />
        </Touch>
      </View>
      <SearchField placeholder={placeholder} value={filters.query}
        onChangeText={query => set({ ...filters, query })} />
      {active && (
        <View style={[styles.row, { minHeight: 48, justifyContent: 'space-between' }]}>
          {state.query === filters.query && count != null && <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary }}>
            {t('search_results', { n: count })}
          </Text>}
          {count !== 0 && <Touch style={styles.action} accessibilityRole="button" onPress={reset}>
            <Text style={{ color: colors.primaryStrong, fontWeight: '600' }}>{t('history_reset')}</Text>
          </Touch>}
        </View>
      )}
      {chips('range', [
        { key: 'all', label: t('insights.rangeAll') },
        { key: 'today', label: t('insights.rangeToday') },
        { key: 'week', label: t('insights.rangeWeek') },
        { key: 'month', label: t('insights.rangeMonth') },
      ])}
      {chips('kind', [{ key: null, label: allKinds }, ...options])}
    </View>
  );
}

export function HistoryEmpty({ hasRecords, label, reset }) {
  const { t } = useI18n();
  return <EmptyState icon={hasRecords ? 'search-outline' : 'time-outline'}
    title={hasRecords ? t('history.noMatch') : label}
    hint={hasRecords ? t('search_hint') : null}
    action={reset && t('history_reset')} onPress={reset} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  chip: { flexShrink: 1, minWidth: 48, minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderRadius: 99,
    alignItems: 'center', justifyContent: 'center' },
});
