import { Touch } from './Surface';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatDuration, isPlaceholderName, UNNAMED } from '../utils/stats';
import { formatLocalTime } from '../utils/dateUtils';
import { LEGACY_TRIP_ID } from '../utils/travelRules';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import ModeIcon from './ModeIcon';

// 检查有效坐标点数（≥2 才能连成地图轨迹）
const countCoords = (records) =>
  (records || []).filter((r) => r.lat != null && r.lng != null).length;

export default function Timeline({
  groups = [],
  estimate,
  onRename,
  onShowMap,
  onShowReceipt,
  onChangeSegmentMode,
  onEndTrip,
  onRenameTrip,
  onAddStopBetween,
  onQuickName,
  onDeleteRecord,
  commonPlaces = [],
  activeTripId = null,
}) {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // 折叠状态记录：key 为 tripId，true 代表折叠，false 代表展开
  const [collapsedMap, setCollapsedMap] = useState({});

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
                onPress={() => onRenameTrip && onRenameTrip(g)}
                activeOpacity={0.7}
                disabled={!onRenameTrip}
              >
                <Text style={styles.tripTitleText} numberOfLines={1}>
                  {g.name || (g.tripId === LEGACY_TRIP_ID ? t('timeline.legacy') : `${t('timeline.trip')} ${tripNumber}`)}
                </Text>
                {onRenameTrip && (
                  <Ionicons name="pencil-sharp" size={11} color={colors.ink3} style={{ marginLeft: 3 }} />
                )}
              </Touch>

              {isOngoing ? (
                <View style={styles.badgeOngoing}>
                  <View style={styles.badgeDotRed} />
                  <Text style={styles.badgeOngoingText}>{t('home.tripOngoing', '进行中')}</Text>
                </View>
              ) : (
                <View style={styles.badgeEnded}>
                  <Text style={styles.badgeEndedText}>{t('home.tripEnded', '已结束')}</Text>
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
            accessibilityRole="button" accessibilityState={{ expanded: !isCollapsed }}>
            <Text style={styles.expandTriggerText}>{t(isCollapsed ? 'home.tripExpand' : 'home.tripCollapse')}</Text>
            <Ionicons name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={15} color={colors.primaryStrong} />
          </Touch>
        </View>
        {!isCollapsed && (
          <View style={styles.tripActionsRow}>
            {/* 进行中显式结束行程按钮 */}
            {isOngoing && onEndTrip && (
              <Touch
                accessibilityRole="button" style={styles.endTripBtn}
                onPress={() => onEndTrip(g.tripId)}
                activeOpacity={0.7}
              >
                <Ionicons name="stop-circle-outline" size={13} color={colors.err} />
                <Text style={styles.endTripBtnText}>{t('trip.end', '结束行程')}</Text>
              </Touch>
            )}

            {onShowReceipt && g.records.length > 0 && !(colors.apple && (isOngoing || (!activeTripId && gi === 0))) && (
              <Touch
                accessibilityRole="button" style={styles.ghostBtn}
                onPress={() => onShowReceipt(g)}
                activeOpacity={0.7}
              >
                <Ionicons name="receipt-outline" size={13} color={colors.primaryStrong} />
                <Text style={styles.ghostBtnText}>{t('receipt.btn', '小票')}</Text>
              </Touch>
            )}

            <Touch
              accessibilityRole="button" accessibilityState={{ disabled: coordsCount < 2 }}
              style={[styles.ghostBtn, coordsCount < 2 && styles.ghostBtnDisabled]}
              onPress={() => handleMapPress(g)}
              activeOpacity={coordsCount < 2 ? 1 : 0.7}
              disabled={coordsCount < 2}
            >
              <Ionicons name="map-outline" size={13} color={coordsCount < 2 ? colors.ink3 : colors.primaryStrong} />
              <Text style={[styles.ghostBtnText, coordsCount < 2 && styles.ghostBtnTextDisabled]}>
                {t('timeline.mapBtn', '轨迹')}
              </Text>
            </Touch>
          </View>
        )}

        {/* 进行中行程规则提示条 */}
        {isOngoing && !isCollapsed && (
          <View style={styles.ongoingBanner}>
            <Ionicons name="information-circle-outline" size={13} color={colors.primaryStrong} />
            <Text style={styles.ongoingBannerText}>
              {t('trip.runningDuration', { min: ongoingMin })} · {t('trip.autoEndRule')}
            </Text>
          </View>
        )}

        {/* 展开内容：打卡点轨道 */}
        {!isCollapsed && (
          <View style={styles.trackContainer}>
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
                    <Text style={[styles.nodeTime, isCurrent && styles.nodeTimeCurrent]}>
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
                              numberOfLines={2}
                            >
                              {displayName}
                            </Text>

                            {/* 定位状态指示 */}
                            {r.lat == null && (
                              <View style={styles.locBadge}>
                                <Ionicons name="navigate-outline" size={10} color={colors.ink3} />
                                <Text style={styles.locBadgeText}>{t('timeline.noLocation', '未定位')}</Text>
                              </View>
                            )}
                          </View>

                          {/* 无名点直接外露常用地点快捷芯片 */}
                          {isUnnamed && commonPlaces && commonPlaces.length > 0 && onQuickName && (
                            <View style={styles.quickChipRow}>
                              <Text style={styles.quickChipLabel}>{t('timeline.quickName', '设为:')}</Text>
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

                        {isCurrent && (
                          <View style={styles.pillCurrent}>
                            <Text style={styles.pillCurrentText}>{t('home.tripCurrent', '当前')}</Text>
                          </View>
                        )}

                        {isStart && (
                          <View style={styles.pillStart}>
                            <Text style={styles.pillStartText}>{t('home.tripStart', '起点')}</Text>
                          </View>
                        )}

                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color={isCurrent ? colors.primaryStrong : colors.ink3}
                        />
                      </Touch>
                    </View>
                  </View>

                  {/* 路段耗时胶囊行（两点之间） */}
                  {durBelow != null && (
                    <View style={styles.segmentRow}>
                      <View style={{ width: 42 }} />
                      <View style={styles.segmentLineCol}>
                        <View style={colors.apple ? { flex: 1, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: colors.ink2 } : styles.segmentVerticalLine} />
                      </View>
                      <View style={styles.segmentContent}>
                        <Touch
                          accessibilityRole="button" style={styles.segmentPill}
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
                            onPress={() => {
                              const middleTs = Math.round((r.timestamp + rev[j + 1].timestamp) / 2);
                              onAddStopBetween({ timestamp: middleTs, tripId: g.tripId, mode: r.mode || 'walk' });
                            }}
                            activeOpacity={0.7}
                          >
                            <Ionicons name="add" size={12} color={colors.primaryStrong} />
                            <Text style={styles.addStopBtnText}>{t('timeline.addStopBetween', '补一站')}</Text>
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
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyText: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.ink,
      marginBottom: 6,
    },
    emptyHint: {
      fontSize: 13,
      color: colors.ink2,
    },
    tripCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 20,
      overflow: 'hidden',
      marginBottom: 10,
    },
    tripHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    tripHeaderLeft: {
      flex: 1,
      minWidth: 0,
    },
    tripBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    tripTitleBtn: {
      minWidth: 48, minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: '65%',
    },
    tripTitleText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.ink,
    },
    badgeOngoing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.primarySoft,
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
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryStrong,
    },
    badgeEnded: {
      backgroundColor: colors.chip,
      borderRadius: 8,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    badgeEndedText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.ink2,
    },
    tripSubCollapsed: {
      fontSize: 12,
      color: colors.ink2,
      marginTop: 2,
    },
    tripSubExpanded: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.ink2,
      marginTop: 2,
    },
    tripSubDur: {
      fontWeight: '500',
      color: colors.ink2,
    },
    expandTrigger: {
      minWidth: 48, minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    expandTriggerText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryStrong,
    },
    tripActionsRow: {
      paddingHorizontal: 12, paddingVertical: 10, flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    endTripBtn: {
      minWidth: 48, minHeight: 48,
      paddingHorizontal: 9,
      borderRadius: 9,
      backgroundColor: colors.errBg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    endTripBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.err,
    },
    ghostBtn: {
      minWidth: 48, minHeight: 48,
      paddingHorizontal: 9,
      borderRadius: 9,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    ghostBtnDisabled: {
      opacity: 0.5,
      backgroundColor: colors.chip,
    },
    ghostBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryStrong,
    },
    ghostBtnTextDisabled: {
      color: colors.ink3,
    },
    ongoingBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 14,
      paddingVertical: 6,
      gap: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    ongoingBannerText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryStrong,
      flex: 1,
    },
    trackContainer: {
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    nodeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      marginVertical: 4,
    },
    nodeTime: {
      minWidth: 42,
      textAlign: 'right',
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink2,
      paddingTop: 12,
    },
    nodeTimeCurrent: {
      fontWeight: '800',
      color: colors.primaryStrong,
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
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    currentDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    startDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.ink3,
    },
    normalDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.ink3,
    },
    verticalLine: {
      position: 'absolute',
      top: 28,
      bottom: -4,
      width: 2,
      backgroundColor: colors.line2,
    },
    pointCardWrap: {
      flex: 1,
      minWidth: 0,
    },
    pointCard: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.line,
      borderRadius: 14,
    },
    pointCardCurrent: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryStrong,
    },
    pointCardStart: {
      backgroundColor: colors.chip,
      borderColor: colors.line2,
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
      fontSize: 15,
      fontWeight: '700',
      color: colors.ink,
      flexShrink: 1,
    },
    pointNameCurrent: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.primaryStrong,
    },
    pointNameStart: {
      color: colors.ink,
    },
    locBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      backgroundColor: colors.surface2,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    locBadgeText: {
      fontSize: 10,
      color: colors.ink3,
    },
    quickChipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 4,
    },
    quickChipLabel: {
      fontSize: 10,
      color: colors.ink3,
      fontWeight: '600',
    },
    quickChipItem: {
      maxWidth: '100%', minHeight: 48, minWidth: 48, justifyContent: 'center',
      backgroundColor: colors.surface2,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.line,
    },
    quickChipItemText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
    pillCurrent: {
      maxWidth: '40%',
      backgroundColor: colors.primary,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillCurrentText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.surface,
    },
    pillStart: {
      maxWidth: '40%',
      backgroundColor: colors.line2,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillStartText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.ink2,
    },
    segmentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 4,
    },
    segmentLineCol: {
      width: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
      marginTop: -4,
      marginBottom: -22,
    },
    segmentVerticalLine: {
      flex: 1,
      width: 2,
      backgroundColor: colors.line2,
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
      minWidth: 48, minHeight: 48,
      alignSelf: 'flex-start',
      paddingHorizontal: 9,
      borderRadius: colors.apple ? 99 : 10,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    segmentPillText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryStrong,
    },
    addStopBtn: {
      maxWidth: '100%',
      minWidth: 48, minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 8,
    },
    addStopBtnText: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
  });
