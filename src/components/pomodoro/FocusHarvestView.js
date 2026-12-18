import { Touch } from '../Surface';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Btn } from '../Controls';
import { FOCUS_CATEGORIES } from '../../utils/focusCategories';
import FocusDial from './FocusDial';

export default function FocusHarvestView({
  colors,
  t,
  isPartialHarvest,
  durationMin,
  category,
  onChangeCategory,
  goalName,
  todayCount,
  harvestDurationSec,
  isLongRest,
  longRestMin,
  shortRestMin,
  selectedCategoryMeta,
  isSavingRecord,
  onSaveAndRest,
  onSaveAndAnother,
  onSaveAndAnother5Min,
  onSaveOnly,
}) {

  const displayMin = harvestDurationSec
    ? Math.max(1, Math.floor(harvestDurationSec / 60))
    : durationMin;

  const restMin = isLongRest ? longRestMin : shortRestMin;

  return (
    <View
      style={[
        styles.doneContainer,
        {
          backgroundColor: colors.background,
          paddingTop: 8,
          paddingBottom: 0,
        },
      ]}
    >
      <ScrollView
        style={{ flex: 1, alignSelf: 'stretch' }}
        contentContainerStyle={styles.doneScroll}
        showsVerticalScrollIndicator={false}
      >
        <FocusDial compact ratio={1} color={colors.accent} label={t('pomodoro.postTitle')}
          time={'+' + displayMin} goal={t('common.minutes')} />

        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.harvestTitle, { color: colors.textPrimary }]}>
          {isPartialHarvest
            ? t('pomodoro.partialHarvestTitle')
            : t('pomodoro.harvestTitle')}
        </Text>

        <Text style={[styles.harvestSub, { color: colors.textSecondary }]}>
          {isPartialHarvest
            ? t('pomodoro.partialHarvestSub', { min: displayMin })
            : isLongRest
            ? t('pomodoro.harvestSubLong', { n: todayCount + 1, min: longRestMin })
            : t('pomodoro.harvestSub', {
                n: todayCount + 1,
                cat: selectedCategoryMeta?.name || '',
                min: displayMin,
              })}
        </Text>

        {goalName ? (
          <Text style={[styles.harvestTaskText, { color: colors.textSecondary }]}>
            {goalName}
          </Text>
        ) : null}

        {/* 分类快捷微调 */}
        <Text style={[styles.postCatHint, { color: colors.textSecondary }]}>
          {t('pomodoro.changeCatHint')}
        </Text>
        <View style={styles.catGridDone}>
          {FOCUS_CATEGORIES.map((item) => {
            const isSelected = category === item.key;
            return (
              <Touch
                key={`done-cat-${item.key}`}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                style={[
                  styles.catBtnDone,
                  {
                    backgroundColor: (isSelected ? colors.primaryTint : colors.surfaceSecondary),
                    borderColor: (isSelected ? colors.primary : 'transparent'),
                  },
                ]}
                disabled={isSavingRecord}
                onPress={() => onChangeCategory(item.key)}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
              >
                <View style={[styles.catChipDot, { backgroundColor: item.color }]} />
                <Text
                  style={[
                    styles.catBtnDoneText,
                    {
                      color: colors.textPrimary,
                      fontWeight: isSelected ? '600' : '400',
                    },
                  ]}
                >
                  {t(item.i18nKey).replace(/^[^\w一-龥]+\s*/, '')}
                </Text>
              </Touch>
            );
          })}
        </View>

        {/* P3-1 按钮区域：单主按钮 + 次按钮 + 更多操作 */}
        <View style={styles.doneBtnGroup}>
          <Btn label={t('pomodoro.saveAndRestBtn', { min: restMin })}
            onPress={onSaveAndRest} loading={isSavingRecord} />
          <Btn variant="ghost" label={t('pomodoro.saveAndAnotherBtn', { min: durationMin })}
            onPress={onSaveAndAnother} disabled={isSavingRecord} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn variant="ghost" label={t('pomodoro.saveOnlyLink')}
              onPress={onSaveOnly} disabled={isSavingRecord} />
            <Btn variant="ghost" label={t('pomodoro.saveAnother5MinLink')}
              onPress={onSaveAndAnother5Min} disabled={isSavingRecord} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  doneContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  doneScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
    paddingBottom: 36,
  },
  harvestTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginTop: 6,
    letterSpacing: -0.3,
  },
  harvestSub: {
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
  },
  harvestTaskText: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  postCatHint: {
    fontSize: 12,
    marginTop: 14,
    marginBottom: 6,
    textAlign: 'center',
  },
  catGridDone: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 4,
    marginBottom: 14,
  },
  catBtnDone: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  catChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  catBtnDoneText: {
    fontSize: 13,
  },
  doneBtnGroup: {
    width: '100%',
    maxWidth: 380,
    marginTop: 10,
    gap: 10,
  },
});
