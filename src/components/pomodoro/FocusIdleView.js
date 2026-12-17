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
import TomatoVisual from './TomatoVisual';

const QUICK_MINUTES = [5, 15, 25, 45];
const MORE_MINUTES = [FOCUS_MIN_LIMIT, 10, 20, 30, 60, 90, FOCUS_MAX_LIMIT];

export default function FocusIdleView({
  tip,
  colors,
  t,
  durationMin,
  onSelectDuration,
  panGesture,
  animatedTomatoStyle,
  stageHintText,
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
  const { height, width } = useWindowDimensions();
  const tomatoSize = Math.min(324, width - 48, Math.max(146, height * 0.36 - 62));
  const [more, setMore] = useState(false);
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
        style={[styles.presetChip, colors.apple && { width: '30%', flexGrow: 0 },
          { backgroundColor: selected ? colors.primary : colors.apple ? colors.chip : colors.surface }]}
        onPress={() => { onSelectDuration(minutes); setShowCustomModal(false); }}>
        <Text style={[styles.presetText, { color: selected ? colors.onPrimary : colors.ink }]}>{minutes}</Text>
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
            backgroundColor: colors.bg,
            borderColor: colors.ink2,
          },
        ]}
      >
        <Ionicons
          name="bookmark-outline"
          size={15}
          color={colors.ink3}
          style={{ marginRight: 8 }}
        />
        <TextInput
          style={[styles.goalInput, { color: colors.ink }]}
          accessibilityLabel={t('pomodoro.notePlaceholder')}
          value={goalName}
          onChangeText={onChangeGoal}
          placeholder={t('pomodoro.notePlaceholder', '具体做什么？（选填）')}
          placeholderTextColor={colors.ink2}
          maxLength={40}
          returnKeyType="done"
        />
        {goalName.length > 0 && (
          <Touch accessibilityRole="button" accessibilityLabel={t('pomodoro_clearGoal')}
            onPress={() => onChangeGoal('')} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={16} color={colors.ink3} />
          </Touch>
        )}
      </View>

      {/* 最近任务 Chip */}
      {recentGoals && recentGoals.length > 0 && (
        <View style={styles.recentWrap}>
          <Text style={[styles.recentLabel, { color: colors.ink3 }]}>
            {t('pomodoro.recentGoals', '最近：')}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {recentGoals.map((rg, idx) => (
              <Touch
                key={`recent-goal-${idx}`}
                style={[
                  styles.recentChip,
                  {
                    backgroundColor: colors.chip,
                    borderColor: colors.line,
                  },
                ]}
                accessibilityRole="button"
                onPress={() => onChangeGoal(rg)}
                activeOpacity={0.7}
              >
                <Text
                  style={[styles.recentChipText, { color: colors.ink2 }]}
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
    <Dialog sheet={colors.apple} visible={showCustomModal} onClose={() => setShowCustomModal(false)}>
      <Text style={[styles.modalTitle, { color: colors.ink }]}>
        {t('pomodoro.customDuration', '自定义专注时长')}
      </Text>
      <Text style={[styles.modalHint, { color: colors.ink2 }]}>
        {hint}
      </Text>

      {colors.apple && <View style={styles.presets}>{MORE_MINUTES.map(renderPreset)}</View>}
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

  if (colors.apple) {
    const edit = () => setIsTaskExpanded(true);
    const close = () => setIsTaskExpanded(false);
    const pill = [colors.panel, { borderRadius: 99, paddingHorizontal: 12, justifyContent: 'center', minHeight: 48, flexShrink: 1 }];
    const goal = currentGoalTrimmed || t('pomodoro.foldGoalSummaryEmpty');
    return (
      <View style={{ flex: 1, width: '100%', maxWidth: 540, alignSelf: 'center' }}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 8, gap: height < 740 ? 8 : 14 }}>
          {tip}
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>
            <Touch style={pill} accessibilityRole="button" onPress={onOpenHistory}>
              <Text style={{ fontSize: 13, color: colors.ink }}>{t('focus_today')} <Text style={{ color: colors.primary, fontWeight: '700' }}>{todayDuration}</Text></Text>
              <Text style={{ fontSize: 12, color: colors.ink2 }}>{t('insights.rangeTotalPomodoros', { n: todayCount })}</Text>
            </Touch>
            <Touch style={pill} accessibilityRole="button" onPress={onOpenHistory}>
              <Text style={{ color: colors.ink, fontWeight: '600' }}><Ionicons name="time-outline" size={15} /> {t('pomodoro.historyTitle')}</Text>
            </Touch>
          </View>
          <GestureDetector gesture={panGesture}>
            <Reanimated.View collapsable={false}>
              <FocusDial compact={height < 740} ratio={durationMin / 60} color={selectedCategoryMeta.color} label={selectedCategoryMeta.name}
                goal={goal} time={String(durationMin).padStart(2, '0') + ':00'} onEdit={edit} />
            </Reanimated.View>
          </GestureDetector>
          <View style={{ flexDirection: 'row', backgroundColor: colors.chip, padding: 4, gap: 4, borderRadius: 16 }}>
            {[...QUICK_MINUTES, null].map(min => {
              const selected = min ? min === durationMin : !QUICK_MINUTES.includes(durationMin);
              return (
                <Touch key={min || 'more'} accessibilityRole="button" accessibilityState={{ selected }}
                  onPress={min ? () => onSelectDuration(min) : handleOpenCustom}
                  style={[styles.presetChip, { flex: 1, paddingHorizontal: 0, borderRadius: 12 }, selected && colors.panel]}>
                  <Text style={{ fontWeight: '700', color: colors.ink }}>{min || (selected ? durationMin : '•••')}</Text>
                  <Text style={{ textAlign: 'center', fontSize: 12, color: colors.ink2 }}>{t(min ? 'common.minutes' : 'focus_more')}</Text>
                </Touch>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Touch accessibilityRole="button" onPress={edit} style={[colors.panel, { flex: 1.25, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 }]}>
              <Ionicons name="bookmark-outline" size={22} color={selectedCategoryMeta.color} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.ink2, fontSize: 12 }}>{t('csv_goal')} · {selectedCategoryMeta.name}</Text>
                <Text numberOfLines={2} style={{ color: colors.ink, fontSize: 14, fontWeight: '700' }}>{goal}</Text>
              </View>
            </Touch>
            {ambientPicker}
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 18, paddingVertical: 8 }}>
          <Btn label={t('pomodoro.startFocus')} onPress={onStartFocus} />
        </View>
        <Dialog sheet visible={isTaskExpanded} onClose={close}>
          <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 17, fontWeight: '700' }}>{t('home.renameFocusTitle')}</Text>
          {goalFields}
          <View style={[styles.presets, { marginVertical: 16 }]}>
            {FOCUS_CATEGORIES.map(item => (
              <Touch key={item.key} accessibilityRole="radio" accessibilityState={{ checked: category === item.key }}
                style={[styles.presetChip, { width: '30%', backgroundColor: category === item.key ? colors.primaryTint : colors.chip }]}
                onPress={() => onSelectCategory(item.key)}>
                <Text style={{ color: colors.ink }}>{category === item.key && '✓ '}{t(item.i18nKey)}</Text>
              </Touch>
            ))}
          </View>
          <Btn label={t('common.done')} onPress={close} />
        </Dialog>
        {customDialog}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.idleContainer}>
        {tip}
        <View style={styles.topSummaryRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.ink2, fontSize: 14 }}>{t('focus_today')}</Text>
            <Text style={[styles.todaySummaryText, { color: colors.ink }]}>{todayDuration}</Text>
            <Text style={{ color: colors.ink2, fontSize: 13 }}>
              {t('insights.rangeTotalPomodoros', { n: todayCount })}
            </Text>
          </View>
          {ambientPicker}
          <Touch
            style={styles.historyBtn}
            accessibilityRole="button"
            accessibilityLabel={t('pomodoro.historyTitle')}
            onPress={onOpenHistory}
            activeOpacity={0.7}
          >
            <Ionicons name="time-outline" size={15} color={colors.ink2} />
            <Text style={[styles.historyBtnText, { color: colors.ink2 }]}>
              {t('pomodoro.historyTitle', '记录')}
            </Text>
          </Touch>
        </View>

        {/* P1-1: 折叠式「这次做什么」摘要胶囊 */}
        <View style={styles.taskSectionWrap}>
          <Touch
            style={[
              styles.foldedCapsule,
              {
                backgroundColor: colors.surface,
                borderColor: colors.line,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ expanded: isTaskExpanded }}
            accessibilityLabel={[selectedCategoryMeta?.name, currentGoalTrimmed || t('pomodoro.foldGoalSummaryEmpty')].join(', ')}
            onPress={() => setIsTaskExpanded((prev) => !prev)}
            activeOpacity={0.7}
          >
            <View style={[styles.catChipDot, { backgroundColor: selectedCategoryMeta?.color || colors.primary }]} />
            <Text style={[styles.foldedCatName, { color: colors.ink }]}>
              {selectedCategoryMeta?.name}
            </Text>
            <Text style={{ color: colors.ink2, marginHorizontal: 6 }}>·</Text>
            <Text
              style={[
                styles.foldedGoalText,
                {
                  color: currentGoalTrimmed
                    ? colors.ink2
                    : colors.ink3,
                },
              ]}
              numberOfLines={1}
            >
              {currentGoalTrimmed || t('pomodoro.foldGoalSummaryEmpty', '点击设定专注目标')}
            </Text>
            <Ionicons
              name={isTaskExpanded ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={colors.ink2}
              style={{ marginLeft: 6 }}
            />
          </Touch>

          {/* 展开的分类、历史任务与输入框卡片 */}
          {isTaskExpanded && (
            <View
              style={[
                styles.expandedCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.line,
                },
              ]}
            >
              {/* 分类横滑 */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 4, paddingVertical: 4 }}
              >
                {FOCUS_CATEGORIES.map((item) => {
                  const isSelected = category === item.key;
                  return (
                    <Touch
                      key={`idle-cat-${item.key}`}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: isSelected ? colors.primaryTint : colors.bg,
                          borderColor: isSelected ? colors.primary : colors.line,
                        },
                      ]}
                      accessibilityRole="button" accessibilityState={{ selected: isSelected }}
                      onPress={() => onSelectCategory(item.key)}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.catChipDot, { backgroundColor: item.color }]} />
                      <Text
                        style={[
                          styles.catChipText,
                          {
                            color: isSelected
                              ? colors.primaryStrong
                              : colors.ink2,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {t(item.i18nKey).replace(/^[^\w一-龥]+\s*/, '')}
                      </Text>
                    </Touch>
                  );
                })}
              </ScrollView>

              {goalFields}
            </View>
          )}
        </View>

        {/* 中部核心主角：大番茄 + 上下滑动调节手势 */}
        <View style={styles.tomatoCenterWrap}>
          <GestureDetector gesture={panGesture}>
            <Reanimated.View style={[{ width: tomatoSize, height: tomatoSize }, animatedTomatoStyle]}>
              <TomatoVisual fillColor="#8DB255" showCheckmark={false} />
            </Reanimated.View>
          </GestureDetector>
          <Text style={[styles.time, { color: colors.ink }]} accessibilityLabel={durationMin + ' ' + t('common.minutes')}>
            {String(durationMin).padStart(2, '0') + ':00'}
          </Text>
          <View style={styles.slideHintRow}>
            <Ionicons name="swap-vertical-outline" size={14} color={colors.ink3} />
            <Text style={[styles.slideHintText, { color: colors.ink3 }]}>{stageHintText}</Text>
          </View>
        </View>

        <View style={styles.presets}>
          {QUICK_MINUTES.map(renderPreset)}
          <Touch accessibilityRole="button" accessibilityState={{ expanded: more }}
            style={[styles.presetChip, { backgroundColor: colors.chip }]} onPress={() => setMore(!more)}>
            <Text style={[styles.presetText, { color: colors.primaryStrong }]}>{t(more ? 'focus_less' : 'focus_more')}</Text>
          </Touch>
        </View>
        {more && (
          <View style={styles.presets}>
            {MORE_MINUTES.map(renderPreset)}
            <Touch accessibilityRole="button" onPress={handleOpenCustom}
              style={[styles.presetChip, { backgroundColor: colors.chip }]}>
              <Text style={[styles.presetText, { color: colors.primaryStrong }]}>{t('pomodoro.custom')}</Text>
            </Touch>
          </View>
        )}
      </ScrollView>

      <View style={styles.startBtnWrap}>
        <Btn label={t('pomodoro.startFocus') + ' · ' + durationMin + ' ' + t('common.minutes')} onPress={onStartFocus} />
      </View>

      {/* 自定义时长弹窗 */}
      {customDialog}
    </View>
  );
}

const styles = StyleSheet.create({
  idleContainer: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  topSummaryRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  time: { fontSize: 52, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center' },
  todaySummaryText: {
    fontWeight: '800',
    fontSize: 28,
  },
  historyBtn: {
    maxWidth: '45%',
    minHeight: 48, minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  historyBtnText: {
    flexShrink: 1,
    fontSize: 13,
    marginLeft: 4,
    fontWeight: '500',
  },
  taskSectionWrap: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  foldedCapsule: {
    minHeight: 48, minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 320,
  },
  catChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  foldedCatName: {
    fontSize: 13,
    fontWeight: '700',
  },
  foldedGoalText: {
    fontSize: 13,
    maxWidth: 160,
  },
  expandedCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  catChip: {
    minHeight: 48, minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 6,
  },
  catChipText: {
    fontSize: 13,
  },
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
  tomatoCenterWrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  slideHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  slideHintText: {
    fontSize: 13,
    marginLeft: 4,
    fontWeight: '500',
  },
  presets: {
    width: '100%', maxWidth: 390, flexDirection: 'row', flexWrap: 'wrap',
    justifyContent: 'center', gap: 6, marginVertical: 5,
  },
  presetChip: {
    minWidth: 48, minHeight: 48, paddingHorizontal: 5, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', flexGrow: 1,
  },
  presetText: { fontSize: 15, fontWeight: '600' },
  startBtnWrap: {
    alignSelf: 'center',
    width: '90%',
    maxWidth: 320,
    marginTop: 8,
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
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
