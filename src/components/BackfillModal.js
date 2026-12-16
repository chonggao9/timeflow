import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { formatLocalTime } from '../utils/dateUtils';
import { Btn, Dialog, Field } from './Controls';

const OFFSETS = [
  { min: 0, labelKey: 'home.justNow' },
  { min: 5, labelKey: 'home.m5Ago' },
  { min: 15, labelKey: 'home.m15Ago' },
  { min: 30, labelKey: 'home.m30Ago' },
  { min: 60, labelKey: 'home.h1Ago' },
];

export default function BackfillModal({
  visible,
  onClose,
  onSave,
  commonPlaces = [],
  initial,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [choice, setChoice] = useState(() => initial.timestamp != null
    ? { timestamp: initial.timestamp, offsetMin: null }
    : { timestamp: Date.now() - 5 * 60000, offsetMin: 5 });
  const [selectedPlace, setSelectedPlace] = useState(commonPlaces[0] || '');
  const [customInput, setCustomInput] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(!commonPlaces.length);
  const [saving, setSaving] = useState(false);
  const finalPlaceName = isCustomMode ? customInput.trim() : selectedPlace.trim();

  const handleSelectPlace = (place) => {
    setIsCustomMode(false);
    setSelectedPlace(place);
  };

  const handleOpenCustom = () => {
    setIsCustomMode(true);
    setSelectedPlace('');
  };

  const handleConfirm = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        timestamp: choice.timestamp,
        tripId: choice.offsetMin === null ? initial.tripId : undefined,
        locationName: finalPlaceName || t('common.unnamed'),
        mode: initial.mode,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog sheet visible={visible} onClose={onClose} busy={saving}>
      {/* Header */}
      <View style={styles.headerRow}>
        <Text style={styles.title}>{t('backfill.title')}</Text>
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onClose}
          activeOpacity={0.7}
          disabled={saving} accessibilityRole="button" accessibilityLabel={t('common_close')}
        >
          <Ionicons name="close" size={20} color={colors.ink2} />
        </TouchableOpacity>
      </View>

      {/* 1. 什么时候？ */}
      <Text style={styles.sectionLabel}>{t('backfill.when')}</Text>
      <View style={styles.pillsRow}>
        {OFFSETS.map((item) => {
          const isActive = choice.offsetMin === item.min;
          return (
            <TouchableOpacity
              accessibilityRole="button" accessibilityState={{ selected: isActive }}
              key={'offset-' + item.min}
              style={[styles.pillBtn, isActive && styles.pillBtnActive]}
              onPress={() => setChoice({ timestamp: Date.now() - item.min * 60000, offsetMin: item.min })}
              activeOpacity={0.7}
            >
              <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                {t(item.labelKey)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 2. 在哪里？ */}
      <View style={styles.labelRow}>
        <Text style={styles.sectionLabel}>{t('backfill.where')}</Text>
        <Text style={styles.sectionSub}>{t('backfill.whereSub')}</Text>
      </View>
      <View style={styles.placePillsWrap}>
        {commonPlaces.slice(0, 5).map((place, idx) => {
          const isSelected = !isCustomMode && selectedPlace === place;
          return (
            <TouchableOpacity
              accessibilityRole="button" accessibilityState={{ selected: isSelected }}
              key={'common-place-' + idx}
              style={[styles.placePill, isSelected && styles.placePillActive]}
              onPress={() => handleSelectPlace(place)}
              activeOpacity={0.7}
            >
              <Ionicons
                name="location-outline"
                size={14}
                color={isSelected ? colors.primaryStrong : colors.ink2}
              />
              <Text
                style={[styles.placePillText, isSelected && styles.placePillTextActive]}
                numberOfLines={1}
              >
                {place}
              </Text>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          style={[styles.placePillDashed, isCustomMode && styles.placePillActive]}
          accessibilityRole="button" accessibilityState={{ selected: isCustomMode }}
          onPress={handleOpenCustom}
          activeOpacity={0.7}
        >
          <Text style={[styles.placePillText, isCustomMode && styles.placePillTextActive]}>
            {t('backfill.searchOther')}
          </Text>
        </TouchableOpacity>
      </View>
      {isCustomMode && (
        <Field label={t('backfill.where')} value={customInput} onChangeText={setCustomInput}
          placeholder={t('backfill.customPlacePlaceholder')} autoFocus returnKeyType="done" />
      )}
      <Text style={styles.mode}>{t('backfill.modeDesc')} · {t('mode.' + initial.mode)}</Text>
      <Btn loading={saving} onPress={handleConfirm}
        label={t('backfill.submitBtn', { time: formatLocalTime(choice.timestamp) })} />
    </Dialog>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    mode: { marginVertical: 16, color: colors.ink2, fontSize: 14 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    title: {
      flex: 1,
      fontSize: 20,
      fontWeight: '800',
      color: colors.ink,
    },
    closeBtn: {
      width: 48,
      minHeight: 48,
      borderRadius: 22,
      backgroundColor: colors.chip,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.ink2,
      marginBottom: 8,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'baseline', flexWrap: 'wrap',
      gap: 6,
      marginBottom: 8,
    },
    sectionSub: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.ink2,
    },
    pillsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 18,
    },
    pillBtn: {
      minHeight: 48,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.line2,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillBtnActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    pillText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.ink2,
    },
    pillTextActive: {
      fontWeight: '800',
      color: colors.primaryStrong,
    },
    placePillsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 16,
    },
    placePill: {
      minHeight: 48,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.line2,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '48%',
    },
    placePillActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    placePillDashed: {
      minHeight: 48,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.ink3,
      borderStyle: 'dashed',
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    placePillText: {
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '600',
      color: colors.ink2,
    },
    placePillTextActive: {
      fontWeight: '800',
      color: colors.primaryStrong,
    },
  });
