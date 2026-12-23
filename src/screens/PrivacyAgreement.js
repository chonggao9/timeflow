import React, { useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';

export default function PrivacyAgreement({ onClose }) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.screen}>
      <View style={[styles.nav, { paddingTop: insets.top }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common_back')} style={styles.back} onPress={onClose}>
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>{t('privacy_title')}</Text>
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>{t('privacy_h1')}</Text>
        <Text style={styles.date}>{t('privacy_date')}</Text>
        <Text style={styles.p}>{t('privacy_intro')}</Text>
        {Array.from({ length: 9 }, (_, i) => (
          <View key={i} style={styles.block}>
            <Text style={styles.h2}>{t(`privacy_heading${i + 1}`)}</Text>
            <Text style={styles.pBody}>{t(`privacy_body${i + 1}`)}</Text>
            {i === 2 && <Text style={styles.pBody}>{t('route_backup')}</Text>}
            {i === 5 && <Text style={styles.pBody}>{t('route_keep')}</Text>}
          </View>
        ))}
        <Text style={styles.footer}>{t('privacy_footer')}</Text>
      </ScrollView>
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  nav: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingBottom: 10,
  },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flexShrink: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  content: { padding: 16, paddingBottom: 48 },
  h1: { fontSize: 22, fontWeight: '600', color: colors.textPrimary },
  date: { fontSize: 13, color: colors.textSecondary, marginTop: 4, marginBottom: 12 },
  p: { fontSize: 14, color: colors.textSecondary, lineHeight: 22, marginBottom: 4 },
  block: { marginTop: 22 },
  h2: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 8 },
  pBody: { fontSize: 14, color: colors.textSecondary, lineHeight: 23 },
  footer: { marginTop: 32, fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
});
