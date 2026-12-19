import { Touch } from '../Surface';
import React, { useState } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { Btn, Dialog, Field } from '../Controls';

const initial = { range: 'all', query: '', kind: null };

export function useHistoryFilters() {
  const [filters, set] = useState(initial);
  const reset = () => set(initial);
  const active = filters.range !== 'all' || !!filters.query || !!filters.kind;
  return { filters, set, reset, active };
}

export function HistoryFilters({ state, title, placeholder, allKinds, options, onClose }) {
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
      set({ ...filters, [field]: key });
      setOpen(null);
    };
    const option = ({ key, label }) => {
      const selected = filters[field] === key;
      return (
        <Touch key={key ?? 'any'} accessibilityRole="button" accessibilityState={{ selected }}
          onPress={() => selected && open === null ? setOpen(field) : select(key)}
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
          style={styles.action} onPress={() => setOpen(field)}>
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.primaryStrong} />
        </Touch>
        {open === field && (
          <Dialog sheet visible onClose={() => setOpen(null)}>
            {choices.map(option)}
            <Btn variant="ghost" label={t('common.cancel')} onPress={() => setOpen(null)} />
          </Dialog>
        )}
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
      {active && (
        <Touch style={[styles.action, { alignSelf: 'flex-start' }]} accessibilityRole="button" onPress={reset}>
          <Text style={{ color: colors.primaryStrong, fontWeight: '600' }}>{t('history_reset')}</Text>
        </Touch>
      )}
      <Field label={placeholder} placeholder={placeholder} returnKeyType="search" value={filters.query}
        onChangeText={query => set({ ...filters, query })} />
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

export function HistoryEmpty({ hasRecords, label }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Text accessibilityLiveRegion="polite" style={{ padding: 16, textAlign: 'center', color: colors.textSecondary }}>
      {hasRecords ? t('history.noMatch') : label}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  chip: { flexShrink: 1, minWidth: 48, minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderRadius: 99,
    alignItems: 'center', justifyContent: 'center' },
});
