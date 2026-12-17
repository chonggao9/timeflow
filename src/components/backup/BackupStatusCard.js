import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { radius, shadow } from '../../theme';
import { statusInfo, toneColors } from './util';

export default function BackupStatusCard({ state, onPress, onQuick }) {
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const info = statusInfo(state, t, lang);
  const tone = toneColors(colors, info.tone);

  const pillLabel = state.running ? t('dataBackup.btnBacking') : info.action === 'upload' ? t('backup_retryUpload') : info.action === 'create' ? t('dataBackup.btnCreate')
    : info.action === 'retry' ? t('dataBackup.btnRetry')
    : t('dataBackup.btnQuick');

  return (
    <View style={[styles.card, shadow.card]}>
      <TouchableOpacity style={styles.summary} accessibilityRole="button"
        accessibilityLabel={[info.title, info.sub, state.feedback && t(state.feedback)].filter(Boolean).join(', ')} onPress={onPress} activeOpacity={0.75}>
        <View style={[styles.iconHolder, { backgroundColor: tone.bg }]}>
          <Ionicons name={info.icon} size={22} color={tone.fg} />
        </View>
        <View style={styles.textWrap}>
          <Text style={styles.title}>{info.title}</Text>
          <Text style={styles.sub}>{info.sub}</Text>
          {!!state.feedback && <Text accessibilityLiveRegion="polite" style={styles.sub}>{t(state.feedback)}</Text>}
        </View>
      </TouchableOpacity>
      {info.action || state.running ? (
        <TouchableOpacity
          style={[styles.pill, { backgroundColor: tone.bg }]}
          accessibilityRole="button"
          disabled={state.running}
          onPress={onQuick}
          activeOpacity={0.7}
        >
          <Text style={[styles.pillText, { color: tone.fg }]}>{pillLabel}</Text>
        </TouchableOpacity>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.ink3} />
      )}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.surface, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.line,
    padding: 14, marginBottom: 12,
  },
  summary: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconHolder: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 13, color: colors.ink2, marginTop: 2, lineHeight: 17 },
  pill: { minHeight: 48, minWidth: 48, maxWidth: '39%', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 15 },
  pillText: { textAlign: 'center', fontSize: 13, fontWeight: '700' },
});
