import { Touch } from '../Surface';
import React, { useMemo } from 'react';
import { ActivityIndicator, useWindowDimensions, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { radius } from '../../theme';
import { statusInfo, toneColors } from './util';

export default function BackupStatusCard({ state, onPress, onQuick }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const { colors, reduced } = useTheme();
  const { t, lang } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const info = statusInfo(state, t, lang);
  const tone = toneColors(colors, info.action === 'upload' ? 'err' : info.tone);
  const working = state.running || state.uploading;

  const stacked = stack && (info.action || state.running);
  const pillLabel = state.running ? t('dataBackup.btnBacking') : info.action === 'upload' ? t('backup_retryUpload') : info.action === 'create' ? t('dataBackup.btnCreate')
    : info.action === 'retry' ? t('dataBackup.btnRetry')
    : t('dataBackup.btnQuick');

  return (
    <View style={[styles.card, colors.panel, stacked && { flexDirection: 'column', alignItems: 'stretch' }]}>
      <Touch style={[styles.summary, stacked && { flex: 0 }]} accessibilityRole="button"
        accessibilityLabel={[info.title, info.sub, state.feedback && t(state.feedback)].filter(Boolean).join(', ')} onPress={onPress} activeOpacity={0.75}>
        <View style={[styles.iconHolder, { backgroundColor: working ? colors.primaryTint : tone.bg }]}>
          {working && !reduced
            ? <ActivityIndicator size="small" color={colors.primaryStrong} accessible={false} />
            : <Ionicons name={working ? 'time-outline' : info.action === 'upload' ? 'cloud-offline-outline' : info.icon}
              size={22} color={working ? colors.primaryStrong : tone.fg} />}
        </View>
        <View style={styles.textWrap}>
          <Text style={styles.title}>{info.title}</Text>
          <Text style={styles.sub}>{info.sub}</Text>
          {!!state.feedback && <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>{t(state.feedback)}</Text>}
        </View>
      </Touch>
      {info.action || state.running ? (
        <Touch
          style={[styles.pill, { backgroundColor: tone.bg }, stacked && { maxWidth: '100%', alignItems: 'center' }]}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!state.running, busy: !!state.running }}
          disabled={state.running}
          onPress={onQuick}
          activeOpacity={0.7}
        >
          <Text style={[styles.pillText, { color: tone.fg }]}>{pillLabel}</Text>
        </Touch>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      )}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 0.5, borderColor: colors.hairline,
    paddingVertical: 14, paddingHorizontal: 16, marginBottom: 6,
  },
  summary: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconHolder: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2, lineHeight: 16 },
  feedbackText: { fontSize: 12, color: colors.primaryStrong, marginTop: 2, lineHeight: 16 },
  pill: { minHeight: 44, minWidth: 48, maxWidth: '39%', justifyContent: 'center', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 99 },
  pillText: { textAlign: 'center', fontSize: 12.5, fontWeight: '600' },
});
