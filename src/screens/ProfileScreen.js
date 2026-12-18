import { Gradient, Touch, Scene } from '../components/Surface';
import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
} from 'react-native';
import { Btn, Dialog, Field } from '../components/Controls';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCheckInStreak } from '../storage/store';
import { getProfile, saveProfile } from '../storage/profile';
import { checkForUpdate, openUpdateUrl } from '../utils/updater';
import { diagnoseLocation } from '../utils/location';
import { languages } from '../i18n/languages';
import { useI18n } from '../i18n/LanguageContext';
import { radius, typography } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import PrivacyAgreement from './PrivacyAgreement';
import { useBackupOverview } from '../backup/useBackupOverview';
import BackupStatusCard from '../components/backup/BackupStatusCard';
import DataBackupScreen from './DataBackupScreen';

function Row({ icon, label, value, onPress }) {
  const { colors, layout } = useTheme();
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const tone = ({
    'color-palette-outline': [colors.violet, colors.violet + '20'],
    'locate-outline': [colors.warn, colors.warnBg],
  })[icon];
  const [iconColor, iconBg] = tone || [colors.primary, colors.primaryTint];

  return (
    <Touch accessibilityRole="button" accessibilityLabel={[label, value].filter(Boolean).join(", ")} style={styles.row} onPress={onPress} activeOpacity={0.6}>
      <View style={[styles.iconHolder, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={16} color={iconColor} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      {value != null && <Text style={styles.rowValue}>{value}</Text>}
      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
    </Touch>
  );
}

const languageKey = key => key.includes('-') ? 'language_' + key.replace('-', '') : 'language.' + key;
const LANG_OPTIONS = [
  { key: 'system', labelKey: 'language.system' },
  ...languages.map(key => ({ key, labelKey: languageKey(key) })),
];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { t, lang, isSystem, setLang } = useI18n();
  const { colors, layout, reduced, mode, setTheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const [nickname, setNickname] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showLang, setShowLang] = useState(false);
  const [showTheme, setShowTheme] = useState(false);

  const [showLocationDebug, setShowLocationDebug] = useState(false);
  const [diagRunning, setDiagRunning] = useState(false);

  const [streakDays, setStreakDays] = useState(0);
  const [showEditNickname, setShowEditNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');

  const [showDataBackup, setShowDataBackup] = useState(false);
  const overview = useBackupOverview(showDataBackup, nickname, lang, mode);

  const loadProfile = useCallback(async () => {
    const [p, streak] = await Promise.all([getProfile(), getCheckInStreak()]);
    setNickname(p?.nickname || '');
    setStreakDays(streak);
  }, []);
  React.useEffect(() => { loadProfile(); }, [loadProfile]);

  const persistNickname = async () => {
    const val = nicknameDraft.trim();
    setNickname(val);
    await saveProfile({ nickname: val });
    setShowEditNickname(false);
  };

  // 定位自检排查
  const handleLocationDiag = async () => {
    if (diagRunning) return;
    setDiagRunning(true);
    try {
      const report = await diagnoseLocation(t);
      Alert.alert(t('profile.locationDiagTitle'), report);
    } catch (e) {
      Alert.alert(t('profile.locationDiagTitle'), String((e && e.message) || '?'));
    } finally {
      setDiagRunning(false);
    }
  };

  const version = Constants?.expoConfig?.version || '1.0.0';

  const handleCheckUpdate = async () => {
    const u = await checkForUpdate();
    if (!u) Alert.alert(t('profile.upToDate'), t('profile.version', { v: version }));
    else Alert.alert(t('update.title'), `${t('update.latest', { l: u.latestVersion })}\n${t('update.downloadHint')}`, [
      { text: t('update.later'), style: 'cancel' },
      { text: t('update.go'), onPress: () => openUpdateUrl(u) },
    ]);
  };

  const languageValue = isSystem ? t('language.system') : t(languageKey(lang));
  const themeValue = t(mode === 'system' ? 'theme.system' : mode === 'dark' ? 'theme.dark' : 'theme.light');

  return (
    <Scene aura={colors.violet} style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>{t('profile.title')}</Text>
        <Text style={styles.subtitle}>{t('profile.subtitle')}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {/* 1. 现代个人身份卡片 */}
        <View style={[styles.fancyProfileCard, colors.panel]}>
          <View style={styles.avatarFancyWrap}>
            <View style={[styles.avatarFancy, { width: 52, height: 52, borderRadius: radius.tile }]}>
              <Gradient diagonal rounded={radius.tile} stops={[colors.blue, colors.violet]} />
              <Ionicons name="person" size={23} color="#FFFFFF" />
            </View>
            <View style={styles.badgeStar}>
              <Text style={styles.badgeStarText}>★</Text>
            </View>
          </View>

          <View style={styles.profileTextWrap}>
            <Text style={styles.profileNickname} numberOfLines={undefined}>
              {nickname || t('profile.defaultNickname')}
            </Text>
            <View style={styles.streakBadge}>
              <Text style={styles.streakBadgeText}>
                {streakDays > 0 ? t('profile.streakDays', { n: streakDays }) : t('profile.streakToday')}
              </Text>
            </View>
          </View>

          <Touch
            accessibilityRole="button"
            accessibilityLabel={t('profile.nickname')}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            style={styles.editProfileBtn}
            onPress={() => {
              setNicknameDraft(nickname);
              setShowEditNickname(true);
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.editProfileBtnText}>{t('profile.editProfile')} ✎</Text>
          </Touch>
        </View>

        {/* 2. 备份状态卡：整卡进「数据与备份」；按钮原地备份 */}
        <BackupStatusCard
          state={overview.state}
          onPress={() => setShowDataBackup(true)}
          onQuick={overview.start}
        />

        {/* 3. 分组一：通用 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionGeneral')}</Text>
        <View style={[styles.card, colors.panel]}>
          <Row
            icon="language-outline"
            label={t('profile.language')}
            value={languageValue}
            onPress={() => setShowLang(true)}
          />
          <View style={styles.divider} />
          <Row
            icon="color-palette-outline"
            label={t('theme.appearanceSection')}
            value={themeValue}
            onPress={() => setShowTheme(true)}
          />
        </View>

        {/* 4. 分组二：打卡 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionCheckin')}</Text>
        <View style={[styles.card, colors.panel]}>
          <Row
            icon="locate-outline"
            label={t('profile.locationDebug')}
            onPress={() => setShowLocationDebug(true)}
          />
        </View>

        {/* 5. 分组三：关于 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionAbout')}</Text>
        <View style={[styles.card, colors.panel]}>
          <Row
            icon="cloud-download-outline"
            label={t('profile.checkUpdate')}
            onPress={handleCheckUpdate}
          />
          <View style={styles.divider} />
          <Row
            icon="shield-outline"
            label={t('profile.privacy')}
            onPress={() => setShowPrivacy(true)}
          />
        </View>

        <Text style={styles.footer}>{t('profile.version', { v: version })}</Text>
      </ScrollView>

      {/* 隐私协议 */}
      <Modal
        visible={showPrivacy}
        animationType={reduced ? 'none' : 'slide'}
        statusBarTranslucent
        onRequestClose={() => setShowPrivacy(false)}
      >
        <PrivacyAgreement onClose={() => setShowPrivacy(false)} />
      </Modal>

      {/* 语言选择 Modal */}
      <Dialog sheet visible={showLang} onClose={() => setShowLang(false)}>
        <Text style={styles.dialogTitle}>{t('profile.languageTitle')}</Text>
        {LANG_OPTIONS.map((opt) => {
          const active = isSystem ? opt.key === 'system' : lang === opt.key;
          return (
            <Touch
              key={opt.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={t(opt.labelKey)}
              style={[styles.langOption, active && styles.langOptionActive]}
              onPress={async () => {
                await setLang(opt.key);
                setShowLang(false);
              }}
            >
              <Text style={[styles.langOptionText, active && styles.langOptionTextActive]}>
                {t(opt.labelKey)}
              </Text>
              {active && <Ionicons name="checkmark" size={18} color={colors.primaryStrong} />}
            </Touch>
          );
        })}
        <Btn variant="ghost" label={t('common.cancel')} onPress={() => setShowLang(false)} />
      </Dialog>

      {/* 外观设置 */}
      <Dialog sheet visible={showTheme} onClose={() => setShowTheme(false)}>
        <Text style={styles.dialogTitle}>{t('theme.appearanceSection')}</Text>

        <View style={styles.appearanceRow}>
          {[
            { key: 'system', icon: 'hardware-chip-outline', labelKey: 'theme.system' },
            { key: 'light', icon: 'sunny-outline', labelKey: 'theme.light' },
            { key: 'dark', icon: 'moon-outline', labelKey: 'theme.dark' },
          ].map((opt) => {
            const active = mode === opt.key;
            return (
              <Touch
                key={opt.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={t(opt.labelKey)}
                style={[styles.appearancePill, active && styles.appearancePillActive]}
                onPress={() => setTheme(opt.key)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={opt.icon}
                  size={15}
                  color={active ? colors.primary : colors.textSecondary}
                />
                <Text style={[styles.appearanceText, active && styles.appearanceTextActive]}>
                  {t(opt.labelKey)}
                </Text>
              </Touch>
            );
          })}
        </View>

        <Btn label={t('common.done')} onPress={() => setShowTheme(false)} />
      </Dialog>

      {/* 昵称编辑 Modal */}
      <Dialog visible={showEditNickname} onClose={() => setShowEditNickname(false)}>
        <Text style={styles.dialogTitle}>{t('profile.nickname')}</Text>
        <Field label={t('profile.nickname')}
          value={nicknameDraft}
          onChangeText={setNicknameDraft}
          placeholder={t('profile.nicknamePlaceholder')}
          maxLength={20}
          autoFocus
        />
        <View style={styles.dialogRow}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={() => setShowEditNickname(false)} />
          <Btn label={t('common.save')} onPress={persistNickname} />
        </View>
      </Dialog>

      {/* 位置排查诊断 Modal */}
      <Dialog visible={showLocationDebug} onClose={() => setShowLocationDebug(false)}>
        <Text style={styles.dialogTitle}>{t('profile.locationDebug')}</Text>
        <Text style={styles.dialogSub}>
          {t('profile.locationDebugSub')}
        </Text>
        <View style={styles.dialogRow}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={() => setShowLocationDebug(false)} />
          <Btn label={diagRunning ? t('profile.locationDiagRunning') : t('profile.locationDiag')}
            loading={diagRunning} onPress={() => {
              setShowLocationDebug(false);
              handleLocationDiag();
            }} />
        </View>
      </Dialog>

      {/* 数据与备份（全屏 Modal，沿用项目挂载惯例） */}
      <DataBackupScreen
        overview={overview}
        visible={showDataBackup}
        onReload={loadProfile}
        onClose={() => {
          setShowDataBackup(false);
          // 恢复/清空/撤销后连续天数可能已变化：返回时重新加载
          loadProfile();
        }}
      />
    </Scene>
  );
}

const makeStyles = (colors, layout) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: layout.inset, paddingBottom: 8 },
  title: { ...typography.pageTitle, color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textSecondary, marginTop: 2, fontWeight: '400' },
  content: { paddingHorizontal: layout.inset, paddingTop: 4 },

  fancyProfileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: layout.inset,
    marginBottom: 14,
  },
  avatarFancyWrap: { position: 'relative', marginRight: 14 },
  avatarFancy: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeStar: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.card,
  },
  badgeStarText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  profileTextWrap: { flex: 1, justifyContent: 'center' },
  profileNickname: { ...typography.heading, color: colors.textPrimary, marginBottom: 4 },
  streakBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryTint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  streakBadgeText: { fontSize: 13, fontWeight: '600', color: colors.primaryStrong },
  editProfileBtn: {
    maxWidth: '40%',
    minHeight: 34, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: colors.surfaceSecondary,
  },
  editProfileBtnText: { textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.textSecondary },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 4,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  sectionHeader: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 8,
    marginLeft: 4,
  },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 4 },
  iconHolder: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { flex: 1, ...typography.row, color: colors.textPrimary },
  rowValue: { maxWidth: '46%', fontSize: 13, color: colors.textSecondary, marginRight: 4, fontWeight: '400' },
  divider: { height: 1, backgroundColor: colors.hairline, marginHorizontal: 6 },
  footer: { textAlign: 'center', fontSize: 12, color: colors.textSecondary, marginTop: 12, fontWeight: '400' },

  dialogTitle: { ...typography.heading, color: colors.textPrimary, textAlign: 'center', marginBottom: 8 },
  dialogSub: { fontSize: 13, color: colors.textSecondary, marginTop: 2, marginBottom: 8, lineHeight: 18 },
  dialogRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  langOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  langOptionActive: { backgroundColor: colors.primaryTint },
  langOptionText: { flexShrink: 1, fontSize: 14, color: colors.textPrimary },
  langOptionTextActive: { color: colors.primaryStrong, fontWeight: '600' },
  appearanceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  appearancePill: {
    flex: 1,
    minHeight: 48, flexWrap: 'wrap',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.divider,
    backgroundColor: colors.card,
  },
  appearancePillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  appearanceText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  appearanceTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
});
