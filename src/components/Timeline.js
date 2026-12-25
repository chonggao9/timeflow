import { Touch } from './Surface';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatDuration, isPlaceholderName } from '../utils/stats';
import { formatLocalTime } from '../utils/dateUtils';
import { LEGACY_TRIP_ID } from '../utils/travelRules';
import { radius, typography } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import ModeIcon from './ModeIcon';

// 检查有效坐标点数（≥2 才能连成地图轨迹）
const countCoords = (records) =>
  (records || []).filter((r) => r.lat != null && r.lng != null).length;

export default function Timeline({
  groups = [],
  guide = null,
  onRename,
  onShowMap,
  onShowReceipt,
  onChangeSegmentMode,
  onRenameTrip,
  onAddStopBetween,
  onQuickName,
  commonPlaces = [],
  activeTripId = null,
}) {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const timeWidth = Math.ceil(46 * Math.max(1, fontScale));
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // 折叠状态记录：key 为 tripId，true 代表折叠，false 代表展开
  const [collapsedMap, setCollapsedMap] = useState({});
  const [showOngoingTip, setShowOngoingTip] = useState(true);

  React.useEffect?.(() => {
    if (!activeTripId) return undefined;
    setShowOngoingTip(true);
    const timer = setTimeout(() => setShowOngoingTip(false), 3000);
    timer?.unref?.();
    return () => clearTimeout(timer);
  }, [activeTripId]);

  if (!groups.length) {
    return (
      <View style={styles.empty}>
        <View style={styles.emptyRing}>
          <Ionicons name="location" size={32} color={colors.primary} />
        </View>
        <Text style={styles.emptyText}>{t('timeline.empty.title')}</Text>
        <Text style={styles.emptyHint}>{t('timeline.empty.hint')}</Text>
      </View>
    );
  }

  const handleMapPress = (g) => {
    const validCount = countCoords(g.records);
    if (validCount < 2) return; // 点数不足置灰且不烦扰弹窗
    if (onShowMap) onShowMap(g);
  };

  const renderTrip = (g, gi) => {
    const rev = g.records.slice().reverse(); // 倒序：最新打卡点在前面
    const isOngoing = g.tripId === activeTripId;
    const isCollapsed = collapsedMap[g.tripId] ?? (!isOngoing && gi > 0);

    const toggle = () => setCollapsedMap(prev => ({ ...prev, [g.tripId]: !isCollapsed }));
    const tripDurationSec = Math.max(0, Math.round((g.endTs - g.startTs) / 1000));
    const tripNumber = groups.length - gi;

    // 起点与终点/当前点名称
    const startRecord = g.records[0];
    const latestRecord = g.records[g.records.length - 1];
    const startName = isPlaceholderName(startRecord?.locationName) ? t('common.unnamed') : startRecord.locationName;
    const latestName = isPlaceholderName(latestRecord?.locationName) ? t('common.unnamed') : latestRecord.locationName;

    const summaryRouteText = g.records.length > 1
      ? `${startName} → ${latestName}`
      : startName;

    const coordsCount = countCoords(g.records);
    const ongoingMin = Math.max(1, Math.round((Date.now() - g.startTs) / 60000));

    return (
      <View key={g.tripId} style={styles.tripCard}>
        {/* 行程卡片顶部 Header */}
        <View style={styles.tripHeader}>
          <View style={styles.tripHeaderLeft}>
            <View style={styles.tripBadgeRow}>
              {/* 行程标题：点击可重命名 */}
              <Touch
                accessibilityRole="button" style={styles.tripTitleBtn}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                onPress={() => onRenameTrip && onRenameTrip(g)}
                activeOpacity={0.7}
                disabled={!onRenameTrip}
              >
                <Text style={styles.tripTitleText} numberOfLines={1}>
                  {g.name || (g.tripId === LEGACY_TRIP_ID ? t('timeline.legacy') : `${t('timeline.trip')} ${tripNumber}`)}
                </Text>
                {onRenameTrip && (
                  <Ionicons name="pencil-sharp" size={11} color={colors.textSecondary} style={{ marginLeft: 3 }} />
                )}
              </Touch>

              {isOngoing ? (
                <View style={styles.badgeOngoing}>
                  <View style={styles.badgeDotRed} />
                  <Text style={styles.badgeOngoingText}>{t('home.tripOngoing')}</Text>
                </View>
              ) : (
                <View style={styles.badgeEnded}>
                  <Text style={styles.badgeEndedText}>{t('home.tripEnded')}</Text>
                </View>
              )}
            </View>

            {/* 路线与历时摘要 */}
            {isCollapsed ? (
              <Text style={styles.tripSubCollapsed}>
                {t('home.tripCheckinsCount', { n: g.records.length })}
              </Text>
            ) : (
              <Text style={styles.tripSubExpanded} numberOfLines={1}>
                {summaryRouteText}{' '}
                <Text style={styles.tripSubDur}>
                  · {formatDuration(tripDurationSec, lang)}
                </Text>
              </Text>
            )}
          </View>

          <Touch style={styles.expandTrigger} onPress={toggle}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="button" accessibilityState={{ expanded: !isCollapsed }}>
            <Text style={styles.expandTriggerText}>{t(isCollapsed ? 'home.tripExpand' : 'home.tripCollapse')}</Text>
            <Ionicons name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={14} color={colors.primaryStrong} />
          </Touch>
        </View>
        {!isCollapsed && (
          <View style={styles.tripActionsRow}>
            {onShowReceipt && g.records.length > 0 && !isOngoing && (activeTripId || gi !== 0) && (
              <Touch
                accessibilityRole="button" style={styles.ghostBtn}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                onPress={() => onShowReceipt(g)}
                activeOpacity={0.7}
              >
                <Ionicons name="receipt-outline" size={13} color={colors.primaryStrong} />
                <Text style={styles.ghostBtnText}>{t('receipt.btn')}</Text>
              </Touch>
            )}

            <Touch
              accessibilityRole="button" accessibilityState={{ disabled: coordsCount < 2 }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={[styles.ghostBtn, coordsCount < 2 && styles.ghostBtnDisabled]}
              onPress={() => handleMapPress(g)}
              activeOpacity={coordsCount < 2 ? 1 : 0.7}
              disabled={coordsCount < 2}
            >
              <Ionicons name="map-outline" size={13} color={coordsCount < 2 ? colors.textSecondary : colors.primaryStrong} />
              <Text style={[styles.ghostBtnText, coordsCount < 2 && styles.ghostBtnTextDisabled]}>
                {t('timeline.mapBtn')}
              </Text>
            </Touch>
          </View>
        )}

        {/* 进行中行程规则提示条（3 秒自动收起） */}
        {isOngoing && !isCollapsed && showOngoingTip && (
          <View style={styles.ongoingBanner}>
            <Ionicons name="information-circle-outline" size={12} color={colors.primaryStrong} />
            <Text style={styles.ongoingBannerText}>
              {t('trip.runningDuration', { min: ongoingMin })} · {t('trip.autoEndRule')}
            </Text>
          </View>
        )}

        {/* 展开内容：打卡点轨道 */}
        {!isCollapsed && (
          <View style={styles.trackContainer}>
            {isOngoing && guide && guide.stops.slice(guide.nextIndex).reverse().map((planned, i) => {
              const index = guide.stops.length - 1 - i;
              const final = i === 0;
              const next = index === guide.nextIndex;
              return (
                <View style={styles.segmentRow} key={'plan-' + planned.id}>
                  <View style={{ width: timeWidth }} />
                  <View style={styles.segmentLineCol}>
                    <View style={{ position: 'absolute', top: final ? '50%' : 0, bottom: 0, borderLeftWidth: 2,
                      borderStyle: 'dashed', borderColor: colors.outline }} />
                    <View style={{ marginVertical: 'auto', width: 12, height: 12, backgroundColor: colors.card,
                      borderColor: next ? colors.travel : colors.outline, borderWidth: 2, borderRadius: final ? 2 : 6,
                      transform: [{ rotate: final ? '45deg' : '0deg' }] }} />
                  </View>
                  <View style={{ flex: 1, padding: 6 }}>
                    {final && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{t('map.end')}</Text>}
                    <Text style={{ color: next ? colors.travel : colors.textSecondary, fontSize: next ? 17 : 15, fontWeight: next ? '700' : '500' }}>
                      {next ? t('route_next', { place: planned.label }) : t('route_stop', { n: index + 1 }) + ' · ' + planned.label}
                    </Text>
                  </View>
                </View>
              );
            })}
            {rev.map((r, j) => {
              const isHead = j === 0;
              const isTail = j === rev.length - 1;
              const isCurrent = isHead && isOngoing;
              const isStart = isTail && rev.length > 1;

              // 相邻点之间时间差
              const durBelow = j < rev.length - 1 ? Math.max(0, Math.round((r.timestamp - rev[j + 1].timestamp) / 1000)) : null;

              const isUnnamed = isPlaceholderName(r.locationName);
              const displayName = isUnnamed ? t('travel_nameStop') : r.locationName;

              return (
                <View key={r.id}>
                  {/* 打卡点行 */}
                  <View style={styles.nodeRow}>
                    {/* 时间列 */}
                    <Text style={[styles.nodeTime, { width: timeWidth }, isCurrent && styles.nodeTimeCurrent]}>
                      {formatLocalTime(r.timestamp)}
                    </Text>

                    {/* 轴线与节点图标 */}
                    <View style={styles.lineCol}>
                      {isCurrent ? (
                        <View style={styles.currentDotWrap}>
                          <View style={styles.currentDot} />
                        </View>
                      ) : isStart ? (
                        <View style={styles.startDot} />
                      ) : (
                        <View style={styles.normalDot} />
                      )}
                      {!isTail && <View style={styles.verticalLine} />}
                    </View>

                    {/* 右侧地名卡片 */}
                    <View style={styles.pointCardWrap}>
                      <Touch
                        style={[
                          styles.pointCard,
                          isCurrent && styles.pointCardCurrent,
                          isStart && styles.pointCardStart,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={formatLocalTime(r.timestamp) + ', ' + displayName}
                        onPress={() => onRename && onRename(r)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.pointInfoCol}>
                          <View style={styles.pointNameRow}>
                            <Text
                              style={[
                                styles.pointName,
                                isCurrent && styles.pointNameCurrent,
                                isStart && styles.pointNameStart,
                              ]}
                              numberOfLines={width < 360 || fontScale > 1.15 ? undefined : 2}
                            >
                              {displayName}
                            </Text>

                            {/* 定位状态指示 */}
                            {r.lat == null && (
                              <View style={styles.locBadge}>
                                <Ionicons name="navigate-outline" size={10} color={colors.textSecondary} />
                                <Text style={styles.locBadgeText}>{t('timeline.noLocation')}</Text>
                              </View>
                            )}

                            {isCurrent && (
                              <View style={styles.pillCurrent}>
                                <Text style={styles.pillCurrentText}>{t('home.tripCurrent')}</Text>
                              </View>
                            )}

                            {isStart && (
                              <View style={styles.pillStart}>
                                <Text style={styles.pillStartText}>{t('home.tripStart')}</Text>
                              </View>
                            )}
                          </View>

                          {/* 无名点直接外露常用地点快捷芯片 */}
                          {isUnnamed && commonPlaces && commonPlaces.length > 0 && onQuickName && (
                            <View style={styles.quickChipRow}>
                              <Text style={styles.quickChipLabel}>{t('timeline.quickName')}</Text>
                              {commonPlaces.slice(0, 3).map((place, pIdx) => (
                                <Touch
                                  key={'quick-node-' + r.id + '-' + pIdx}
                                  style={styles.quickChipItem}
                                  onPress={() => onQuickName(r.id, place)}
                                  activeOpacity={0.7}
                                >
                                  <Text style={styles.quickChipItemText}>{place}</Text>
                                </Touch>
                              ))}
                            </View>
                          )}
                        </View>

                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color={isCurrent ? colors.primaryStrong : colors.textSecondary}
                        />
                      </Touch>
                    </View>
                  </View>

                  {/* 路段耗时胶囊行（两点之间） */}
                  {durBelow != null && (
                    <View style={styles.segmentRow}>
                      <View style={{ width: timeWidth }} />
                      <View style={styles.segmentLineCol}>
                        <View style={{ flex: 1, borderLeftWidth: 2, borderColor: colors.travel }} />
                      </View>
                      <View style={styles.segmentContent}>
                        <Touch
                          accessibilityRole="button" style={styles.segmentPill}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          onPress={() => onChangeSegmentMode && onChangeSegmentMode(r)}
                          activeOpacity={0.7}
                        >
                          <ModeIcon mode={r.mode || 'walk'} size={13} color={colors.primaryStrong} />
                          <Text style={styles.segmentPillText}>
                            {t('mode.' + (r.mode || 'walk'))} · {formatDuration(durBelow, lang)}
                          </Text>
                          <Ionicons name="chevron-down" size={11} color={colors.primaryStrong} />
                        </Touch>

                        {/* 相邻打卡点之间提供「+ 补一站」 */}
                        {onAddStopBetween && (
                          <Touch
                            accessibilityRole="button" style={styles.addStopBtn}
                            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                            onPress={() => {
                              const middleTs = Math.round((r.timestamp + rev[j + 1].timestamp) / 2);
                              onAddStopBetween({ timestamp: middleTs, tripId: g.tripId, mode: r.mode || 'walk' });
                            }}
                            activeOpacity={0.7}
                          >
                            <Ionicons name="add" size={12} color={colors.primaryStrong} />
                            <Text style={styles.addStopBtnText}>{t('timeline.addStopBetween')}</Text>
                          </Touch>
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  return <View style={styles.container}>{groups.map(renderTrip)}</View>;
}

const makeStyles = (colors) =>
  StyleSheet.create({
    container: {
      width: '100%',
    },
    empty: {
      paddingVertical: 60,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyRing: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.primaryTint,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyText: {
      ...typography.section,
      color: colors.textPrimary,
      marginBottom: 6,
    },
    emptyHint: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    tripCard: {
      borderTopWidth: 0.5,
      borderTopColor: colors.hairline,
      paddingTop: 6,
      marginBottom: 8,
    },
    tripHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
      paddingTop: 6,
      paddingBottom: 8,
      gap: 8,
    },
    tripHeaderLeft: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    tripBadgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    tripTitleBtn: {
      paddingVertical: 2,
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: '68%',
    },
    tripTitleText: {
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    badgeOngoing: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.primaryTint,
      borderRadius: 8,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    badgeDotRed: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    badgeOngoingText: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: '500',
      color: colors.primaryStrong,
    },
    badgeEnded: {
      maxWidth: '100%',
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 8,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    badgeEndedText: {
      fontSize: 11,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    tripSubCollapsed: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    tripSubExpanded: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
      marginTop: 2,
    },
    tripSubDur: {
      fontWeight: '500',
      color: colors.textSecondary,
    },
    expandTrigger: {
      maxWidth: '45%',
      minHeight: 32,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 99,
      backgroundColor: colors.surfaceSecondary,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    expandTriggerText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
    tripActionsRow: {
      paddingHorizontal: 2, paddingBottom: 8, paddingTop: 0, flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    ghostBtn: {
      minHeight: 30,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 99,
      backgroundColor: colors.primaryTint,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    ghostBtnDisabled: {
      opacity: 0.5,
      backgroundColor: colors.surfaceSecondary,
    },
    ghostBtnText: {
      ...typography.label,
      color: colors.primaryStrong,
    },
    ghostBtnTextDisabled: {
      color: colors.textSecondary,
    },
    ongoingBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primaryTint,
      marginHorizontal: 2,
      marginBottom: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      gap: 5,
    },
    ongoingBannerText: {
      fontSize: 11.5,
      fontWeight: '500',
      color: colors.primaryStrong,
      flex: 1,
    },
    trackContainer: {
      paddingHorizontal: 0,
      paddingTop: 4,
      paddingBottom: 8,
    },
    nodeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      marginVertical: 3,
    },
    nodeTime: {
      fontVariant: ['tabular-nums'],
      textAlign: 'left',
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
      paddingTop: 12,
    },
    nodeTimeCurrent: {
      fontWeight: '700',
      color: colors.travel,
    },
    lineCol: {
      alignSelf: 'stretch',
      width: 16,
      alignItems: 'center',
      position: 'relative',
      paddingTop: 14,
    },
    currentDotWrap: {
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: colors.travelTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    currentDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.travel,
    },
    startDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.textSecondary,
    },
    normalDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.travel,
    },
    verticalLine: {
      position: 'absolute',
      top: 28,
      bottom: -10,
      width: 2,
      backgroundColor: colors.travel,
    },
    pointCardWrap: {
      flex: 1,
      minWidth: 0,
    },
    pointCard: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 6,
      paddingVertical: 9,
      gap: 8,
      backgroundColor: 'transparent',
      borderRadius: radius.md,
    },
    pointCardCurrent: {
      backgroundColor: colors.travelTint,
      paddingHorizontal: 12,
    },
    pointCardStart: {
      backgroundColor: 'transparent',
    },
    pointInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    pointNameRow: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    pointName: {
      ...typography.row,
      color: colors.textPrimary,
      flexShrink: 1,
    },
    pointNameCurrent: {
      ...typography.section,
      color: colors.travel,
    },
    pointNameStart: {
      color: colors.textPrimary,
    },
    locBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    locBadgeText: {
      fontSize: 11,
      color: colors.textSecondary,
    },
    quickChipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 4,
    },
    quickChipLabel: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    quickChipItem: {
      maxWidth: '100%', minHeight: 30, justifyContent: 'center',
      backgroundColor: colors.card,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.hairline,
    },
    quickChipItemText: {
      ...typography.label,
      color: colors.primaryStrong,
    },
    pillCurrent: {
      maxWidth: '100%',
      marginLeft: 'auto',
      backgroundColor: colors.travel,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillCurrentText: {
      fontSize: 11,
      fontWeight: '500',
      color: colors.card,
    },
    pillStart: {
      maxWidth: '100%',
      marginLeft: 'auto',
      backgroundColor: colors.divider,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillStartText: {
      fontSize: 11,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    segmentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 6,
    },
    segmentLineCol: {
      width: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
      marginTop: -3,
      marginBottom: -20,
    },
    segmentContent: {
      flexWrap: 'wrap',
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    segmentPill: {
      maxWidth: '100%',
      minHeight: 30,
      alignSelf: 'flex-start',
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 99,
      backgroundColor: colors.primaryTint,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    segmentPillText: {
      flexShrink: 1,
      ...typography.label,
      color: colors.primaryStrong,
    },
    addStopBtn: {
      maxWidth: '100%',
      minHeight: 30,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 99,
    },
    addStopBtnText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
  });
