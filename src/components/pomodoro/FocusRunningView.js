import { UndoNotice } from '../Feedback';
import React from 'react';
import { View, Text, ScrollView, Linking } from 'react-native';
import { Btn } from '../Controls';
import { Touch } from '../Surface';
import FocusDial from './FocusDial';

export default function FocusRunningView({
  colors,
  t,
  insets,
  isPaused,
  remainingRatio,
  timeLeftSec,
  formatTime,
  undoCountdown,
  onUndoStart,
  permDeniedBanner,
  todayCountOrdinal,
  selectedCategoryMeta,
  goalName,
  onEditGoal,
  onAdd5Min,
  onAbandon,
  onTogglePause,
  ambientPicker,
  reduceMotion,
}) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, gap: 14, maxWidth: 540, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[colors.panel, { flex: 1, padding: 12 }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>{isPaused ? t('pomodoro.pausedLabel') : t('tab_focus')}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{t('pomodoro.todayNth', { n: todayCountOrdinal })}</Text>
        </View>
        {ambientPicker}
      </View>
      <FocusDial ratio={remainingRatio} color={selectedCategoryMeta.color} time={formatTime(timeLeftSec)}
        label={selectedCategoryMeta.name} goal={goalName || t('home.renameFocusTitle')}
        onEdit={onEditGoal} breathe={!isPaused && !reduceMotion} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Btn label={t(isPaused ? 'pomodoro.resume' : 'pomodoro.pause')} onPress={onTogglePause} /></View>
        <View style={{ flex: 1 }}><Btn variant="ghost" label={t('pomodoro.abandon')} onPress={onAbandon} /></View>
      </View>
      <Btn variant="ghost" label={t('pomodoro.add5Min')} onPress={onAdd5Min} />
      {undoCountdown > 0 && <UndoNotice countdown message={t('pomodoro.undoStart', { n: undoCountdown })} onUndo={onUndoStart} />}
      {permDeniedBanner && (
        <Touch accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => Linking.openSettings()}
          style={{ alignSelf: 'center', backgroundColor: colors.surfaceSecondary, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 6 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center' }}>
            {t('pomodoro.permBannerDenied')} · <Text style={{ color: colors.primary, fontWeight: '600' }}>{t('pomodoro.permGoSetting')}</Text>
          </Text>
        </Touch>
      )}
    </ScrollView>
  );
}
