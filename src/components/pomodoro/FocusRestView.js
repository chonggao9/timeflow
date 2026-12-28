import FocusDial from './FocusDial';
import { Btn } from '../Controls';
import React from 'react';
import { Text, ScrollView, View } from 'react-native';

export default function FocusRestView({
  colors,
  t,
  insets,
  totalSec,
  restTimeLeftSec,
  formatTime,
  isLongRest,
  tipIndex,
  reduceMotion,
  reminderNotice,
  onSkipRest,
}) {
  // 每次休息只显示一句，倒计时期间保持不变。
  const tips = [
    t('pomodoro.restTipWater'),
    t('pomodoro.restTipLookFar'),
    t('pomodoro.restTipStretch'),
  ];
  return (
    <ScrollView contentContainerStyle={{
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingTop: insets.top + 20,
      paddingBottom: 28,
      gap: 22,
      alignSelf: 'center',
      width: '100%',
      maxWidth: 540,
    }}>
      <FocusDial ratio={restTimeLeftSec / totalSec} time={formatTime(restTimeLeftSec)} color={colors.accent}
        label={t(isLongRest ? 'pomodoro.longRestTitle' : 'pomodoro.shortRestTitle')}
        goal={t('pomodoro.restTitle')} reduceMotion={reduceMotion} breathe={!reduceMotion} />
      {reminderNotice || <Text style={{ color: colors.textSecondary, textAlign: 'center', fontSize: 14, lineHeight: 20 }}>{tips[tipIndex]}</Text>}
      <View style={{ flexDirection: 'row' }}>
        <Btn label={t('pomodoro.skipRest')} onPress={onSkipRest} />
      </View>
    </ScrollView>
  );
}
