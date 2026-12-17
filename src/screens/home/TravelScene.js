import { radius } from '../../theme';
import RouteDrawer from './RouteDrawer';
import { Gradient, Touch } from '../../components/Surface';
import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import SegmentModeSheet from '../../components/travel/SegmentModeSheet';
import Timeline from '../../components/Timeline';
import ModeIcon from '../../components/ModeIcon';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { formatDuration } from '../../utils/stats';
import { TRANSPORT_MODES } from '../../utils/travelRules';
import { setLastMode } from '../../storage/store';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const MODE_STRIP_PADDING = 16;
const MODE_GAP = 8;

/**
 * @param {Object} props
 * @param {any[]} props.tripGroups
 * @param {any} props.estimate
 * @param {number} props.travelCount
 * @param {number} props.travelDurationSec
 * @param {string} props.mode
 * @param {(m: string) => void} props.setMode
 * @param {string | null} props.activeTripId
 * @param {string[]} props.commonPlaces
 * @param {React.ReactNode} props.tip
 * @param {React.ReactNode} props.children
 * @param {boolean} props.loading
 * @param {boolean | 'ended'} props.success
 * @param {Animated.Value} props.checkinScale
 * @param {Animated.Value} props.chargeProgress
 * @param {() => void} props.onCheckinPressIn
 * @param {() => void} props.onCheckinPressOut
 * @param {() => void} props.onCheckinPress
 * @param {() => void} props.onCheckinLongPress
 * @param {() => void} props.onOpenBackfill
 * @param {(record: any) => void} props.onRenamePoint
 * @param {(trip: any) => void} props.onShowMap
 * @param {(trip: any) => void} props.onShowReceipt
 * @param {(record: any) => void} props.onChangeSegmentMode
 * @param {(tripId: string) => void} props.onEndTrip
 * @param {(trip: any) => void} props.onRenameTrip
 * @param {(info: { mode: string, timestamp: number, tripId: string }) => void} props.onAddStopBetween
 * @param {(recordId: string, placeName: string) => void} props.onQuickName
 * @param {(id: string) => void} props.onDeleteRecord
 */
export default function TravelScene({
  children,
  tip,
  tripGroups,
  estimate,
  travelCount,
  travelDurationSec,
  mode,
  setMode,
  activeTripId,
  commonPlaces,
  loading,
  success,
  checkinScale,
  chargeProgress,
  onCheckinPressIn,
  onCheckinPressOut,
  onCheckinPress,
  onCheckinLongPress,
  onOpenBackfill,
  onRenamePoint,
  onShowMap,
  onShowReceipt,
  onChangeSegmentMode,
  onEndTrip,
  onRenameTrip,
  onAddStopBetween,
  onQuickName,
  onDeleteRecord,
}) {
  const hasActiveTrip = activeTripId !== null;
  const { t, lang } = useI18n();
  const { colors, isDark, reduced } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [showModes, setShowModes] = useState(false);
  const selectMode = (value) => {
    setMode(value);
    setShowModes(false);
    setLastMode(value).catch(() => {});
  };
  const { width, fontScale } = useWindowDimensions();
  const [modeStripW, setModeStripW] = useState(0);
  const available = modeStripW || width - MODE_STRIP_PADDING * 2;
  const columns = Math.max(1, Math.min(4, Math.floor((available + MODE_GAP) / (64 * fontScale + MODE_GAP))));
  const slot = (available + MODE_GAP) / columns;
  const itemWidth = slot - MODE_GAP;

  /** @type {React.MutableRefObject<any>} */
  const modeStripRef = useRef(null);
  const modeStripXRef = useRef(0);

  useEffect(() => {
    const idx = TRANSPORT_MODES.indexOf(mode);
    if (idx < 0 || !modeStripW) return;
    const left = idx * slot;
    const right = left + itemWidth;
    const x = modeStripXRef.current;
    if (left >= x - 1 && right <= x + modeStripW + 1) return;
    const timer = setTimeout(() => {
      modeStripRef.current?.scrollTo({ x: Math.max(0, idx * slot), animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [mode, slot, itemWidth, modeStripW]);

  const timeline = (
    <Timeline
      groups={tripGroups}
      estimate={estimate}
      onRename={onRenamePoint}
      onShowMap={onShowMap}
      onShowReceipt={onShowReceipt}
      onChangeSegmentMode={onChangeSegmentMode}
      onEndTrip={colors.apple ? undefined : onEndTrip}
      onRenameTrip={onRenameTrip}
      onAddStopBetween={onAddStopBetween}
      onQuickName={onQuickName}
      onDeleteRecord={onDeleteRecord}
      commonPlaces={commonPlaces}
      activeTripId={activeTripId}
    />
  );
  const checkinInk = colors.apple && !success ? colors.white : colors.onPrimary;
  const actions = (
    <View style={styles.actionBtnRow}>
      {/* 独立补记按钮 */}
      <Touch
        accessibilityRole="button" accessibilityLabel={t('home.backfill')}
        style={styles.backfillSquareBtn}
        onPress={onOpenBackfill}
        activeOpacity={0.7}
      >
        <Ionicons name="add" size={22} color={colors.primaryStrong} />
        <Text style={styles.backfillSquareText}>{t('home.backfill')}</Text>
      </Touch>

      {/* 核心打卡主按钮 */}
      <Animated.View style={[{ flex: 1 }, !reduced && { transform: [{ scale: checkinScale }] }]}>
        <Pressable
          style={[
            styles.checkinMainBtn,
            success === 'ended' && styles.checkinBtnEnded,
            success === true && styles.checkinBtnSuccess,
          ]}
          onPressIn={onCheckinPressIn}
          onPressOut={onCheckinPressOut}
          onPress={onCheckinPress}
          onLongPress={onCheckinLongPress}
          delayLongPress={650}
          accessibilityRole="button"
          accessibilityLabel={success ? t(success === 'ended' ? 'checkin.ended' : 'checkin.done')
            : t(hasActiveTrip ? 'home.btnCheckIn' : 'home.btnStartTrip')}
          accessibilityHint={hasActiveTrip ? t('checkin.hint') : undefined}
          accessibilityState={{ disabled: loading || !!success, busy: !!loading }}
          disabled={loading || !!success}
        >
          {colors.apple && !success && <>
            <Gradient stops={colors.gradient} rounded={radius.action} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.buttonShade, borderRadius: radius.action }]} />
          </>}
          {/* 长按充能内衬 */}
          <Animated.View
            style={[
              styles.chargeFill,
              {
                width: chargeProgress.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
                opacity: chargeProgress.interpolate({
                  inputRange: [0, 0.2, 1],
                  outputRange: [0, 0.15, 0.35],
                }),
              },
            ]}
          />

          {loading ? (
            <ActivityIndicator size="small" color={checkinInk} />
          ) : success ? (
            <View style={styles.checkinInnerRow}>
              <Text style={{ fontSize: 22, color: colors.apple ? colors.surface : colors.onPrimary }}>
                {success === 'ended' ? '🏁' : '✓'}
              </Text>
              <View style={styles.checkinTextGroup}>
                <Text style={[styles.checkinBtnTitle, { color: colors.apple ? colors.surface : colors.onPrimary }]}>
                  {success === 'ended' ? t('checkin.ended') : t('checkin.done')}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.checkinInnerRow}>
              {/* 指纹图标与环形充能圈 */}
              <View style={styles.fingerRingWrap}>
                <Svg width={40} height={40}>
                  <Circle
                    cx={20}
                    cy={20}
                    r={17}
                    stroke="rgba(255,255,255,0.25)"
                    strokeWidth={3}
                    fill="none"
                  />
                  <AnimatedCircle
                    cx={20}
                    cy={20}
                    r={17}
                    stroke={checkinInk}
                    strokeWidth={3}
                    strokeDasharray={106.8}
                    strokeDashoffset={chargeProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [106.8, 0],
                    })}
                    strokeLinecap="round"
                    fill="none"
                    transform="rotate(-90 20 20)"
                  />
                </Svg>
                <View style={styles.fingerIconCenter}>
                  <Ionicons name="finger-print-outline" size={24} color={checkinInk} />
                </View>
              </View>

              <View style={styles.checkinTextGroup}>
                <Text style={styles.checkinBtnTitle}>
                  {hasActiveTrip ? t('home.btnCheckIn', '到达打卡') : t('home.btnStartTrip', '开始行程')}
                </Text>
                <Text style={styles.checkinBtnSub}>
                  {hasActiveTrip ? t('checkin.hint') : t('home.btnPressToStart', '点击开始行程')}
                </Text>
              </View>
            </View>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );

  if (colors.apple) {
    const current = hasActiveTrip ? tripGroups.find(group => group.tripId === activeTripId) : tripGroups[0];
    return (
      <RouteDrawer t={t} trip={current} active={hasActiveTrip} mode={mode} openModes={() => setShowModes(true)}
        onShowMap={onShowMap} onShowReceipt={onShowReceipt} onEndTrip={() => onEndTrip(activeTripId)}
        summary={[travelCount, tripGroups.length, formatDuration(travelDurationSec, lang)]}
        notice={children} actions={actions} tip={tip}>
        {timeline}
        <SegmentModeSheet visible={showModes} title={t('travel_mode')} currentMode={mode}
          onSelectMode={selectMode} onClose={() => setShowModes(false)} />
      </RouteDrawer>
    );
  }

  return (
    <>
      {/* 时间轴滚动区 */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {tip}
        {/* 行程统计 3 列卡片 */}
        <View style={styles.statsCard}>
          <View style={styles.statsCol}>
            <Text style={styles.statsValue}>{travelCount}</Text>
            <Text style={styles.statsLabel}>{t('home.statCheckins')}</Text>
          </View>
          <View style={[styles.statsCol, styles.statsColBorder]}>
            <Text style={styles.statsValue}>{tripGroups.length}</Text>
            <Text style={styles.statsLabel}>{t('home.statTrips')}</Text>
          </View>
          <View style={styles.statsCol}>
            <Text style={styles.statsValue}>
              {travelCount > 1 ? formatDuration(travelDurationSec, lang) : '--'}
            </Text>
            <Text style={styles.statsLabel}>{t('home.statElapsed')}</Text>
          </View>
        </View>

        <Text accessibilityRole="header" style={styles.timelineTitle}>{t('timeline.title')}</Text>
        {timeline}
      </ScrollView>

      {/* 底部操作区：出行方式 + 补记 + 打卡 */}
      {children}
      <View style={styles.bottomComposer}>
        <Touch style={styles.nextModeRow} onPress={() => setShowModes(true)}
          accessibilityRole="button" accessibilityLabel={t('travel_moreModes')}>
          <Text style={styles.nextModeTitle}>{t(hasActiveTrip ? 'home.nextModeLabel' : 'travel_mode')}</Text>
          <Text style={styles.allModes}>{t('travel_moreModes')} ›</Text>
        </Touch>
        <SegmentModeSheet visible={showModes} title={t('travel_mode')} currentMode={mode}
          onSelectMode={selectMode} onClose={() => setShowModes(false)} />

        {/* 出行方式横滑条：9 种方式一行排开 */}
        <ScrollView
          ref={modeStripRef}
          snapToInterval={slot}
          decelerationRate="fast"
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.modesStrip}
          contentContainerStyle={styles.modesStripContent}
          scrollEventThrottle={16}
          onScroll={(e) => {
            modeStripXRef.current = e.nativeEvent.contentOffset.x;
          }}
          onLayout={(e) => setModeStripW(e.nativeEvent.layout.width)}
        >
          {TRANSPORT_MODES.map((m) => {
            const isSelected = mode === m;
            return (
              <Touch
                key={'mode-btn-' + m}
                style={[
                  styles.modeBtn,
                  { width: itemWidth },
                  isSelected && styles.modeBtnActive,
                ]}
                accessibilityRole="button" accessibilityState={{ selected: isSelected }}
                accessibilityLabel={t('mode.' + m)}
                onPress={() => selectMode(m)}
                activeOpacity={0.7}
              >
                <ModeIcon mode={m} size={20} color={isSelected ? colors.primaryStrong : colors.ink2} />
                <Text style={[styles.modeBtnText, isSelected && styles.modeBtnTextActive]}>
                  {t('mode.' + m)}
                </Text>
              </Touch>
            );
          })}
        </ScrollView>

        {/* 核心操作行：[+ 补记] 与 [打卡] */}
        {actions}
      </View>
    </>
  );
}

const makeStyles = (colors, isDark) =>
  StyleSheet.create({
    statsCard: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      marginHorizontal: 16,
      marginBottom: 10,
      borderRadius: 14,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.line,
      shadowColor: colors.ink,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      elevation: 1,
    },
    statsCol: {
      flex: 1,
      alignItems: 'center',
    },
    statsColBorder: {
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: colors.line2,
    },
    statsValue: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.ink,
      fontVariant: ['tabular-nums'],
    },
    statsLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink3,
      marginTop: 2,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingBottom: 20,
    },
    bottomComposer: {
      backgroundColor: colors.surface,
      paddingHorizontal: MODE_STRIP_PADDING,
      paddingTop: 0,
      paddingBottom: 10,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      shadowColor: colors.ink,
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.04,
      shadowRadius: 6,
      elevation: 6,
    },
    timelineTitle: {
      marginHorizontal: 16, marginTop: 10, marginBottom: 12,
      fontSize: 17, fontWeight: '700', color: colors.ink,
    },
    nextModeRow: {
      minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      gap: 8, paddingHorizontal: 4,
    },
    nextModeTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
    allModes: { maxWidth: '46%', fontSize: 14, fontWeight: '600', color: colors.primaryStrong },
    modesStrip: {
      flexGrow: 0,
      marginBottom: 12,
    },
    modesStripContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: MODE_GAP,
    },
    modeBtn: {
      minHeight: 48,
      paddingVertical: 5,
      paddingHorizontal: 2,
      borderRadius: 10,
      backgroundColor: colors.chip,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    modeBtnActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    modeBtnText: {
      textAlign: 'center',
      fontSize: 12,
      fontWeight: '600',
      color: colors.ink2,
    },
    modeBtnTextActive: {
      color: colors.primaryStrong,
      fontWeight: '800',
    },
    actionBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    backfillSquareBtn: {
      minWidth: 72, maxWidth: '30%', paddingHorizontal: 6,
      minHeight: 60, paddingVertical: 8, paddingHorizontal: 10,
      borderRadius: 18,
      backgroundColor: colors.primarySoft,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 1,
    },
    backfillSquareText: {
      textAlign: 'center', fontSize: 13,
      fontWeight: '800',
      color: colors.primaryStrong,
    },
    checkinMainBtn: {
      width: '100%',
      minHeight: 60, paddingVertical: 8, paddingHorizontal: 10,
      borderRadius: 18,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.32,
      shadowRadius: 14,
      elevation: 6,
      position: 'relative',
      overflow: 'hidden',
    },
    checkinBtnEnded: {
      backgroundColor: colors.ink2,
      shadowColor: colors.ink2,
    },
    checkinBtnSuccess: {
      backgroundColor: colors.ok,
      shadowColor: colors.success,
    },
    chargeFill: {
      position: 'absolute',
      top: 0,
      left: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderRadius: 18,
      zIndex: 1,
    },
    checkinInnerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      zIndex: 2,
    },
    fingerRingWrap: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fingerIconCenter: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkinTextGroup: {
      flexShrink: 1,
      justifyContent: 'center',
    },
    checkinBtnTitle: {
      fontSize: colors.apple ? 18 : 20,
      fontWeight: '800',
      color: colors.apple ? colors.white : colors.onPrimary,
      letterSpacing: 0.5,
      lineHeight: 24,
    },
    checkinBtnSub: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.apple ? colors.white : colors.onPrimary,
      lineHeight: 18,
    },
  });
