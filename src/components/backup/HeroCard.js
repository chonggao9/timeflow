// 数据与备份页和「我的」页共用 statusInfo。
import React, { useMemo } from 'react';
import { useWindowDimensions, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { Gradient, Touch } from '../Surface';
import { radius, shadow } from '../../theme';
import { statusInfo, toneColors } from './util';

export default function HeroCard({ state, exporting, onExport }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const info = statusInfo(state, t, lang);
  const tone = toneColors(colors, info.tone);

  const status = (
    <View style={colors.apple ? { flexDirection: 'row', alignItems: 'center', gap: 12 } : [styles.card, shadow.card]}>
      <View style={[styles.iconHolder, { backgroundColor: tone.bg }]}>
        <Ionicons name={info.icon} size={26} color={tone.fg} />
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.title}>{info.title}</Text>
        <Text style={styles.sub}>{info.sub}</Text>
      </View>
    </View>
  );
  if (!colors.apple) return status;
  const cloud = !state.cloudEnabled ? 'dataBackup.cloudOff' : state.uploading ? 'backup_uploading'
    : state.cloud === 'current' ? 'dataBackup.chipCloudOk' : state.cloud === 'failed' ? 'dataBackup.chipCloudFail' : 'backup_cloudPending';
  const cell = { flex: stack ? undefined : 1, minHeight: 48, backgroundColor: colors.surface, borderRadius: radius.md, padding: 9, gap: 6 };
  const value = { fontSize: 13, fontWeight: '700', color: colors.ink };
  return (
    <View style={[colors.panel, { padding: 16, borderRadius: radius.stage, marginBottom: 12, gap: 14 }]}>
      <Gradient stops={colors.wash} diagonal rounded={radius.stage} />
      {status}
      <View style={{ flexDirection: stack ? 'column' : 'row', gap: 8 }}>
        <View style={cell}>
          <Ionicons name="phone-portrait-outline" size={20} color={tone.fg} />
          <Text style={value}>{state.uiStatus === 'ok' ? t('dataBackup.chipLocalOk') : info.title}</Text>
        </View>
        <View style={cell}>
          <Ionicons name="cloud-outline" size={20} color={colors.primary} />
          <Text style={value}>{t('dataBackup.cloudEntry')}</Text>
          <Text style={{ color: colors.ink2, fontSize: 12 }}>{t(cloud)}</Text>
        </View>
        <Touch style={cell} accessibilityRole="button" disabled={exporting} accessibilityState={{ busy: exporting, disabled: exporting }} onPress={onExport}>
          <Ionicons name="grid-outline" size={20} color={colors.primary} />
          <Text style={value}>{t('dataBackup.exportCsvNote')}</Text>
          <Text style={{ color: colors.primary, fontSize: 12 }}>{t(exporting ? 'dataBackup.exporting' : 'dataBackup.exportCsv')}</Text>
        </Touch>
      </View>
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: colors.surface, borderRadius: 20,
    borderWidth: 1, borderColor: colors.line,
    padding: 16, marginBottom: 10,
  },
  iconHolder: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, color: colors.ink2, marginTop: 3, lineHeight: 18 },
});
