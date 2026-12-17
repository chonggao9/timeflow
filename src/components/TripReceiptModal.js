import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  useWindowDimensions,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Share,
  Pressable,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gradient } from './Surface';
import { Btn } from './Controls';
import Svg, { Circle, Path, Rect, Line } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { formatDuration } from '../utils/stats';
import { buildTripReceipt, buildTripReceiptText } from '../utils/tripReceipt';
import ModeIcon from './ModeIcon';
import { radius, shadow } from '../theme';

// 模拟条形码组件
function Barcode({ color }) {
  // 生成固定美观的一维条形码线条宽度序列
  const bars = [2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 2, 1, 2, 3, 1, 1, 3, 2, 4, 1, 2, 1, 3, 1, 2, 4, 1];
  return (
    <Svg width="100%" height={34} style={{ overflow: 'hidden' }}>
      {bars.map((w, idx) => {
        let x = 8;
        for (let j = 0; j < idx; j++) x += bars[j] + 4;
        return (
          <Rect
            key={idx}
            x={x}
            y={0}
            width={w}
            height={34}
            fill={color}
            opacity={idx % 7 === 0 ? 0.4 : 0.85}
          />
        );
      })}
    </Svg>
  );
}

// 虚线撕裂分隔线
function DottedDivider({ color }) {
  return (
    <View style={stylesStatic.dividerWrap}>
      <Svg height="2" width="100%">
        <Line
          x1="0"
          y1="1"
          x2="100%"
          y2="1"
          stroke={color}
          strokeWidth="1.5"
          strokeDasharray="4, 4"
        />
      </Svg>
    </View>
  );
}

export default function TripReceiptModal({ visible, trip, onClose }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const { colors, isDark } = useTheme();
  const { t, lang, formatDate } = useI18n();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const cardRef = useRef(null);
  const [saving, setSaving] = useState(false);

  if (!visible || !trip) return null;

  const receipt = buildTripReceipt(trip, t('common.unnamed'));
  const { startTs, durationSec, firstName, lastName, serialNo, mode, stops } = receipt;
  const dateStr = formatDate(new Date(startTs));

  // 保存小票长图到本地（优先直接存入系统相册）
  const handleSaveLocal = async () => {
    if (!cardRef.current || saving) return;
    setSaving(true);
    try {
      // 1. 抓取高保真 1:1 小票卡片渲染快照
      const uri = await captureRef(cardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });

      // 2. 构造持久化文件路径并拷贝（防同名冲突）
      const targetFilename = `TimeFlow-Receipt-${serialNo}.png`;
      const targetUri = `${FileSystem.documentDirectory}${targetFilename}`;
      try {
        await FileSystem.deleteAsync(targetUri, { idempotent: true });
      } catch (delErr) {}
      await FileSystem.copyAsync({ from: uri, to: targetUri });

      // 3. 优先直接保存到手机系统相册（writeOnly 纯写模式，不申请敏感读相册权限）
      let savedToAlbum = false;
      try {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (perm.status === 'granted' || perm.granted) {
          const asset = await MediaLibrary.createAssetAsync(targetUri);
          try {
            await MediaLibrary.createAlbumAsync('TimeFlow', asset, false);
          } catch (albumErr) {
            /* 忽略部分系统无法建独立相册的异常 */
          }
          savedToAlbum = true;
          FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
          Alert.alert(t('receipt.saveSuccessTitle'), t('receipt.saveSuccessMsg'));
          return;
        }
      } catch (libErr) {
        console.warn('MediaLibrary save warning:', libErr);
      }

      // 4. 若未开启相册权限或不支持，兜底唤起系统面板（安全捕获异常）
      if (!savedToAlbum) {
        if (await Sharing.isAvailableAsync()) {
          try {
            await Sharing.shareAsync(targetUri, {
              mimeType: 'image/png',
              dialogTitle: t('receipt.saveLocal'),
              UTI: 'public.png',
            });
          } catch (shareErr) {
            // 安全捕获“没有应用可执行此操作”或 Intent 解析异常
            Alert.alert(t('receipt.saveSuccessTitle'), t('receipt.saved') + `\n${targetFilename}`);
          }
        } else {
          Alert.alert(t('receipt.saveSuccessTitle'), t('receipt.saved') + `\n${targetFilename}`);
        }
      }
    } catch (e) {
      console.warn('Failed to capture and save receipt image:', e);
      Alert.alert(t('receipt.saveFail'));
    } finally {
      setSaving(false);
    }
  };

  // 分享小票：自动复制文本至剪贴板，并尝试呼出系统面板
  const handleShare = async () => {
    const text = buildTripReceiptText(receipt, t, lang, dateStr);
    try {
      // 1. 优先自动将小票完整 ASCII 艺术文本写入系统剪贴板（100% 成功保证，无需外部 App）
      await Clipboard.setStringAsync(text);

      // 2. 尝试唤起系统级分享面板（供已安装微信/其他应用的用户选用）
      try {
        await Share.share({
          message: text,
          title: t('receipt.shareTitle'),
        });
      } catch (shareErr) {
        // 捕获无可用外部 App 的 Intent 异常
      }

      // 3. 弹出明确的正向反馈提示：小票已复制到剪贴板，随时可长按粘贴发送！
      Alert.alert(t('receipt.copiedTitle'), t('receipt.copiedMsg'));
    } catch (e) {
      console.warn('Share/copy error:', e);
    }
  };

  if (colors.apple) {
    const metrics = [
      [t('receipt.duration'), formatDuration(durationSec, lang)],
      [t('home.statCheckins'), t('receipt.stops', { n: stops.length })],
      [t('travel_mode'), t('mode.' + mode)],
    ];
    return (
      <Modal visible={visible} transparent onRequestClose={onClose}>
        <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 16 }}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
          <ScrollView showsVerticalScrollIndicator style={{ maxHeight: '92%', flexGrow: 0, width: '100%', maxWidth: 500, alignSelf: 'center' }}
            contentContainerStyle={{ gap: 12, padding: 6 }}>
            <View ref={cardRef} collapsable={false} style={[colors.panel, { borderRadius: radius.ticket, overflow: 'hidden' }]}>
              <View style={{ padding: 20, gap: 14 }}>
                <Gradient stops={colors.wash} diagonal />
                <Text style={{ color: colors.ink2, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>{serialNo} · {dateStr}</Text>
                <View style={{ flexDirection: stack ? 'column' : 'row', alignItems: 'center', gap: 8 }}>
                  {[firstName, lastName].map((name, i) => (
                    <React.Fragment key={i}>
                      {i === 1 && <ModeIcon mode={mode} size={24} color={colors.primary} />}
                      <View style={{ flex: stack ? undefined : 1, alignItems: stack ? 'center' : i ? 'flex-end' : 'flex-start' }}>
                        <Text style={{ color: colors.ink, fontSize: 20, fontWeight: '700' }}>{name}</Text>
                        <Text style={{ color: colors.ink2, fontVariant: ['tabular-nums'] }}>{stops[i ? stops.length - 1 : 0]?.time}</Text>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
                <Svg width="100%" height={58} viewBox="0 0 320 64">
                  <Path d="M18 48 C95 48 110 14 175 26 S250 48 302 16" fill="none" stroke={colors.blue} strokeWidth={3.5} strokeLinecap="round" strokeDasharray="2 7" />
                  <Circle cx={18} cy={48} r={5} fill={colors.blue} />
                  <Circle cx={302} cy={16} r={6} fill={colors.accent} />
                </Svg>
              </View>
              <Svg height={22} width="100%">
                <Line x1={0} y1={11} x2="100%" y2={11} stroke={colors.divider} strokeDasharray="5 4" strokeWidth={1.5} />
                <Circle cx={0} cy={11} r={10} fill={colors.divider} />
                <Circle cx="100%" cy={11} r={10} fill={colors.divider} />
              </Svg>
              <View style={{ flexDirection: stack ? 'column' : 'row', padding: 16, gap: 8 }}>
                {metrics.map(([title, value]) => <View key={title} style={{ flex: stack ? undefined : 1, gap: 4 }}>
                  <Text style={{ fontSize: 12, color: colors.ink2 }}>{title}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] }}>{value}</Text>
                </View>)}
              </View>
              <View style={{ paddingHorizontal: 16, gap: 8 }}>
                {stops.map((stop, i) => <Text key={stop.id || i} style={{ color: colors.ink2, fontVariant: ['tabular-nums'] }}>
                  {stop.time} · {stop.placeName}{stop.legSec != null && ' · ' + t('mode.' + stop.mode) + ' · ' + formatDuration(stop.legSec, lang)}
                </Text>)}
              </View>
              <View style={{ margin: 20, flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                {[45,80,35,95,60,40,85,70,30,90,55,75,50,95,40,65,85,45,75,60,90,35,70,50].map((h,i) =>
                  <View key={i} style={{ flex: 1, height: h * 0.28, backgroundColor: colors.ink2, opacity: 0.6, borderRadius: 2 }} />)}
              </View>
            </View>
            <Btn label={t('receipt.saveLocal')} loading={saving} onPress={handleSaveLocal} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn variant="ghost" label={t('receipt.close')} onPress={onClose} />
              <Btn variant="ghost" label={t('receipt.share')} onPress={handleShare} />
            </View>
          </ScrollView>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <ScrollView style={styles.cardContainer} nestedScrollEnabled>
          {/* 小票主体 (collapsable=false 确保 Android 下顺利截图) */}
          <View ref={cardRef} collapsable={false} style={styles.receiptCard}>
            {/* 顶栏品牌信息 */}
            <View style={styles.header}>
              <View style={styles.logoRow}>
                <Ionicons name="time" size={16} color={colors.primary} />
                <Text style={styles.brandTitle}>TIMEFLOW</Text>
              </View>
              <Text style={styles.receiptSub}>{t('receipt.subtitle')}</Text>
              <Text style={styles.dateText}>{dateStr}</Text>
            </View>

            <DottedDivider color={colors.line2} />

            {/* 起止总览 */}
            <View style={styles.overviewSection}>
              <View style={styles.routeHeader}>
                <Text style={styles.routeName} numberOfLines={1}>{firstName}</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.primaryStrong} style={styles.arrow} />
                <Text style={styles.routeName} numberOfLines={1}>{lastName}</Text>
              </View>

              <View style={styles.metricRow}>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>{t('receipt.duration')}</Text>
                  <Text style={styles.metricValue}>{formatDuration(durationSec, lang)}</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>{t('receipt.stops', { n: '' }).trim()}</Text>
                  <Text style={styles.metricValue}>{t('receipt.stops', { n: stops.length })}</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>{t('home.editMode')}</Text>
                  <View style={styles.modeIconRow}>
                    <ModeIcon mode={mode} size={14} color={colors.primaryStrong} />
                    <Text style={styles.metricValueSmall}>
                      {t(`mode.${mode}`)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <DottedDivider color={colors.line2} />

            {/* 途经站点流水 (可滚动以防长途站点过多) */}
            <ScrollView nestedScrollEnabled style={styles.stopsScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.stopsContainer}>
                {stops.map(({ id, placeName, time, mode, legSec }, i) => {
                  const isTerminal = i === 0 || i === stops.length - 1;
                  return (
                    <View key={id || i} style={styles.stopBlock}>
                      <View style={styles.stopRow}>
                        <View style={[styles.stopDot, isTerminal && styles.stopDotAccent]} />
                        <Text style={styles.stopTime}>{time}</Text>
                        <Text style={[styles.stopName, isTerminal && styles.stopNameAccent]} numberOfLines={1}>
                          {placeName}
                        </Text>
                      </View>

                      {legSec != null && (
                        <View style={styles.legRow}>
                          <View style={styles.legLine} />
                          <View style={styles.legPill}>
                            <ModeIcon mode={mode} size={11} color={colors.ink2} />
                            <Text style={styles.legText}>
                              {formatDuration(legSec, lang)} · {t(`mode.${mode}`)}
                            </Text>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </ScrollView>

            <DottedDivider color={colors.line2} />

            {/* 条形码与凭条编号 */}
            <View style={styles.footerSection}>
              <View style={styles.barcodeWrapper}>
                <Barcode color={isDark ? colors.ink2 : colors.ink} />
              </View>
              <Text style={styles.serialText}>{serialNo}</Text>
              <Text style={styles.sloganText}>{t('receipt.footer')}</Text>
            </View>
          </View>

          {/* 底部操作按钮栏 */}
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
              <Text style={styles.closeBtnText}>{t('receipt.close')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.btnDisabled]}
              onPress={handleSaveLocal}
              activeOpacity={0.8}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <Ionicons name="download-outline" size={16} color={colors.primary} />
                  <Text style={styles.saveBtnText}>{t('receipt.saveLocal')}</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.shareBtn} onPress={handleShare} activeOpacity={0.8}>
              <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
              <Text style={styles.shareBtnText}>{t('receipt.share')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const stylesStatic = StyleSheet.create({
  dividerWrap: {
    marginVertical: 10,
    width: '100%',
    overflow: 'hidden',
  },
});

const makeStyles = (colors, isDark) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    },
    cardContainer: {
      width: '100%',
      maxWidth: 360,
      maxHeight: '100%',
      flexGrow: 0,
    },
    receiptCard: {
      width: '100%',
      backgroundColor: isDark ? '#231B15' : '#FCFAF7',
      borderRadius: radius.lg,
      paddingHorizontal: 20,
      paddingVertical: 20,
      borderWidth: 1,
      borderColor: colors.line,
      ...shadow.float,
    },
    header: {
      alignItems: 'center',
      paddingBottom: 4,
    },
    logoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 3,
    },
    brandTitle: {
      fontSize: 14,
      fontWeight: '900',
      letterSpacing: 2.2,
      color: colors.ink,
    },
    receiptSub: {
      fontSize: 10,
      fontWeight: '600',
      letterSpacing: 1.2,
      color: colors.ink3,
      marginBottom: 4,
    },
    dateText: {
      fontSize: 12,
      color: colors.ink2,
      fontVariant: ['tabular-nums'],
    },
    overviewSection: {
      paddingVertical: 2,
    },
    routeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginBottom: 12,
    },
    routeName: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.ink,
      maxWidth: '42%',
    },
    arrow: {
      marginHorizontal: 2,
    },
    metricRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      backgroundColor: colors.chip,
      borderRadius: radius.sm,
      paddingVertical: 8,
      paddingHorizontal: 6,
    },
    metricItem: {
      alignItems: 'center',
      flex: 1,
    },
    metricDivider: {
      width: 1,
      height: 18,
      backgroundColor: colors.line2,
    },
    metricLabel: {
      fontSize: 10,
      color: colors.ink3,
      marginBottom: 2,
    },
    metricValue: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.ink,
      fontVariant: ['tabular-nums'],
    },
    modeIconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    metricValueSmall: {
      flexShrink: 1, textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      color: colors.ink,
    },
    stopsScroll: {
      maxHeight: 180,
    },
    stopsContainer: {
      paddingVertical: 4,
    },
    stopBlock: {
      position: 'relative',
    },
    stopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 3,
    },
    stopDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.ink3,
    },
    stopDotAccent: {
      backgroundColor: colors.primaryStrong,
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    stopTime: {
      fontSize: 11,
      fontVariant: ['tabular-nums'],
      color: colors.ink2,
      minWidth: 40,
    },
    stopName: {
      fontSize: 12.5,
      color: colors.ink2,
      flex: 1,
      fontWeight: '500',
    },
    stopNameAccent: {
      color: colors.ink,
      fontWeight: '700',
    },
    legRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: 2.5,
      paddingVertical: 2,
    },
    legLine: {
      width: 1,
      height: 16,
      backgroundColor: colors.line2,
      marginRight: 10,
    },
    legPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.chip,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    legText: {
      fontSize: 9.5,
      color: colors.ink3,
    },
    footerSection: {
      alignItems: 'center',
      paddingTop: 4,
    },
    barcodeWrapper: {
      width: '85%',
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    serialText: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 1.5,
      color: colors.ink2,
      fontVariant: ['tabular-nums'],
      marginBottom: 3,
    },
    sloganText: {
      fontSize: 9.5,
      color: colors.ink3,
      letterSpacing: 0.5,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 16,
      width: '100%',
    },
    closeBtn: {
      flex: 1,
      minHeight: 48, paddingVertical: 8, paddingHorizontal: 4,
      borderRadius: 14,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.line,
      ...shadow.sm,
    },
    closeBtnText: {
      flexShrink: 1, textAlign: 'center',
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink2,
    },
    saveBtn: {
      flex: 1.4,
      minHeight: 48, paddingVertical: 8, paddingHorizontal: 4,
      borderRadius: 14,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderWidth: 1.5,
      borderColor: colors.primarySoft,
      ...shadow.sm,
    },
    saveBtnText: {
      flexShrink: 1, textAlign: 'center',
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.primary,
    },
    shareBtn: {
      flex: 1.4,
      minHeight: 48, paddingVertical: 8, paddingHorizontal: 4,
      borderRadius: 14,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      ...shadow.sm,
    },
    shareBtnText: {
      flexShrink: 1, textAlign: 'center',
      fontSize: 12.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    btnDisabled: {
      opacity: 0.5,
    },
  });
