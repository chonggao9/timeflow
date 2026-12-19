// @ts-check
import React, { useState } from 'react';
import { PanResponder, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { motion, radius } from '../../theme';
import { Touch } from '../../components/Surface';
import ModeIcon from '../../components/ModeIcon';

function RouteBackdrop({ records, colors }) {
  const points = records.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const lat = points.map(p => p.lat);
  const lng = points.map(p => p.lng);
  const midX = (Math.min(...lng) + Math.max(...lng)) / 2;
  const midY = (Math.min(...lat) + Math.max(...lat)) / 2;
  const scale = Math.min(270 / (Math.max(...lng) - Math.min(...lng)), 110 / (Math.max(...lat) - Math.min(...lat)), 1e6);
  const route = points.map(p => [200 + (p.lng - midX) * scale, 88 + (midY - p.lat) * scale]);
  const path = route.map(p => p.join(',')).join(' ');
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.land }]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 400 520" preserveAspectRatio="none">
        <Path d="M-20 150 C90 120 160 190 280 130 S390 70 430 95 L430 0 L-20 0 Z" fill={colors.water} />
        <Ellipse cx={95} cy={206} rx={68} ry={42} fill={colors.park} />
        <Path d="M-10 290 L410 210 M60 -10 L155 520 M275 -10 L215 520 M-10 110 L410 185" stroke={colors.road} strokeWidth={11} />
        <Path d="M-10 75 L410 355 M180 -10 L330 520" stroke={colors.road} strokeWidth={5} />
      </Svg>
      <View style={{ position: 'absolute', top: '12%', width: '100%', height: '24%' }}>
        <Svg width="100%" height="100%" viewBox="0 0 400 176">
          {route.length > 1 && <>
            <Polyline points={path} stroke={colors.blue} strokeWidth={6} fill="none" />
            <Polyline points={path} stroke={colors.white} strokeDasharray="3 7" strokeWidth={2} fill="none" />
          </>}
          {route.map(([x, y], i) => (
            <Circle key={i} cx={x} cy={y} r={7} fill={i === route.length - 1 ? colors.accent : colors.white}
              stroke={colors.blue} strokeWidth={3} />
          ))}
        </Svg>
      </View>
    </View>
  );
}

export default function RouteDrawer({ t, trip, active, mode, openModes, onShowMap, onShowReceipt, onEndTrip, summary, notice, actions, tip, children }) {
  const { colors, layout } = useTheme();
  const { top } = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const [header, setHeader] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const fraction = useSharedValue(motion.drawerRest);
  const canMap = trip?.records.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)).length >= 2;
  const available = Math.max(0, height - header);
  const drawer = useAnimatedStyle(() => ({ height: Math.min(available, height * fraction.value) }));
  const snap = (open, velocity = 0) => {
    setExpanded(open);
    fraction.value = withSpring(open ? motion.drawerOpen : motion.drawerRest, { ...motion.spring, velocity });
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
    onPanResponderMove: (_, g) => {
      fraction.value = Math.min(motion.drawerOpen, Math.max(motion.drawerRest, (expanded ? motion.drawerOpen : motion.drawerRest) - g.dy / height));
    },
    onPanResponderRelease: (_, g) => snap(g.dy < 0, -g.vy * 1000 / height),
    onPanResponderTerminate: () => snap(expanded),
  });
  /** @type {import('react-native').ViewStyle[]} */
  const mapPill = [colors.shadow.sm, {
    flexShrink: 1, minHeight: 36, paddingHorizontal: 13, paddingVertical: 6, borderRadius: radius.full,
    backgroundColor: colors.glass, borderWidth: 0.5, borderColor: colors.hairline,
    flexDirection: 'row', alignItems: 'center', gap: 7,
  }];
  /** @type {import('react-native').ViewStyle[]} */
  const actionPill = [{
    minHeight: 32, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full,
    backgroundColor: colors.surfaceSecondary, flexDirection: 'row', alignItems: 'center', gap: 5,
  }];
  const pillHit = { top: 6, bottom: 6, left: 4, right: 4 };
  const summaryLine = `${t('home.statCheckins', { n: summary[0] })} · ${t('home.statTrips', { n: summary[1] })} · ${t('home.statElapsed')} ${summary[2]}`;
  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }} onLayout={e => setHeight(e.nativeEvent.layout.height)}>
      <RouteBackdrop records={trip?.records || []} colors={colors} />
      <View onLayout={e => setHeader(e.nativeEvent.layout.height)}
        style={{ paddingTop: top + 8, paddingHorizontal: layout.inset + 2, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Touch style={mapPill} hitSlop={pillHit} disabled={!canMap} accessibilityRole={canMap ? 'button' : 'text'} onPress={() => onShowMap(trip)}>
          <View style={{ width: 7, height: 7, borderRadius: radius.full, backgroundColor: active ? colors.accent : colors.textSecondary }} />
          <Text style={{ color: colors.textPrimary, flexShrink: 1, fontSize: 12.5, fontWeight: '600' }}>
            {active ? t('home.tripOngoing') : t('tab_travel')}{trip ? ' · ' + t('map.stops', { n: trip.records.length }) : ''}
          </Text>
        </Touch>
        <Touch style={[...mapPill, { maxWidth: '48%', flexShrink: 0 }]} hitSlop={pillHit} accessibilityRole="button" onPress={openModes}>
          <ModeIcon mode={mode} size={17} color={colors.primary} />
          <Text style={{ color: colors.textPrimary, flexShrink: 1, fontSize: 12.5, fontWeight: '600' }}>{t('mode.' + mode)}</Text>
          <Ionicons name="chevron-down" size={13} color={colors.textSecondary} />
        </Touch>
      </View>
      <Animated.View style={[drawer, colors.shadow.float, { backgroundColor: colors.card, borderTopLeftRadius: radius.sheet,
        borderTopRightRadius: radius.sheet, borderTopColor: colors.hairline, borderTopWidth: 0.5 }]}>
        <View {...pan.panHandlers}>
          <Touch accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => snap(!expanded)}
            hitSlop={{ top: 10, bottom: 10, left: 40, right: 40 }}
            accessibilityLabel={t(expanded ? 'home.tripCollapse' : 'home.tripExpand')}
            style={{ paddingTop: 10, paddingBottom: 6, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ backgroundColor: colors.divider, width: 36, height: 4, borderRadius: radius.full }} />
          </Touch>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24, paddingTop: 4, paddingHorizontal: layout.inset + 2, gap: layout.gap + 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
              <Text accessibilityRole="header" style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 }}>{trip?.name || t('timeline.title')}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{summaryLine}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {trip && <Touch style={actionPill} hitSlop={pillHit} accessibilityRole="button" onPress={() => onShowReceipt(trip)}>
                <Ionicons name="ticket-outline" size={14} color={colors.primary} />
                <Text style={{ color: colors.textPrimary, fontSize: 12.5, fontWeight: '600' }}>{t('receipt.btn')}</Text>
              </Touch>}
              {active && <Touch hitSlop={pillHit} accessibilityRole="button" onPress={onEndTrip}
                style={{ minHeight: 32, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full, backgroundColor: colors.errBg, justifyContent: 'center' }}>
                <Text style={{ color: colors.err, fontSize: 12, fontWeight: '600' }}>{t('trip.end')}</Text>
              </Touch>}
            </View>
          </View>
          {actions}
          {tip}
          {children}
        </ScrollView>
        {notice}
      </Animated.View>
    </View>
  );
}
