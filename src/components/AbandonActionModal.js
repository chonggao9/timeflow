import React from 'react';
import { Text } from 'react-native';
import { Btn, Dialog } from './Controls';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';

export default function AbandonActionModal({
  visible,
  onContinue,
  onEarlyFinish,
  onAbandon,
  focusedSec = 0,
  isPaused,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const focusedMin = Math.floor(focusedSec / 60);
  const canEarlyFinish = focusedSec >= 60;

  return (
    <Dialog sheet visible={visible} onClose={onContinue}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: colors.textPrimary, textAlign: 'center' }}>
        {t('pomodoro.abandonModalTitle')}
      </Text>
      <Text style={{ fontSize: 14, color: colors.textSecondary, textAlign: 'center' }}>
        {canEarlyFinish
          ? t('pomodoro.unsaved', { min: focusedMin })
          : t('pomodoro.underMinute', { sec: focusedSec })}
      </Text>
      <Btn label={t(isPaused ? 'pomodoro.pausedReturn' : 'pomodoro.continueFocus')} onPress={onContinue} />
      {canEarlyFinish && (
        <Btn variant="ghost" label={t('pomodoro.earlyFinishAndSave', { min: focusedMin })} onPress={onEarlyFinish} />
      )}
      <Btn variant="danger" label={t('pomodoro.abandonNoLog')} onPress={onAbandon} />
    </Dialog>
  );
}
