import { layoutForWidth, typography } from '../../theme';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { Btn, Dialog, Field } from '../Controls';
import { Ionicons } from '@expo/vector-icons';
import { FOCUS_CATEGORIES } from '../../utils/focusCategories';
import { FOCUS_MIN_LIMIT, FOCUS_MAX_LIMIT } from '../../pomodoro/engine';
import FocusDial from './FocusDial';
import { Touch } from '../Surface';

const QUICK_MINUTES = [5, 15, 25, 45];
const MORE_MINUTES = [FOCUS_MIN_LIMIT, 10, 20, 30, 60, 90, FOCUS_MAX_LIMIT];

export default function FocusIdleView({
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
  // P1-1 折叠「这次做什么」，默认折叠
  const { height, width, fontScale = 1 } = useWindowDimensions();
  const layout = layoutForWidth(width);
  const hint = t('pomodoro.customDurHint', { min: FOCUS_MIN_LIMIT, max: FOCUS_MAX_LIMIT });
  const [isTaskExpanded, setIsTaskExpanded] = useState(false);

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
        style={[styles.presetChip, { width: '30%', flexGrow: 0 },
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
            backgroundColor: colors.background,
            borderColor: colors.textSecondary,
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
          value={goalName}
          onChangeText={onChangeGoal}
          placeholder={t('pomodoro.notePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          maxLength={40}
          returnKeyType="done"
        />
        {goalName.length > 0 && (
          <Touch accessibilityRole="button" accessibilityLabel={t('pomodoro_clearGoal')}
            onPress={() => onChangeGoal('')} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
          </Touch>
        )}
      </View>

      {/* 最近任务 Chip */}
      {recentGoals && recentGoals.length > 0 && (
        <View style={styles.recentWrap}>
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
                onPress={() => onChangeGoal(rg)}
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

  const edit = () => setIsTaskExpanded(true);
  const close = () => setIsTaskExpanded(false);
  const pill = [colors.panel, { borderRadius: 99, paddingHorizontal: 14, paddingVertical: 6, justifyContent: 'center', minHeight: 38, flexShrink: 1 }];
  const pillHitSlop = { top: 6, bottom: 6, left: 4, right: 4 };
  const goal = currentGoalTrimmed || t('pomodoro.foldGoalSummaryEmpty');
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: 540, alignSelf: 'center' }}>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'space-between',
          paddingHorizontal: layout.inset,
          paddingTop: 6,
          paddingBottom: 8,
          gap: height < 740 ? 10 : layout.gap + 2,
        }}
      >
        <View style={{ gap: 8 }}>
          {tip}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <Touch style={pill} hitSlop={pillHitSlop} accessibilityRole="button" onPress={onOpenHistory}>
              <Text numberOfLines={2} style={{ fontSize: 13, color: colors.textPrimary }}>
                {t('focus_today')} <Text style={{ color: colors.primary, fontWeight: '600' }}>{todayDuration}</Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary }}>{' · ' + t('insights.rangeTotalPomodoros', { n: todayCount })}</Text>
              </Text>
            </Touch>
            <Touch style={pill} hitSlop={pillHitSlop} accessibilityRole="button" onPress={onOpenHistory}>
              <Text style={{ fontSize: 13, color: colors.textPrimary, fontWeight: '600' }}><Ionicons name="time-outline" size={14} /> {t('pomodoro.historyTitle')}</Text>
            </Touch>
          </View>
        </View>
        <GestureDetector gesture={panGesture}>
          <Reanimated.View collapsable={false} style={{ paddingVertical: 4 }}>
            <FocusDial compact={height < 740} ratio={durationMin / 60} color={selectedCategoryMeta.color} label={selectedCategoryMeta.name}
              goal={goal} time={String(durationMin).padStart(2, '0') + ':00'} onEdit={edit} />
          </Reanimated.View>
        </GestureDetector>
        <View style={{ gap: layout.gap }}>
          <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceSecondary, padding: 4, gap: 4, borderRadius: 16 }}>
            {[...QUICK_MINUTES, null].map(min => {
              const selected = min ? min === durationMin : !QUICK_MINUTES.includes(durationMin);
              return (
                <Touch key={min || 'more'} accessibilityRole="button" accessibilityState={{ selected }}
                  hitSlop={{ top: 4, bottom: 4 }}
                  onPress={min ? () => onSelectDuration(min) : handleOpenCustom}
                  style={[styles.quickPresetChip, selected && colors.panel]}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: selected ? colors.primaryStrong : colors.textPrimary }}>{min || (selected ? durationMin : '•••')}</Text>
                  <Text style={{ textAlign: 'center', fontSize: 11, color: colors.textSecondary }}>{t(min ? 'common.minutes' : 'focus_more')}</Text>
                </Touch>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: layout.gap }}>
            <Touch accessibilityRole="button" onPress={edit} style={[colors.panel, { flex: 1.2, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 }]}>
              <Ionicons name="bookmark-outline" size={20} color={selectedCategoryMeta.color} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>{t('csv_goal')} · {selectedCategoryMeta.name}</Text>
                <Text numberOfLines={fontScale > 1.15 ? 2 : 1} style={{ color: colors.textPrimary, ...typography.row }}>{goal}</Text>
              </View>
            </Touch>
            {ambientPicker}
          </View>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: layout.inset, paddingTop: 4, paddingBottom: 10 }}>
        <Btn label={t('pomodoro.startFocus')} onPress={onStartFocus} />
      </View>
      <Dialog sheet visible={isTaskExpanded} onClose={close}>
        <Text accessibilityRole="header" style={{ color: colors.textPrimary, ...typography.heading }}>{t('home.renameFocusTitle')}</Text>
        {goalFields}
        <View style={[styles.presets, { marginVertical: 8 }]}>
          {FOCUS_CATEGORIES.map(item => (
            <Touch key={item.key} accessibilityRole="radio" accessibilityState={{ checked: category === item.key }}
              style={[styles.presetChip, { width: '30%', backgroundColor: category === item.key ? colors.primaryTint : colors.surfaceSecondary }]}
              onPress={() => onSelectCategory(item.key)}>
              <Text style={{ color: colors.textPrimary }}>{category === item.key && '✓ '}{t(item.i18nKey)}</Text>
            </Touch>
          ))}
        </View>
        <Btn label={t('common.done')} onPress={close} />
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
    borderTopColor: 'rgba(150,150,150,0.15)',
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
    flex: 1, minHeight: 44, paddingVertical: 5, paddingHorizontal: 0, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', gap: 1,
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
