import { layoutForWidth, typography } from '../../theme';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  AppState,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { Btn, Dialog, Field } from '../Controls';
import { Ionicons } from '@expo/vector-icons';
import { FOCUS_CATEGORIES } from '../../utils/focusCategories';
import { FOCUS_MIN_LIMIT, FOCUS_MAX_LIMIT } from '../../pomodoro/engine';
import { focusEndLabel } from '../../utils/focusRules';
import FocusDial from './FocusDial';
import { Touch } from '../Surface';

const QUICK_MINUTES = [5, 15, 25, 45];
const MORE_MINUTES = [FOCUS_MIN_LIMIT, 10, 20, 30, 60, 90, FOCUS_MAX_LIMIT];

export default function FocusIdleView({
  focused,
  topInset = 0,
  dateLabel,
  themeAction,
  tip,
  colors,
  t,
  durationMin,
  onSelectDuration,
  panGesture,
  todayCount,
  todayDuration,
  category,
  onSelectCategory,
  goalName,
  onChangeGoal,
  recentGoals,
  selectedCategoryMeta,
  onStartFocus,
  ambientPicker,
  onOpenHistory,
}) {
  const { height, width, fontScale = 1 } = useWindowDimensions();
  const layout = layoutForWidth(width);
  const hint = t('pomodoro.customDurHint', { min: FOCUS_MIN_LIMIT, max: FOCUS_MAX_LIMIT });
  const [draftGoal, setDraftGoal] = useState(null);
  const [draftCategory, setDraftCategory] = useState(category);

  // 自定义时长弹窗
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customInput, setCustomInput] = useState(String(durationMin));
  const [customError, setCustomError] = useState('');

  const handleOpenCustom = () => {
    setCustomInput(String(durationMin));
    setCustomError('');
    setShowCustomModal(true);
  };

  const handleConfirmCustom = () => {
    const val = Number(customInput.trim());
    if (!/^\d+$/.test(customInput.trim()) || val < FOCUS_MIN_LIMIT || val > FOCUS_MAX_LIMIT) {
      setCustomError(hint);
      return;
    }
    onSelectDuration(val);
    setShowCustomModal(false);
  };

  const currentGoalTrimmed = (goalName || '').trim();

  function renderPreset(minutes) {
    const selected = durationMin === minutes;
    return (
      <Touch key={minutes} accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={minutes + ' ' + t('common.minutes')}
        style={[styles.presetChip, { width: width < 360 || fontScale > 1.15 ? '46%' : '30%', flexGrow: 0 },
          { backgroundColor: selected ? colors.primary : colors.surfaceSecondary }]}
        onPress={() => { onSelectDuration(minutes); setShowCustomModal(false); }}>
        <Text style={[styles.presetText, { color: selected ? colors.onPrimary : colors.textPrimary }]}>{minutes}</Text>
      </Touch>
    );
  }

  const goalFields = (
    <>
      {/* 目标输入框 */}
      <View
        style={[
          styles.goalInputWrap,
          {
            backgroundColor: colors.surfaceSecondary,
            borderColor: colors.hairline,
          },
        ]}
      >
        <Ionicons
          name="bookmark-outline"
          size={15}
          color={colors.textSecondary}
          style={{ marginRight: 8 }}
        />
        <TextInput
          style={[styles.goalInput, { color: colors.textPrimary }]}
          accessibilityLabel={t('pomodoro.notePlaceholder')}
          value={draftGoal ?? ''}
          onChangeText={setDraftGoal}
          placeholder={t('pomodoro.notePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          maxLength={40}
          returnKeyType="done"
        />
        {!!draftGoal && (
          <Touch accessibilityRole="button" accessibilityLabel={t('pomodoro_clearGoal')}
            onPress={() => setDraftGoal('')} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
          </Touch>
        )}
      </View>

      {/* 最近任务 Chip */}
      {recentGoals && recentGoals.length > 0 && (
        <View style={[styles.recentWrap, { borderTopColor: colors.divider }]}>
          <Text style={[styles.recentLabel, { color: colors.textSecondary }]}>
            {t('pomodoro.recentGoals')}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {recentGoals.map((rg, idx) => (
              <Touch
                key={`recent-goal-${idx}`}
                style={[
                  styles.recentChip,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.hairline,
                  },
                ]}
                accessibilityRole="button"
                onPress={() => setDraftGoal(rg)}
                activeOpacity={0.7}
              >
                <Text
                  style={[styles.recentChipText, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {rg}
                </Text>
              </Touch>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );
  const customDialog = (
    <Dialog sheet visible={showCustomModal} onClose={() => setShowCustomModal(false)}>
      <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
        {t('pomodoro.customDuration')}
      </Text>
      <Text style={[styles.modalHint, { color: colors.textSecondary }]}>
        {hint}
      </Text>

      <View style={styles.presets}>{MORE_MINUTES.map(renderPreset)}</View>
      <Field label={t('pomodoro.customDuration') + ' · ' + t('common.minutes')}
        value={customInput}
        onChangeText={(val) => {
          setCustomInput(val);
          setCustomError('');
        }}
        keyboardType="number-pad"
        maxLength={3}
        autoFocus
      />

      {customError ? (
        <Text accessibilityLiveRegion="polite" style={[styles.modalErrorText, { color: colors.err }]}>{customError}</Text>
      ) : null}

      <View style={styles.modalBtnRow}>
        <Btn variant="ghost" label={t('common.cancel')} onPress={() => setShowCustomModal(false)} />
        <Btn label={t('common.confirm')} onPress={handleConfirmCustom} />
      </View>
    </Dialog>
  );

  const edit = () => {
    setDraftGoal(goalName);
    setDraftCategory(category);
  };
  const close = () => setDraftGoal(null);
  const apply = () => {
    onChangeGoal(draftGoal);
    if (draftCategory !== category) onSelectCategory(draftCategory);
    close();
  };
  const [, setClock] = useState(0);
  useEffect(() => {
    if (!focused) return;
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      const now = Date.now();
      setClock(now);
      timer = setTimeout(refresh, 60000 - now % 60000);
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      else clearTimeout(timer);
    });
    refresh();
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [focused]);
  const now = Date.now();
  const goal = currentGoalTrimmed || t('pomodoro.foldGoalSummaryEmpty');
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: 540, alignSelf: 'center' }}>
      <View style={{
        paddingTop: topInset ? topInset + 10 : 8,
        paddingBottom: 4,
        paddingHorizontal: layout.inset + 2,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}>
        <Touch style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          accessibilityRole="button" onPress={onOpenHistory}>
          <View style={{ flex: 1, gap: 3 }}>
            {!!dateLabel && (
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '500', letterSpacing: 0.2 }}>
                {dateLabel}
              </Text>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 7, height: 7, borderRadius: 99, backgroundColor: colors.accent }} />
              <Text style={{ flex: 1, fontSize: 13.5, color: colors.textPrimary }}>
                {t('focus_today')} <Text style={{ fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{todayDuration}</Text>
                <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>{' · ' + t('insights.rangeTotalPomodoros', { n: todayCount })}</Text>
              </Text>
            </View>
          </View>
          <Text style={{ maxWidth: '35%', color: colors.primaryStrong, fontSize: 13, fontWeight: '500' }}>{t('insights.history')}</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.primaryStrong} />
        </Touch>
        {themeAction}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'space-between',
          paddingHorizontal: layout.inset + 2,
          paddingTop: 6,
          paddingBottom: 10,
          gap: height < 740 ? 12 : layout.gap + 4,
        }}
      >
        {tip ? <View>{tip}</View> : <View />}
        <GestureDetector gesture={panGesture}>
          <Reanimated.View collapsable={false} style={{ paddingVertical: 6 }}>
            <FocusDial compact={height < 740} color={selectedCategoryMeta.color} label={selectedCategoryMeta.name}
              goal={focusEndLabel(t, now, now + durationMin * 60000)} editHint={t('home.renameFocusTitle')}
              time={String(durationMin).padStart(2, '0') + ':00'} onEdit={edit} />
          </Reanimated.View>
        </GestureDetector>
        <View style={{ gap: layout.gap }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[...QUICK_MINUTES, null].map(min => {
              const selected = min ? min === durationMin : !QUICK_MINUTES.includes(durationMin);
              const custom = !min && selected;
              return (
                <Touch key={min || 'more'} accessibilityRole="button" accessibilityState={{ selected }}
                  accessibilityLabel={min ? undefined : custom
                    ? durationMin + ' ' + t('common.minutes') + ', ' + t('pomodoro.customDuration')
                    : t('focus_more')}
                  onPress={min ? () => onSelectDuration(min) : handleOpenCustom}
                  style={[styles.quickPresetChip, {
                    backgroundColor: selected ? colors.primaryTint : colors.surfaceSecondary,
                    borderColor: selected ? colors.primary : 'transparent',
                  }]}>
                  <Text style={{ fontSize: 16, fontWeight: selected ? '600' : '500', color: selected ? colors.primaryStrong : colors.textSecondary, fontVariant: ['tabular-nums'] }}>{min || (custom ? durationMin : '•••')}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ flexShrink: 1, textAlign: 'center', fontSize: 11, color: selected ? colors.primaryStrong : colors.textSecondary }}>
                      {t(min || custom ? 'common.minutes' : 'focus_more')}
                    </Text>
                    {custom && <Ionicons name="chevron-down" size={11} color={colors.primaryStrong} />}
                  </View>
                </Touch>
              );
            })}
          </View>
          <View style={[colors.panel, {
            minHeight: 52,
            borderRadius: 16,
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: 14,
            paddingRight: 8,
            paddingVertical: 6,
            gap: 10,
          }]}>
            <Touch accessibilityRole="button" onPress={edit} hitSlop={{ top: 6, bottom: 6 }}
              style={{ flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 9, height: 9, borderRadius: 99, backgroundColor: selectedCategoryMeta.color }} />
              <Text numberOfLines={2} style={{ flex: 1, color: currentGoalTrimmed ? colors.textPrimary : colors.textSecondary, ...typography.row }}>
                {goal}
              </Text>
              <Ionicons name="chevron-forward" size={15} color={colors.textSecondary} />
            </Touch>
            <View style={{ width: 1, height: 20, backgroundColor: colors.divider }} />
            {ambientPicker}
          </View>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: layout.inset + 2, paddingTop: 2, paddingBottom: 14 }}>
        <Btn label={t('pomodoro.startFocus')} onPress={onStartFocus} />
      </View>
      <Dialog sheet visible={draftGoal !== null} onClose={close}>
        <Text accessibilityRole="header" style={{ color: colors.textPrimary, ...typography.heading }}>{t('home.renameFocusTitle')}</Text>
        {goalFields}
        <View style={[styles.presets, { marginVertical: 8 }]}>
          {FOCUS_CATEGORIES.map(item => {
            const checked = draftCategory === item.key;
            return (
              <Touch key={item.key} accessibilityRole="radio" accessibilityState={{ checked }}
                style={[styles.presetChip, {
                  width: '30%',
                  flexDirection: 'row',
                  gap: 6,
                  borderWidth: 1,
                  borderColor: checked ? item.color : 'transparent',
                  backgroundColor: checked ? colors.primaryTint : colors.surfaceSecondary,
                }]}
                onPress={() => setDraftCategory(item.key)}>
                {checked
                  ? <Ionicons name="checkmark" size={15} color={colors.primaryStrong} />
                  : <View style={{ width: 7, height: 7, borderRadius: 99, backgroundColor: item.color }} />}
                <Text style={{ flexShrink: 1, color: colors.textPrimary, fontWeight: checked ? '600' : '500', fontSize: 13 }}>{t(item.i18nKey)}</Text>
              </Touch>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={close} />
          <Btn label={t('common.done')} onPress={apply} />
        </View>
      </Dialog>
      {customDialog}
    </View>
  );
}

const styles = StyleSheet.create({
  goalInputWrap: {
    minHeight: 48, minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
  },
  goalInput: {
    flex: 1,
    fontSize: 13,
    padding: 0,
  },
  recentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 0.5,
  },
  recentLabel: {
    fontSize: 13,
    marginRight: 6,
  },
  recentChip: {
    minHeight: 48, minWidth: 48,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 6,
    maxWidth: 100,
  },
  recentChipText: {
    fontSize: 13,
  },
  presets: {
    width: '100%', maxWidth: 390, flexDirection: 'row', flexWrap: 'wrap',
    justifyContent: 'center', gap: 6, marginVertical: 5,
  },
  presetChip: {
    minWidth: 48, minHeight: 44, paddingHorizontal: 5, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', flexGrow: 1,
  },
  quickPresetChip: {
    flex: 1, minHeight: 48, paddingVertical: 4, paddingHorizontal: 2, borderWidth: 1.5, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', gap: 1.5,
  },
  presetText: { ...typography.row },
  modalTitle: {
    ...typography.heading,
    marginBottom: 4,
  },
  modalHint: {
    fontSize: 13,
    marginBottom: 16,
  },
  modalErrorText: {
    fontSize: 13,
    marginBottom: 8,
  },
  modalBtnRow: {
    gap: 10,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
  },
});
