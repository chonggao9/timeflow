import { Touch } from '../Surface';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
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

  if (!visible) return null;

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
              {colors.apple && isCur && <Text style={{ color: colors.primaryStrong, fontWeight: '700' }}>✓</Text>}
              <ModeIcon mode={m} size={20} color={isCur ? colors.primaryStrong : colors.ink2} />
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
      fontSize: 17,
      fontWeight: '800',
      color: colors.ink,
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
      minHeight: 72, paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.chip,
      borderWidth: 1,
      borderColor: colors.line,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 4,
    },
    segModeItemActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    segModeText: {
      fontSize: 13, textAlign: 'center',
      fontWeight: '500',
      color: colors.ink2,
    },
    segModeTextActive: {
      color: colors.primaryStrong,
      fontWeight: '700',
    },
  });
