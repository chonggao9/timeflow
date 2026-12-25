import { Touch } from '../Surface';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { Btn, Dialog, Field } from '../Controls';
import { isPlaceholderName } from '../../utils/stats';
import { dayStart, formatLocalTime } from '../../utils/dateUtils';
import { TRANSPORT_MODES } from '../../utils/travelRules';
import ModeIcon from '../ModeIcon';

export default function PointEditSheet({
  visible,
  record,
  commonPlaces = [],
  isLastActiveStop = false,
  onSave,
  onDelete,
  onEndTrip,
  onClose,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const [draftName, setDraftName] = useState('');
  const [draftMode, setDraftMode] = useState('walk');
  const [draftTimestamp, setDraftTimestamp] = useState(Date.now());
  const [showMore, setShowMore] = useState(false);
  const [nameRequired, setNameRequired] = useState(false);

  useEffect(() => {
    if (record) {
      setDraftName(!isPlaceholderName(record.locationName) ? record.locationName : '');
      setDraftMode(record.mode || 'walk');
      setDraftTimestamp(record.timestamp || Date.now());
      setShowMore(false);
      setNameRequired(false);
    }
  }, [record, visible]);

  if (!visible || !record) return <Dialog visible={false} sheet onClose={onClose} />;

  const originalName = isPlaceholderName(record.locationName) ? '' : record.locationName;
  const hasChanges = draftName !== originalName || draftMode !== (record.mode || 'walk')
    || draftTimestamp !== record.timestamp;

  const handleSave = () => {
    const name = draftName.trim();
    if (!name) {
      setNameRequired(true);
      return;
    }
    onSave({
      id: record.id,
      locationName: name,
      mode: draftMode,
      timestamp: draftTimestamp,
    });
  };

  const handleDelete = () => {
    Alert.alert(t('home.deleteTitle'), t('home.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => onDelete(record.id),
      },
    ]);
  };

  const styles = makeStyles(colors);

  return (
    <Dialog sheet visible={visible} onClose={onClose}>
      <Text style={styles.dialogTitle}>{t('home.renameTitle')}</Text>
      <Text style={styles.dialogSub}>{t('home.renameSub')}</Text>
      <Field clearable label={t('home.renameTitle')}
        error={nameRequired && !draftName.trim() && t('home.renameEmpty')} value={draftName}
        onChangeText={setDraftName}
        placeholder={t('home.renamePlaceholder')}
        autoFocus={false}
        returnKeyType="done"
        onSubmitEditing={handleSave}
      />

      {/* 常用地点快选芯片 */}
      {commonPlaces.length > 0 && (
        <View style={styles.quickPlaceWrap}>
          <View style={styles.chipRow}>
            {commonPlaces.map((place, pIdx) => {
              const isSelected = draftName === place;
              return (
                <Touch
                  key={'place-chip-' + pIdx}
                  style={[styles.quickChip, isSelected && styles.quickChipActive]}
                  onPress={() => setDraftName(place)}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name="location-outline"
                    size={12}
                    color={isSelected ? colors.primaryStrong : colors.textSecondary}
                  />
                  <Text style={[styles.quickChipText, isSelected && styles.quickChipTextActive]}>
                    {place}
                  </Text>
                </Touch>
              );
            })}
          </View>
        </View>
      )}

      {/* 更多选项折叠开关 */}
      <Touch
        style={styles.toggleMoreBtn}
        onPress={() => setShowMore((prev) => !prev)}
        activeOpacity={0.7}
      >
        <Text style={styles.toggleMoreText}>
          {showMore ? t('home.editLess') : t('home.editMore')}
        </Text>
        <Ionicons
          name={showMore ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={colors.primaryStrong}
        />
      </Touch>

      {/* 第二层：低频选项（折叠展现） */}
      {showMore && (
        <View style={styles.moreSection}>
          {/* 修改打卡时间 */}
          <Text style={styles.dialogSectionLabel}>{t('home.editTime')}</Text>
          <View style={styles.timeEditRow}>
            <View style={styles.timeDisplayPill}>
              <Ionicons name="time-outline" size={15} color={colors.primary} />
              <Text style={styles.timeDisplayText}>{formatLocalTime(draftTimestamp)}</Text>
            </View>
            <View style={styles.timeOffsetBtns}>
              {[-10, -5, 5, 10].map((delta) => (
                <Touch
                  key={'time-adj-' + delta}
                  style={styles.timeOffsetBtn}
                  onPress={() => {
                    const next = draftTimestamp + delta * 60 * 1000;
                    if (dayStart(next) !== dayStart(record.timestamp)) {
                      Alert.alert(t('travel_sameDayOnly'));
                      return;
                    }
                    setDraftTimestamp(next);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.timeOffsetBtnText}>
                    {delta > 0 ? `+${delta}m` : `${delta}m`}
                  </Text>
                </Touch>
              ))}
            </View>
          </View>

          {/* 修改出行方式 */}
          <Text style={styles.dialogSectionLabel}>{t('home.editMode')}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dialogModeScroll}
          >
            {TRANSPORT_MODES.map((m) => {
              const isSelected = draftMode === m;
              return (
                <Touch
                  key={'edit-mode-' + m}
                  style={[styles.dialogModeChip, isSelected && styles.dialogModeChipActive]}
                  onPress={() => setDraftMode(m)}
                  activeOpacity={0.7}
                >
                  <ModeIcon mode={m} size={14} color={isSelected ? colors.primaryStrong : colors.textSecondary} />
                  <Text style={[styles.dialogModeChipText, isSelected && styles.dialogModeChipTextActive]}>
                    {t('mode.' + m)}
                  </Text>
                </Touch>
              );
            })}
          </ScrollView>

          {/* 设为终点与删除点 */}
          <View style={styles.dialogActionRow}>
            {isLastActiveStop && onEndTrip && (
              <Touch accessibilityRole="button" style={styles.endTripBtn} onPress={() => {
                if (hasChanges) Alert.alert(t('trip_saveFirst'));
                else onEndTrip();
              }} activeOpacity={0.7}>
                <Ionicons name="flag-outline" size={13} color={colors.textSecondary} />
                <Text style={styles.endTripBtnText}>{t('trip.markAsEnd')}</Text>
              </Touch>
            )}
            <Touch accessibilityRole="button" style={styles.deleteLink} onPress={handleDelete} activeOpacity={0.7}>
              <Ionicons name="trash-outline" size={13} color={colors.err} />
              <Text style={styles.deleteLinkText}>{t('home.deleteBtn')}</Text>
            </Touch>
          </View>
        </View>
      )}

      <View style={styles.dialogButtons}>
        <Btn variant="ghost" label={t('common.cancel')} onPress={onClose} />
        <Btn label={t('common.save')} onPress={handleSave} />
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
    dialogSub: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    quickPlaceWrap: {
      marginBottom: 10,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    quickChip: {
      minHeight: 48,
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
    quickChipActive: {
      backgroundColor: colors.primaryTint,
      borderColor: colors.primary,
    },
    quickChipText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    quickChipTextActive: {
      color: colors.primaryStrong,
      fontWeight: '600',
    },
    toggleMoreBtn: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
      gap: 4,
      marginTop: 4,
    },
    toggleMoreText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
    moreSection: {
      marginTop: 6,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.hairline,
    },
    dialogSectionLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 6,
      marginTop: 4,
    },
    timeEditRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    timeDisplayPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primaryTint,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      gap: 6,
    },
    timeDisplayText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    timeOffsetBtns: {
      flexDirection: 'row',
      gap: 4,
    },
    timeOffsetBtn: {
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 7,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.hairline,
    },
    timeOffsetBtnText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    dialogModeScroll: {
      flexDirection: 'row',
      gap: 6,
      paddingVertical: 4,
      marginBottom: 12,
    },
    dialogModeChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.hairline,
      gap: 4,
    },
    dialogModeChipActive: {
      backgroundColor: colors.primaryTint,
      borderColor: colors.primary,
    },
    dialogModeChipText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    dialogModeChipTextActive: {
      color: colors.primaryStrong,
      fontWeight: '600',
    },
    dialogActionRow: {
      flexDirection: 'row', flexWrap: 'wrap', gap: 8,
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 6,
    },
    endTripBtn: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
    },
    endTripBtnText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    deleteLink: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
    },
    deleteLinkText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.err,
    },
    dialogButtons: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 14,
    },
  });
