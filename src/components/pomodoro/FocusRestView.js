import FocusDial from './FocusDial';
import { Btn } from '../Controls';
import React, { useState, useEffect } from 'react';
import { Text, ScrollView, View } from 'react-native';

export default function FocusRestView({
  colors,
  t,
  insets,
  totalSec,
  restTimeLeftSec,
  formatTime,
  isLongRest,
  reduceMotion,
  onSkipRest,
}) {
  // 健康小贴士轮播
  const tips = [
    t('pomodoro.restTipWater'),
    t('pomodoro.restTipLookFar'),
    t('pomodoro.restTipStretch'),
  ];
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % tips.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [tips.length]);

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
        goal={t('pomodoro.restTitle')} breathe={!reduceMotion} />
      <Text style={{ color: colors.textSecondary, textAlign: 'center', fontSize: 14, lineHeight: 20 }}>{tips[tipIndex]}</Text>
      <View style={{ flexDirection: 'row' }}>
        <Btn label={t('pomodoro.skipRest')} onPress={onSkipRest} />
      </View>
    </ScrollView>
  );
}
