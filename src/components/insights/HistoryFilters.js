import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { Field } from '../Controls';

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

  function chips(field, choices) {
    return (
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}>
        {choices.map(({ key, label }) => {
          const selected = filters[field] === key;
          return (
            <TouchableOpacity key={key ?? 'any'} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => set({ ...filters, [field]: key })}
              style={[styles.chip, { backgroundColor: selected ? colors.primarySoft : colors.surface,
                borderColor: selected ? colors.primaryStrong : colors.line }]}>
              <Text style={{ fontWeight: selected ? '700' : '500', color: selected ? colors.primaryStrong : colors.ink }}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  }

  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.ink, fontSize: 21, fontWeight: '800' }}>{title}</Text>
        {active && (
          <TouchableOpacity style={styles.action} accessibilityRole="button" onPress={reset}>
            <Text style={{ color: colors.primaryStrong, fontWeight: '700' }}>{t('history_reset')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.action} accessibilityRole="button" accessibilityLabel={t('common_close')} onPress={onClose}>
          <Ionicons name="close" color={colors.ink} size={24} />
        </TouchableOpacity>
      </View>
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
    <Text accessibilityLiveRegion="polite" style={{ padding: 24, textAlign: 'center', color: colors.ink2 }}>
      {hasRecords ? t('history.noMatch') : label}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  chip: { minWidth: 48, minHeight: 48, paddingHorizontal: 13, borderWidth: 1, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center' },
});
