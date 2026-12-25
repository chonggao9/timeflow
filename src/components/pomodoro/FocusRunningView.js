import { FeedbackMotion, UndoTrack } from '../FeedbackMotion';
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
  endLabel,
  remainingRatio,
  timeLeftSec,
  formatTime,
  undoCountdown,
  undoExpiresAt,
  onUndoStart,
  onUndoLayout,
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
  const [noticeHeight, setNoticeHeight] = React.useState(48);
  const content = (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{
      flexGrow: 1,
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: insets.top + 10,
      paddingBottom: 8,
      gap: 10,
      maxWidth: 540,
      width: '100%',
      alignSelf: 'center',
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, gap: 3, minHeight: 74, justifyContent: 'center' }}>
          <Text style={{ color: colors.textPrimary, fontSize: 23, fontWeight: '700' }}>{isPaused ? t('pomodoro.pausedLabel') : t('tab_focus')}</Text>
          {permDeniedBanner ? (
            <Touch accessibilityRole="button"
              onPress={() => Linking.openSettings()}
              style={{ alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'left' }}>
                {t('pomodoro.permBannerDenied')} · <Text style={{ color: colors.primaryStrong, fontWeight: '600' }}>{t('pomodoro.permGoSetting')}</Text>
              </Text>
            </Touch>
          ) : (
            <Text style={{ color: colors.textSecondary, fontSize: 12.5, minHeight: 48, textAlignVertical: 'center' }}>
              {t('pomodoro.todayNth', { n: todayCountOrdinal })}
            </Text>
          )}
        </View>
        {ambientPicker}
      </View>
      <FocusDial ratio={remainingRatio} color={selectedCategoryMeta.color} time={formatTime(timeLeftSec)}
        label={selectedCategoryMeta.name} goal={goalName || t('home.renameFocusTitle')}
        editHint={t('home.renameFocusTitle')} paused={isPaused} reduceMotion={reduceMotion} onEdit={onEditGoal} breathe={!isPaused && !reduceMotion} />
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Btn label={t(isPaused ? 'pomodoro.resume' : 'pomodoro.pause')} onPress={onTogglePause} /></View>
          <View style={{ flex: 1 }}><Btn variant="ghost" label={t('pomodoro.abandon')} onPress={onAbandon} /></View>
        </View>
        <Btn variant="ghost" label={t('pomodoro.add5Min')} onPress={onAdd5Min} />
      </View>
    </ScrollView>
  );
  return (
    <>
      {content}
      <View style={{ width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 20,
        paddingVertical: 8, minHeight: noticeHeight + 16, justifyContent: 'center' }}>
        {undoCountdown > 0 ? (
          <FeedbackMotion onLayout={e => {
            setNoticeHeight(e.nativeEvent.layout.height);
            onUndoLayout();
          }}>
            <UndoNotice countdown message={t('pomodoro.undoStart', { n: undoCountdown })} onUndo={onUndoStart} />
            <UndoTrack expiresAt={undoExpiresAt} />
          </FeedbackMotion>
        ) : (
          <FeedbackMotion stationary key="end">
            <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
              {isPaused ? t('pomodoro.pausedLabel') : endLabel}
            </Text>
          </FeedbackMotion>
        )}
      </View>
    </>
  );
}
