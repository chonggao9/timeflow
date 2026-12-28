import { Touch } from '../Surface';
import React, { useState } from 'react';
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
  countUp, taskId, complete, onComplete, nextName, budget, used,
  colors,
  t,
  isPartialHarvest,
  reduceMotion,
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
  savingAction,
  saveFailed,
  plannedSec,
  onSaveAndRest,
  onSaveAndAnother,
  onSaveAndAnother5Min,
  onSaveOnly,
}) {

  const [editingCategory, setEditingCategory] = useState(false);
  const displayMin = harvestDurationSec
    ? Math.max(1, Math.floor(harvestDurationSec / 60))
    : durationMin;

  const restMin = isLongRest ? longRestMin : shortRestMin;

  const saveButton = (action, label, onPress, primary = false) => (
    <Btn label={label} variant={primary ? 'primary' : 'ghost'} onPress={onPress}
      disabled={isSavingRecord} loading={savingAction === action} />
  );
  const saveOnly = saveButton('only', nextName ? t('common.save')+' → '+nextName : t(isPartialHarvest ? 'pomodoro.saveAndEnd' : 'pomodoro.saveOnlyLink'),
    onSaveOnly, isPartialHarvest);
  const rest = saveButton('rest', t('pomodoro.saveAndRestBtn', { min: restMin }), onSaveAndRest, !isPartialHarvest);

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
        {countUp ? <FocusDial compact reduceMotion ratio={1} color={colors.accent} label={t('today_up')}
          time={String(displayMin)} goal={t('common.minutes')} /> : isPartialHarvest ? (
          plannedSec > 0 && (
            <FocusDial compact reduceMotion={reduceMotion} ratio={harvestDurationSec / plannedSec} color={selectedCategoryMeta.color}
              label={t('insights_partial')} time={String(displayMin)}
              goal={t('pomodoro.planned', { min: plannedSec / 60 })} />
          )
        ) : (
          <FocusDial compact completed reduceMotion={reduceMotion} ratio={1} color={colors.accent} label={t('pomodoro.postTitle')}
            time={String(displayMin)} goal={t('common.minutes')} />
        )}

        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.harvestTitle, { color: colors.textPrimary }]}>
          {countUp ? t('today_up') : isPartialHarvest
            ? t('pomodoro.partialHarvestTitle', { min: displayMin })
            : t('pomodoro.harvestTitle')}
        </Text>

        <Text style={[styles.harvestSub, { color: colors.textSecondary }]}>
          {countUp ? goalName : isPartialHarvest
            ? t('pomodoro.partialHarvestSub')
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

        <Touch accessibilityRole="button" accessibilityState={{ expanded: editingCategory, disabled: isSavingRecord }}
          disabled={isSavingRecord} onPress={() => setEditingCategory(!editingCategory)}
          style={styles.categoryToggle}>
          <View style={[styles.catChipDot, { backgroundColor: selectedCategoryMeta?.color }]} />
          <Text style={{ color: colors.primaryStrong, fontSize: 14, flexShrink: 1 }}>
            {selectedCategoryMeta?.name} · {t('pomodoro.changeCatHint')}
          </Text>
        </Touch>
        {editingCategory && (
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
                  onPress={() => { onChangeCategory(item.key); setEditingCategory(false); }}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSelected }}
                >
                  {isSelected ? <Text style={{ color: colors.primaryStrong }}>✓ </Text>
                    : <View style={[styles.catChipDot, { backgroundColor: item.color }]} />}
                  <Text
                    style={[
                      styles.catBtnDoneText,
                      {
                        color: colors.textPrimary,
                        fontWeight: isSelected ? '600' : '400',
                      },
                    ]}
                  >
                    {t(item.i18nKey).replace(item.emoji, '').trim()}
                  </Text>
                </Touch>
              );
            })}
          </View>
        )}

        <View style={styles.doneBtnGroup}>
          {!!budget && <Text style={{color:colors.primaryStrong,textAlign:'center'}}>
            {t('today_spent')} {Math.floor(((used||0)+harvestDurationSec)/60)} / {budget} {t('common.minutes')}
          </Text>}
          {!!taskId && <Touch accessibilityRole="checkbox" accessibilityState={{checked:complete}}
            disabled={isSavingRecord} onPress={onComplete} style={{minHeight:48, justifyContent:'center'}}>
            <Text style={{color:colors.primaryStrong}}>{complete ? '☑ ' : '☐ '}{t('today_complete')}</Text>
          </Touch>}
          {saveFailed && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive"
              style={{ color: colors.err, textAlign: 'center', fontSize: 14 }}>{t('home.failBody')}</Text>
          )}
          {countUp || nextName || isPartialHarvest ? saveOnly : rest}
          {!nextName && !countUp && (isPartialHarvest ? rest : saveOnly)}
          {!nextName && !complete && !countUp && <>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center' }}>
            {t('pomodoro.saveBeforeNext')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {saveButton('again', t('pomodoro.saveAndAnotherBtn', { min: durationMin }), onSaveAndAnother)}
            {saveButton('five', t('pomodoro.saveAnother5MinLink'), onSaveAndAnother5Min)}
          </View></>}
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
  categoryToggle: {
    flexDirection: 'row', alignItems: 'center', minHeight: 48, marginTop: 8, paddingHorizontal: 12,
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
