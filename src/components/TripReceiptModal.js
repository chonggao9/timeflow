import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  useWindowDimensions,
  StyleSheet,
  ScrollView,
  Share,
  Pressable,
  Alert,
} from 'react-native';
import Svg, { Circle, Path, Line } from 'react-native-svg';
import { Gradient } from './Surface';
import { Btn } from './Controls';
import TouchModal from './TouchModal';
import { captureRef } from 'react-native-view-shot';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { formatTripDuration } from '../utils/stats';
import { buildTripReceipt, buildTripReceiptText } from '../utils/tripReceipt';
import ModeIcon from './ModeIcon';
import { radius, typography } from '../theme';

export default function TripReceiptModal({ visible, trip, onClose }) {
  const { width, height, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const scrollActions = height < 480 * fontScale;
  const { colors, layout } = useTheme();
  const { t, lang, formatDate } = useI18n();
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

  const metrics = [
    [t('receipt.duration'), formatTripDuration(durationSec, lang)],
    [t('insights.viaStops'), t('receipt.stops', { n: stops.length })],
    [t('travel_mode'), mode ? t('mode.' + mode) : '—'],
  ];
  const actions = (
    <View style={{ gap: 8, paddingHorizontal: 4 }}>
      <Btn label={t('receipt.saveLocal')} loading={saving} onPress={handleSaveLocal} />
      <View style={{ flexDirection: stack ? 'column' : 'row', gap: 8 }}>
        <Btn variant="ghost" label={t('receipt.close')} onPress={onClose} />
        <Btn variant="ghost" label={t('receipt.share')} onPress={handleShare} />
      </View>
    </View>
  );
  return (
    <TouchModal visible={visible} transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', paddingHorizontal: layout.inset }}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={{ maxHeight: '85%', width: '100%', maxWidth: 440, alignSelf: 'center', gap: 8 }}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 4 }}>
            <View ref={cardRef} collapsable={false} style={[colors.panel, { borderRadius: radius.ticket, overflow: 'hidden' }]}>
              <View style={{ padding: layout.inset + 2, gap: 10 }}>
                <Gradient stops={colors.wash} diagonal />
                <Text style={{ color: colors.textSecondary, ...typography.label, letterSpacing: 1 }}>{serialNo} · {dateStr}</Text>
                <View style={{ flexDirection: stack ? 'column' : 'row', alignItems: 'center', gap: 8 }}>
                  {[firstName, lastName].map((name, i) => (
                    <React.Fragment key={i}>
                      {i === 1 && <ModeIcon mode={mode} size={20} color={colors.primary} />}
                      <View style={{ maxWidth: '100%', flex: stack ? undefined : 1, alignItems: stack ? 'center' : i ? 'flex-end' : 'flex-start' }}>
                        <Text numberOfLines={1} ellipsizeMode="head" accessibilityLabel={name}
                          style={{ maxWidth: '100%', color: colors.textPrimary, ...typography.heading }}>{name}</Text>
                        <Text style={{ color: colors.textSecondary, fontVariant: ['tabular-nums'] }}>{stops[i ? stops.length - 1 : 0]?.time}</Text>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
                <Svg width="100%" height={38} viewBox="0 0 320 44">
                  <Path d="M18 34 C95 34 110 9 175 18 S250 34 302 10" fill="none" stroke={colors.blue} strokeWidth={3.5} strokeLinecap="round" strokeDasharray="2 7" />
                  <Circle cx={18} cy={34} r={5} fill={colors.blue} />
                  <Circle cx={302} cy={10} r={6} fill={colors.accent} />
                </Svg>
              </View>
              <Svg height={22} width="100%">
                <Line x1={0} y1={11} x2="100%" y2={11} stroke={colors.divider} strokeDasharray="5 4" strokeWidth={1.5} />
                <Circle cx={0} cy={11} r={10} fill={colors.divider} />
                <Circle cx="100%" cy={11} r={10} fill={colors.divider} />
              </Svg>
              <View style={{ flexDirection: stack ? 'column' : 'row', paddingHorizontal: layout.inset + 2, paddingVertical: layout.inset, gap: 10 }}>
                {metrics.map(([title, value]) => <View key={title} style={{ flex: stack ? undefined : 1, gap: 4 }}>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>{title}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary, fontVariant: ['tabular-nums'] }}>{value}</Text>
                </View>)}
              </View>
              <View style={{ paddingHorizontal: layout.inset + 2, gap: 7 }}>
                {stops.map((stop, i) => <Text key={stop.id || i} style={{ fontSize: 13, lineHeight: 19, color: colors.textSecondary, fontVariant: ['tabular-nums'] }}>
                  {stop.time} · {stop.placeName}{stop.mode && ' · ' + t('mode.' + stop.mode)}{stop.legSec != null && ' · ' + formatTripDuration(stop.legSec, lang)}
                </Text>)}
              </View>
              <View style={{ margin: layout.inset + 2, flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                {[45,80,35,95,60,40,85,70,30,90,55,75,50,95,40,65,85,45,75,60,90,35,70,50].map((h,i) =>
                  <View key={i} style={{ flex: 1, height: h * 0.18, backgroundColor: colors.textSecondary, opacity: 0.6, borderRadius: 2 }} />)}
              </View>
            </View>
            {scrollActions && actions}
          </ScrollView>
          {!scrollActions && actions}
        </View>
      </View>
    </TouchModal>
  );
}
