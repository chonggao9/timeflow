import { UndoNotice } from '../Feedback';
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Pressable,
  Animated,
  Linking,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Btn } from '../Controls';
import FocusDial from './FocusDial';
import TomatoVisual from './TomatoVisual';

export default function FocusRunningView({
  isDark,
  colors,
  t,
  insets,
  isPaused,
  remainingRatio,
  timeLeftSec,
  formatTime,
  stageHintText,
  tomatoFillColor,
  animatedTomatoStyle,
  animatedPageBg,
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
  // P2-1 沉浸模式：运行 5 秒后次要元素淡出
  const [isImmersive, setIsImmersive] = useState(false);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const hideTimerRef = useRef(null);

  // 临近结束 60 秒呼吸脉冲
  const isNearEnd = timeLeftSec <= 60 && timeLeftSec > 0 && !isPaused;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isNearEnd && !reduceMotion && !colors.apple) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.05,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1.0,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [isNearEnd, reduceMotion, pulseAnim, colors.apple]);

  // 重置沉浸淡出倒计时
  const scheduleImmersiveHide = () => {
    if (isPaused) {
      // 暂停时不淡出
      setIsImmersive(false);
      fadeAnim.setValue(1);
      return;
    }
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (reduceMotion) {
        setIsImmersive(true);
        fadeAnim.setValue(0);
      } else {
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 400,
          useNativeDriver: true,
        }).start(() => setIsImmersive(true));
      }
    }, 5000);
  };

  useEffect(() => {
    if (colors.apple) return;
    if (isPaused) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setIsImmersive(false);
      fadeAnim.setValue(1);
    } else {
      scheduleImmersiveHide();
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isPaused, colors.apple, reduceMotion]);

  const handleScreenTouch = () => {
    if (isImmersive || fadeAnim._value < 1) {
      setIsImmersive(false);
      if (reduceMotion) {
        fadeAnim.setValue(1);
      } else {
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }).start();
      }
      scheduleImmersiveHide();
    }
  };

  if (colors.apple) {
    return (
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: insets.top + 20, gap: 20, maxWidth: 540, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[colors.panel, { flex: 1, padding: 12 }]}>
            <Text style={{ color: colors.ink, fontWeight: '700' }}>{isPaused ? stageHintText : t('tab_focus')}</Text>
            <Text style={{ color: colors.ink2, fontSize: 13 }}>{t('pomodoro.todayNth', { n: todayCountOrdinal })}</Text>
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
        {permDeniedBanner && <Btn variant="ghost" label={t('pomodoro.permBannerDenied') + ' · ' + t('pomodoro.permGoSetting')} onPress={() => Linking.openSettings()} />}
      </ScrollView>
    );
  }

  return (
    <Animated.View
      style={[
        styles.runningContainer,
        {
          backgroundColor: animatedPageBg,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 20,
        },
      ]}
    >
      <Pressable style={{ flex: 1, alignSelf: 'stretch' }} onPress={handleScreenTouch}>
        <ScrollView
          style={{ flex: 1, alignSelf: 'stretch' }}
          contentContainerStyle={styles.runningScrollContent}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!isImmersive}
        >
          {/* 5 秒可撤销开始条 */}
          {undoCountdown > 0 && (
            <View style={styles.undoBarWrap}>
              <UndoNotice countdown message={t('pomodoro.undoStart', { n: undoCountdown })} onUndo={onUndoStart} />
            </View>
          )}

          {/* 权限被拒轻提示条 */}
          {permDeniedBanner && (
            <TouchableOpacity
              style={[
                styles.permBanner,
                {
                  backgroundColor: isDark ? 'rgba(217, 58, 43, 0.15)' : '#FDECEB',
                  borderColor: isDark ? '#8A2A20' : '#F5C6CB',
                },
              ]}
              onPress={() => Linking.openSettings()}
              activeOpacity={0.7}
              accessibilityRole="link"
            >
              <Ionicons name="notifications-off-outline" size={15} color="#D93A2B" style={{ marginRight: 6 }} />
              <Text style={[styles.permBannerText, { color: isDark ? '#FF8A80' : '#D93A2B' }]}>
                {t('pomodoro.permBannerDenied', '提醒已关闭，时间到了不会响')}
              </Text>
              <Text style={[styles.permBannerBtn, { color: isDark ? '#FF8A80' : '#D93A2B' }]}>
                {` [${t('pomodoro.permGoSetting', '去开启')}]`}
              </Text>
            </TouchableOpacity>
          )}

          {/* 顶部第 N 次与分类胶囊（带沉浸淡出 + 白噪音小按钮） */}
          <Animated.View
            style={[
              styles.runTopWrap,
              { opacity: fadeAnim },
            ]}
            pointerEvents={isImmersive ? 'none' : 'auto'}
          >
            <Text style={[styles.runCountText, { color: isDark ? '#A6988D' : '#6B5B4F' }]}>
              {t('pomodoro.todayNth', { n: todayCountOrdinal })}
            </Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%' }}>
              <TouchableOpacity
                style={[
                  styles.runCatCapsule,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF',
                    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#EFE5D8',
                  },
                ]}
                activeOpacity={0.7}
                onPress={onEditGoal}
              >
                <View
                  style={[
                    styles.catChipDot,
                    { backgroundColor: selectedCategoryMeta?.color || colors.primary },
                  ]}
                />
                <Text style={[styles.runCatName, { color: isDark ? '#F5EDE4' : '#2B211C' }]}>
                  {selectedCategoryMeta?.name}
                </Text>
                {(() => {
                  const currentGoal = (goalName || '').trim();
                  const isUnnamed =
                    !currentGoal ||
                    currentGoal === t('home.unnamedFocus', '未命名专注') ||
                    currentGoal === '未命名专注' ||
                    currentGoal === 'Unnamed focus';
                  if (!isUnnamed) {
                    return (
                      <Text
                        style={[styles.runGoalText, { color: isDark ? '#D5C7BA' : '#5E4F44' }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {' · ' + currentGoal}
                      </Text>
                    );
                  }
                  return null;
                })()}
                <Ionicons
                  name="pencil-outline"
                  size={11}
                  color={isDark ? 'rgba(255,255,255,0.4)' : '#A6988D'}
                  style={{ marginLeft: 2 }}
                />
              </TouchableOpacity>

              {ambientPicker}
            </View>
          </Animated.View>

          {/* 中部成熟番茄（主角保持常驻） */}
          <View style={styles.runTomatoWrap}>
            <Reanimated.View style={[styles.tomatoBox, animatedTomatoStyle]}>
              <TomatoVisual fillColor={tomatoFillColor} showCheckmark={false} />
            </Reanimated.View>
          </View>

          {/* 倒计时与阶段文案（主角保持常驻，最后 60 秒微呼吸） */}
          <View style={styles.runTimerWrap}>
            <Animated.Text adjustsFontSizeToFit numberOfLines={1}
              style={[
                styles.runClockText,
                {
                  color: isNearEnd ? colors.accent : isDark ? '#F5EDE4' : '#2B211C',
                  transform: [{ scale: pulseAnim }],
                },
              ]}
            >
              {formatTime(timeLeftSec)}
            </Animated.Text>
            <Text style={[styles.runStageText, { color: isDark ? '#A6988D' : '#6B5B4F' }]}>
              {stageHintText}
            </Text>
          </View>

          {/* P2-2: +5 分钟轻量小胶囊（带沉浸淡出） */}
          <Animated.View
            style={[
              styles.add5MinWrap,
              { opacity: fadeAnim },
            ]}
            pointerEvents={isImmersive ? 'none' : 'auto'}
          >
            <TouchableOpacity
              style={[
                styles.add5MinBtn,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#FAF6F0',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#E8DDD0',
                },
              ]}
              onPress={onAdd5Min}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('pomodoro.add5Min', '+5 分钟')}
            >
              <Text style={[styles.add5MinText, { color: isDark ? '#D5C7BA' : '#5E4F44' }]}>
                {t('pomodoro.add5Min', '+5 分钟')}
              </Text>
            </TouchableOpacity>
          </Animated.View>

          {/* 底部按钮控制区：暂停主控 + 放弃次级链接 */}
          <View style={styles.runControlRow}>
            {/* P2-2 放弃降级为次要文字链接（带沉浸淡出） */}
            <Animated.View
              style={[styles.abandonWrap, { opacity: fadeAnim }]}
              pointerEvents={isImmersive ? 'none' : 'auto'}
            >
              <TouchableOpacity
                style={styles.abandonLinkBtn}
                onPress={onAbandon}
                activeOpacity={0.7}
              >
                <Text style={[styles.abandonLinkText, { color: isDark ? '#A6988D' : '#8A7B70' }]}>
                  {t('pomodoro.abandon', '放弃')}
                </Text>
              </TouchableOpacity>
            </Animated.View>

            {/* 暂停/继续按钮（核心主操作，常驻） */}
            <TouchableOpacity
              style={[
                styles.runPauseBtn,
                {
                  backgroundColor: isPaused
                    ? colors.primary
                    : isDark
                    ? '#2D221C'
                    : '#2B211C',
                },
              ]}
              accessibilityRole="button" onPress={onTogglePause}
              activeOpacity={0.8}
            >
              <Ionicons
                name={isPaused ? 'play' : 'pause'}
                size={20}
                color="#FFFFFF"
              />
              <Text style={styles.runPauseBtnText}>
                {isPaused ? t('pomodoro.resume', '继续') : t('pomodoro.pause', '暂停')}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  runningContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  runningScrollContent: {
    alignItems: 'center',
    paddingBottom: 24,
  },
  undoBarWrap: {
    width: '100%',
    maxWidth: 360,
    marginBottom: 10,
    alignItems: 'center',
  },
  permBanner: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  permBannerText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  permBannerBtn: {
    fontSize: 12,
    fontWeight: '700',
  },
  runTopWrap: {
    flexWrap: 'wrap', gap: 8,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  runCountText: {
    fontSize: 13,
    fontWeight: '600',
  },
  runCatCapsule: {
    flexShrink: 1, minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    maxWidth: 220,
  },
  catChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  runCatName: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  runGoalText: {
    fontSize: 12,
    maxWidth: 120,
  },
  runTomatoWrap: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  tomatoBox: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  runTimerWrap: {
    alignItems: 'center',
    marginBottom: 12,
  },
  runClockText: {
    fontSize: 54,
    fontWeight: '800',
    letterSpacing: -1.5,
  },
  runStageText: {
    fontSize: 13,
    marginTop: 4,
    fontWeight: '500',
  },
  add5MinWrap: {
    alignItems: 'center',
    marginBottom: 20,
  },
  add5MinBtn: {
    minHeight: 48, justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  add5MinText: {
    fontSize: 12,
    fontWeight: '600',
  },
  runControlRow: {
    flexWrap: 'wrap', gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 320,
    marginTop: 8,
  },
  abandonWrap: {
    maxWidth: '100%',
  },
  abandonLinkBtn: {
    minWidth: 48, minHeight: 48, justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  abandonLinkText: {
    fontSize: 14,
    fontWeight: '500',
  },
  runPauseBtn: {
    minHeight: 56, maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  runPauseBtnText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 6,
  },
});
