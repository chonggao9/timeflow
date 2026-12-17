import { Touch } from '../Surface';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { Btn } from '../Controls';
import { FOCUS_CATEGORIES } from '../../utils/focusCategories';
import FocusDial from './FocusDial';
import TomatoVisual from './TomatoVisual';

const BURST_PARTICLES = [
  { dx: -60, dy: -50, color: '#FFD166' },
  { dx: 60, dy: -50, color: '#06D6A0' },
  { dx: -80, dy: 10, color: '#118AB2' },
  { dx: 80, dy: 10, color: '#EF476F' },
  { dx: -45, dy: 60, color: '#F78C6B' },
  { dx: 45, dy: 60, color: '#8338EC' },
  { dx: 0, dy: -80, color: '#FFBE0B' },
  { dx: 0, dy: 80, color: '#3A86FF' },
];

export default function FocusHarvestView({
  isDark,
  colors,
  t,
  reduceMotion,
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
  harvestParticleAnim,
  animatedTomatoStyle,
  animatedPageBg,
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
    <Animated.View
      style={[
        styles.doneContainer,
        {
          backgroundColor: colors.apple ? colors.bg : animatedPageBg,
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
        {/* 番茄收获弹出区与 8 个散开彩点 */}
        {colors.apple ? <FocusDial ratio={1} color={colors.accent} label={t('pomodoro.postTitle')}
          time={'+' + displayMin} goal={t('common.minutes')} /> : <View style={styles.harvestVisualWrap}>
          {!reduceMotion &&
            !isPartialHarvest &&
            BURST_PARTICLES.map((p, idx) => {
              const translateX = harvestParticleAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, p.dx],
              });
              const translateY = harvestParticleAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, p.dy],
              });
              const opacity = harvestParticleAnim.interpolate({
                inputRange: [0, 0.8, 1],
                outputRange: [1, 0.6, 0],
              });
              const scale = harvestParticleAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 0.4],
              });
              return (
                <Animated.View
                  key={`burst-${idx}`}
                  style={[
                    styles.burstDot,
                    {
                      backgroundColor: p.color,
                      transform: [{ translateX }, { translateY }, { scale }],
                      opacity,
                    },
                  ]}
                />
              );
            })}

          <Reanimated.View style={[styles.tomatoBox, animatedTomatoStyle]}>
            <TomatoVisual fillColor="#D93A2B" showCheckmark={true} />
          </Reanimated.View>
        </View>}

        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.harvestTitle, { color: colors.apple ? colors.ink : isDark ? '#F5EDE4' : '#2B211C' }]}>
          {isPartialHarvest
            ? t('pomodoro.partialHarvestTitle', '提前完成专注')
            : t('pomodoro.harvestTitle', '收获一颗番茄')}
        </Text>

        <Text style={[styles.harvestSub, { color: colors.apple ? colors.ink2 : isDark ? '#A6988D' : '#6B5B4F' }]}>
          {isPartialHarvest
            ? t('pomodoro.partialHarvestSub', { min: displayMin }).replace('{min}', String(displayMin))
            : isLongRest
            ? t('pomodoro.harvestSubLong', { n: todayCount + 1, min: longRestMin })
                .replace('{n}', String(todayCount + 1))
                .replace('{min}', String(longRestMin))
            : t('pomodoro.harvestSub', {
                n: todayCount + 1,
                cat: selectedCategoryMeta?.name || '',
                min: displayMin,
              })
                .replace('{n}', String(todayCount + 1))
                .replace('{cat}', selectedCategoryMeta?.name || '')
                .replace('{min}', String(displayMin))}
        </Text>

        {goalName ? (
          <Text style={[styles.harvestTaskText, { color: colors.apple ? colors.ink2 : isDark ? '#D5C7BA' : '#5E4F44' }]}>
            {goalName}
          </Text>
        ) : null}

        {/* 分类快捷微调 */}
        <Text style={[styles.postCatHint, { color: colors.ink2 }]}>
          {t('pomodoro.changeCatHint', '分类不对？现在点一下就能改')}
        </Text>
        <View style={styles.catGridDone}>
          {FOCUS_CATEGORIES.map((item) => {
            const isSelected = category === item.key;
            return (
              <Touch
                key={`done-cat-${item.key}`}
                style={[
                  styles.catBtnDone,
                  {
                    backgroundColor: colors.apple ? (isSelected ? colors.primaryTint : colors.chip) : isDark
                      ? isSelected
                        ? 'rgba(217, 58, 43, 0.22)'
                        : '#231B18'
                      : isSelected
                      ? '#FDECEB'
                      : '#FFFFFF',
                    borderColor: colors.apple ? (isSelected ? colors.primary : colors.line) : isDark
                      ? isSelected
                        ? '#D93A2B'
                        : '#3D312A'
                      : isSelected
                      ? '#D93A2B'
                      : '#EFE8DE',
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
                      color: colors.apple ? colors.ink : isSelected
                        ? isDark
                          ? '#FF7A6E'
                          : '#D93A2B'
                        : isDark
                        ? '#A6988D'
                        : '#6B5B4F',
                      fontWeight: isSelected ? '700' : '400',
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
          <Btn variant="ghost" label={t('pomodoro.saveOnlyLink')}
            onPress={onSaveOnly} disabled={isSavingRecord} />
          <Btn variant="ghost" label={t('pomodoro.saveAnother5MinLink')}
            onPress={onSaveAndAnother5Min} disabled={isSavingRecord} />
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  doneContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  doneScroll: {
    alignItems: 'center',
    paddingBottom: 40,
  },
  harvestVisualWrap: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  burstDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tomatoBox: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  harvestTitle: {
    fontSize: 22,
    fontWeight: '800',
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
    marginTop: 18,
    marginBottom: 8,
    textAlign: 'center',
  },
  catGridDone: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginHorizontal: 4,
    marginBottom: 16,
  },
  catBtnDone: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    marginHorizontal: 4,
    marginVertical: 4,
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
    maxWidth: 320,
    marginTop: 12,
    gap: 10,
  },
});
