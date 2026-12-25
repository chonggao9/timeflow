import { Touch } from '../Surface';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { TRANSPORT_MODES } from '../../utils/travelRules';
import { Btn, Dialog } from '../Controls';
import ModeIcon from '../ModeIcon';

export default function SegmentModeSheet({
  visible,
  title,
  currentMode = 'walk',
  onSelectMode,
  onClose,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();

  if (!visible) return <Dialog visible={false} sheet onClose={onClose} />;

  const styles = makeStyles(colors);

  return (
    <Dialog sheet visible={visible} onClose={onClose}>
      <Text style={styles.dialogTitle}>{title || t('home.changeSegmentMode')}</Text>
      <View style={styles.segModeGrid}>
        {TRANSPORT_MODES.map((m) => {
          const isCur = currentMode === m;
          return (
            <Touch
              key={'seg-mode-' + m}
              accessibilityRole="radio" accessibilityState={{ checked: isCur }} accessibilityLabel={t('mode.' + m)}
              style={[styles.segModeItem, isCur && styles.segModeItemActive]}
              onPress={() => {
                onSelectMode(m);
              }}
              activeOpacity={0.7}
            >
              {isCur && (
                <Ionicons
                  name="checkmark"
                  size={14}
                  color={colors.primaryStrong}
                  style={{ position: 'absolute', top: 5, right: 6 }}
                />
              )}
              <ModeIcon mode={m} size={20} color={isCur ? colors.primaryStrong : colors.textSecondary} />
              <Text style={[styles.segModeText, isCur && styles.segModeTextActive]}>
                {t('mode.' + m)}
              </Text>
            </Touch>
          );
        })}
      </View>
      <Btn variant="ghost" label={t('common.cancel')} onPress={onClose} />
    </Dialog>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    dialogTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
      marginBottom: 14,
      textAlign: 'center',
    },
    segModeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'center',
      marginBottom: 16,
    },
    segModeItem: {
      width: '30%',
      minHeight: 60, paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.hairline,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 4,
    },
    segModeItemActive: {
      backgroundColor: colors.primaryTint,
      borderColor: colors.primary,
    },
    segModeText: {
      fontSize: 13, textAlign: 'center',
      fontWeight: '500',
      color: colors.textSecondary,
    },
    segModeTextActive: {
      color: colors.primaryStrong,
      fontWeight: '600',
    },
  });
