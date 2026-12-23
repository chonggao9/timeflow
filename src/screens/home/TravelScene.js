import { radius } from '../../theme';
import RouteDrawer from './RouteDrawer';
import { Gradient, Touch } from '../../components/Surface';
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import SegmentModeSheet from '../../components/travel/SegmentModeSheet';
import Timeline from '../../components/Timeline';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { formatTripDuration } from '../../utils/stats';
import { useToast } from '../../components/Feedback';
import { setLastMode } from '../../storage/store';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);


/**
 * @param {Object} props
 * @param {any[]} props.tripGroups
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
 */
export default function TravelScene({
  children,
  tip, guide, routeRow,
  tripGroups,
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
}) {
  const hasActiveTrip = activeTripId !== null;
  const { t, lang } = useI18n();
  const { colors, reduced } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [showModes, setShowModes] = useState(false);
  const { show, node: modeToast } = useToast();
  const selectMode = async (value) => {
    setMode(value);
    setShowModes(false);
    if (guide) return;
    try {
      await setLastMode(value);
    } catch {
      show(t('travel_modeNotSaved'));
    }
  };
  const timeline = (
    <Timeline
      groups={tripGroups}
      onRename={onRenamePoint}
      onShowMap={onShowMap}
      onShowReceipt={onShowReceipt}
      onChangeSegmentMode={onChangeSegmentMode}
      onRenameTrip={onRenameTrip}
      onAddStopBetween={onAddStopBetween}
      onQuickName={onQuickName}
      commonPlaces={commonPlaces}
      activeTripId={activeTripId}
    />
  );
  const checkinInk = success ? colors.onStatus : colors.white;
  const final = guide && guide.nextIndex === guide.stops.length - 1;
  const buttonLabel = guide
    ? t(final ? 'route_finish' : 'route_arrive', { place: guide.stops[guide.nextIndex].label })
    : t(hasActiveTrip ? 'home.btnCheckIn' : 'home.btnStartTrip');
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
            : buttonLabel}
          accessibilityHint={hasActiveTrip && !final ? t('checkin.hint') : undefined}
          accessibilityState={{ disabled: loading || !!success, busy: !!loading }}
          disabled={loading || !!success}
        >
          {!success && <>
            <Gradient stops={colors.gradient} rounded={radius.action} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.buttonShade, borderRadius: radius.action }]} />
          </>}
          {/* 长按充能内衬 */}
          {!success && <Animated.View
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
          />}

          {loading ? (
            <ActivityIndicator size="small" color={checkinInk} />
          ) : success ? (
            <View style={styles.checkinInnerRow}>
              <Ionicons
                name={success === 'ended' ? 'flag' : 'checkmark-circle'}
                size={22}
                color={checkinInk}
              />
              <View style={styles.checkinTextGroup}>
                <Text style={[styles.checkinBtnTitle, { color: checkinInk }]}>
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
                    stroke={colors.white} strokeOpacity={0.25}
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
                  {buttonLabel}
                </Text>
                {!final && <Text style={styles.checkinBtnSub}>
                  {hasActiveTrip ? t('checkin.hint') : t('home.btnPressToStart')}
                </Text>}
              </View>
            </View>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );

  const current = hasActiveTrip ? tripGroups.find(group => group.tripId === activeTripId) : tripGroups[0];
  return (
    <RouteDrawer t={t} trip={current} active={hasActiveTrip} mode={mode} openModes={() => setShowModes(true)}
      onShowMap={onShowMap} onShowReceipt={onShowReceipt} onEndTrip={() => onEndTrip(activeTripId)}
      summary={[travelCount, tripGroups.length, !travelCount ? '—' : travelCount === 1 ? t('review_only') : formatTripDuration(travelDurationSec, lang)]}
      notice={<>{children}{modeToast}</>} actions={actions} tip={<>{tip}{routeRow}</>}>
      {timeline}
      <SegmentModeSheet visible={showModes} title={t('travel_mode')} currentMode={mode}
        onSelectMode={selectMode} onClose={() => setShowModes(false)} />
    </RouteDrawer>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    actionBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    backfillSquareBtn: {
      minWidth: 68, maxWidth: '30%',
      minHeight: 52, paddingVertical: 6, paddingHorizontal: 10,
      borderRadius: radius.action,
      backgroundColor: colors.surfaceSecondary,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    backfillSquareText: {
      textAlign: 'center', fontSize: 12,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    checkinMainBtn: {
      width: '100%',
      minHeight: 52, paddingVertical: 6, paddingHorizontal: 10,
      borderRadius: radius.action,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      ...colors.shadow.primary,
      position: 'relative',
      overflow: 'hidden',
    },
    checkinBtnEnded: {
      backgroundColor: colors.textSecondary,
      shadowColor: colors.textSecondary,
    },
    checkinBtnSuccess: {
      backgroundColor: colors.success,
      shadowColor: colors.success,
    },
    chargeFill: {
      position: 'absolute',
      top: 0,
      left: 0,
      bottom: 0,
      backgroundColor: colors.charge,
      borderRadius: radius.action,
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
      fontSize: 15.5,
      fontWeight: '600',
      color: colors.white,
      letterSpacing: 0.2,
      lineHeight: 20,
    },
    checkinBtnSub: {
      fontSize: 11.5,
      fontWeight: '400',
      color: colors.white,
      lineHeight: 16,
    },
  });
