import React from 'react';
import { Text } from 'react-native';
import { Btn, Dialog } from './Controls';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';

export default function AbandonActionModal({
  visible,
  onClose,
  onContinue,
  onEarlyFinish,
  onAbandon,
  focusedSec = 0,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const focusedMin = Math.floor(focusedSec / 60);
  const canEarlyFinish = focusedSec >= 60;

  return (
    <Dialog sheet visible={visible} onClose={onClose}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.ink, textAlign: 'center' }}>
        {t('pomodoro.abandonModalTitle')}
      </Text>
      <Btn label={t('pomodoro.continueFocus')} onPress={onContinue} />
      {canEarlyFinish && (
        <Btn variant="ghost" label={t('pomodoro.earlyFinishAndSave', { min: focusedMin })} onPress={onEarlyFinish} />
      )}
      <Btn variant="danger" label={t('pomodoro.abandonNoLog')} onPress={onAbandon} />
    </Dialog>
  );
}
