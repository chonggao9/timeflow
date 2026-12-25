import { Touch } from '../Surface';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import { Btn, Dialog, Field } from '../Controls';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export default function TripRenameModal({
  visible,
  trip,
  onSave,
  onClose,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (trip) {
      setDraftName(trip.name || '');
    }
  }, [trip, visible]);

  if (!visible || !trip) return <Dialog visible={false} sheet onClose={onClose} />;

  // 推荐名称：根据起点与终点推导（例如「公司 → 家」），以及「日常通勤」
  const suggestions = [];
  if (trip.records && trip.records.length > 0) {
    const first = trip.records[0]?.locationName;
    const last = trip.records[trip.records.length - 1]?.locationName;
    if (first && last && first !== last) {
      suggestions.push(`${first} → ${last}`);
    } else if (first) {
      suggestions.push(first);
    }
  }
  suggestions.push(t('trip.defaultCommute'));

  const handleConfirm = () => {
    onSave(trip.tripId || trip.id, draftName.trim());
  };

  const styles = makeStyles(colors);

  return (
    <Dialog sheet visible={visible} onClose={onClose}>
      <Text style={styles.dialogTitle}>{t('trip.renameTitle')}</Text>
      <Field clearable label={t('trip.renameTitle')} value={draftName} onChangeText={setDraftName}
        placeholder={t('trip.renamePlaceholder')} autoFocus returnKeyType="done" onSubmitEditing={handleConfirm} />

      <View>
        <Text style={styles.sectionLabel}>{t('trip.recommendName')}</Text>
        <View style={styles.chipRow}>
          {suggestions.map((sug, idx) => (
            <Touch
              key={'sug-' + idx}
              style={styles.chip}
              onPress={() => setDraftName(sug)}
              activeOpacity={0.7}
            >
              <Ionicons name="sparkles-outline" size={12} color={colors.primaryStrong} />
              <Text style={styles.chipText}>{sug}</Text>
            </Touch>
          ))}
        </View>
      </View>

      <View style={styles.buttonRow}>
        <Btn variant="ghost" label={t('common.cancel')} onPress={onClose} />
        <Btn label={t('common.save')} onPress={handleConfirm} />
      </View>
    </Dialog>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    dialogTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    sectionLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    chip: {
      minHeight: 48, maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.hairline,
      gap: 4,
    },
    chipText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    buttonRow: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      gap: 10,
      marginTop: 4,
    },
  });
