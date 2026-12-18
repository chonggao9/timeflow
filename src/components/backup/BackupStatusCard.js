import { Touch } from '../Surface';
import React, { useMemo } from 'react';
import { useWindowDimensions, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { radius } from '../../theme';
import { statusInfo, toneColors } from './util';

export default function BackupStatusCard({ state, onPress, onQuick }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const info = statusInfo(state, t, lang);
  const tone = toneColors(colors, info.tone);

  const stacked = stack && (info.action || state.running);
  const pillLabel = state.running ? t('dataBackup.btnBacking') : info.action === 'upload' ? t('backup_retryUpload') : info.action === 'create' ? t('dataBackup.btnCreate')
    : info.action === 'retry' ? t('dataBackup.btnRetry')
    : t('dataBackup.btnQuick');

  return (
    <View style={[styles.card, colors.panel, stacked && { flexDirection: 'column', alignItems: 'stretch' }]}>
      <Touch style={[styles.summary, stacked && { flex: 0 }]} accessibilityRole="button"
        accessibilityLabel={[info.title, info.sub, state.feedback && t(state.feedback)].filter(Boolean).join(', ')} onPress={onPress} activeOpacity={0.75}>
        <View style={[styles.iconHolder, { backgroundColor: tone.bg }]}>
          <Ionicons name={info.icon} size={22} color={tone.fg} />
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
    borderWidth: 1, borderColor: colors.hairline,
    padding: 14, marginBottom: 12,
  },
  summary: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconHolder: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  sub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },
  feedbackText: { fontSize: 12, color: colors.primaryStrong, marginTop: 2, lineHeight: 16 },
  pill: { minHeight: 48, minWidth: 48, maxWidth: '39%', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 15 },
  pillText: { textAlign: 'center', fontSize: 13, fontWeight: '600' },
});
