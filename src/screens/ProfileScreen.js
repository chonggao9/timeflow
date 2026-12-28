import { IdentityArt, Streak, AppearancePreview } from '../components/ProfileVisuals';
import Page, { usePage } from '../components/Page';
import { Gradient, Touch, Scene } from '../components/Surface';
import { useFocusEffect } from '@react-navigation/native';
import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable, ScrollView, useWindowDimensions,
  StyleSheet,
  Alert,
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
import HabitsScreen from './HabitsScreen';
import InsightsScreen, { TimeReviewScreen } from './InsightsScreen';
import DataBackupScreen from './DataBackupScreen';

function Row({ icon, label, value, onPress, busy = false, announce = false }) {
  const { colors, layout } = useTheme();
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[label, value].filter(Boolean).join(", ")}
      accessibilityLiveRegion={announce ? 'polite' : 'none'}
      disabled={busy} accessibilityState={{ busy, disabled: busy }} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceSecondary }]}>
      <View style={[styles.iconHolder, { backgroundColor: colors.surfaceSecondary }]}>
        <Ionicons name={icon} size={18} color={colors.textSecondary} />
      </View>
      <View style={{ flex: 1, flexDirection: stack ? 'column' : 'row', gap: 4 }}>
        <Text style={[typography.row, { color: colors.textPrimary }, !stack && { flex: 1 }]}>{label}</Text>
        {value != null && <Text style={[styles.rowValue, !stack && { maxWidth: '46%' }]}>{value}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
    </Pressable>
  );
}

const languageKey = key => key.includes('-') ? 'language_' + key.replace('-', '') : 'language.' + key;
const LANG_OPTIONS = [
  { key: 'system', labelKey: 'language.system' },
  ...languages.map(key => ({ key, labelKey: languageKey(key) })),
];

function StatisticsPage({ navigation, onClose }) {
  const page = usePage(true, onClose);
  return (
    <Page page={page} onRequestClose={page.close}>
      <InsightsScreen navigation={navigation} onBack={page.close} />
    </Page>
  );
}

export default function ProfileScreen({ navigation } = {}) {
  const [target, setTarget] = useState(null);
  const destination = target?.name;
  // 同一帧只接收第一个入口，旧窗口的回调不能关闭后来重开的同名窗口。
  const openDestination = name => setTarget(current => current ?? { name });
  const closeDestination = useCallback(() => {
    setTarget(current => current === target ? null : current);
  }, [target]);
  const insightsNavigation = {
    navigate(target) {
      closeDestination();
      navigation.navigate(target);
    },
  };
  const insets = useSafeAreaInsets();
  const { t, lang, isSystem, setLang } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const stackAppearance = width < 360 || fontScale > 1.15;
  const { colors, layout, mode, setTheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors, layout), [colors, layout]);

  const [nickname, setNickname] = useState('');
  const privacy = usePage(destination === 'privacy', closeDestination);
  const setting = useRef(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const savePreference = async (kind, value) => {
    if (setting.current) return;
    setting.current = true;
    setSettingBusy(true);
    try {
      if (kind === 'language') {
        await setLang(value);
        closeDestination();
      } else {
        await setTheme(value);
      }
    } catch {
      Alert.alert(t('common.tip'), t('backup_settingFailed'));
    } finally {
      setting.current = false;
      setSettingBusy(false);
    }
  };

  const [diagRunning, setDiagRunning] = useState(false);

  const [streakDays, setStreakDays] = useState(0);
  const [nicknameDraft, setNicknameDraft] = useState('');

  const showDataBackup = destination === 'backup';
  const overview = useBackupOverview(showDataBackup, nickname, isSystem ? 'system' : lang, mode);

  const profileRequest = useRef(0);
  const saving = useRef(false);
  const [savingNickname, setSavingNickname] = useState(false);
  const [nicknameError, setNicknameError] = useState(false);
  const loadProfile = useCallback(async () => {
    const request = ++profileRequest.current;
    const [p, streak] = await Promise.all([getProfile(), getCheckInStreak()]);
    if (request !== profileRequest.current) return;
    setNickname(p?.nickname || '');
    setStreakDays(streak);
  }, []);
  useFocusEffect(useCallback(() => {
    loadProfile().catch(() => {});
    return () => setTarget(current => current?.name === 'backup' ? current : null);
  }, [loadProfile]));

  const persistNickname = async () => {
    if (saving.current) return;
    saving.current = true;
    setSavingNickname(true);
    setNicknameError(false);
    try {
      const saved = await saveProfile({ nickname: nicknameDraft.trim() });
      profileRequest.current++;
      setNickname(saved.nickname);
      closeDestination();
    } catch {
      setNicknameError(true);
    } finally {
      saving.current = false;
      setSavingNickname(false);
    }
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

  const checking = useRef(false);
  const [updateStatus, setUpdateStatus] = useState(null);
  const handleCheckUpdate = async () => {
    if (checking.current) return;
    checking.current = true;
    setUpdateStatus('profile_checking');
    try {
      const u = await checkForUpdate({ manual: true });
      setUpdateStatus(null);
      if (!u) Alert.alert(t('profile.upToDate'), t('profile.version', { v: version }));
      else Alert.alert(t('update.title'), `${t('update.latest', { l: u.latestVersion })}\n${t('update.downloadHint')}`, [
        { text: t('update.later'), style: 'cancel' },
        { text: t('update.go'), onPress: () => openUpdateUrl(u) },
      ]);
    } catch (error) {
      setUpdateStatus(error.message === 'UPDATE_NETWORK' ? 'profile_networkError' : 'profile_serviceError');
    } finally {
      checking.current = false;
    }
  };

  const languageValue = isSystem ? t('language.system') : t(languageKey(lang));
  const themeValue = t(mode === 'system' ? 'theme.system' : mode === 'dark' ? 'theme.dark' : 'theme.light');

  function shortcut(destination, label) {
    const review = destination === 'review';
    const tint = review ? colors.primaryTint : colors.infoBg;
    return (
      <Touch cardFeedback accessibilityRole="button" accessibilityLabel={label}
        onPress={() => openDestination(destination)}
        style={[styles.shortcut, stackAppearance ? styles.shortcutRow : styles.shortcutTile]}>
        <View importantForAccessibility="no-hide-descendants" style={[styles.shortcutIcon, { backgroundColor: tint }]}>
          {review ? <>
            <Ionicons name="calendar-clear-outline" size={24} color={colors.primary2} style={{ marginRight: 3 }} />
            <View style={[styles.clock, { backgroundColor: tint }]}>
              <Ionicons name="time" size={16} color={colors.primary2} />
            </View>
          </> : <Ionicons name="bar-chart" size={23} color={colors.info} />}
        </View>
        <Text style={[styles.shortcutLabel, stackAppearance && { flex: 1 }]}>{label}</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textSecondary}
          style={stackAppearance ? undefined : styles.shortcutArrow} />
      </Touch>
    );
  }

  return (
    <Scene style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Text style={styles.title}>{t('profile.title')}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {/* 1. 现代个人身份卡片 */}
        <View style={[styles.fancyProfileCard, stackAppearance && { flexDirection: 'column', alignItems: 'flex-start', gap: 10 }]}>
          <Gradient diagonal rounded={24} stops={[colors.primaryTint, colors.card]} />
          <IdentityArt style={styles.avatarFancyWrap}>
            <View style={styles.avatarFancy}>
              <Gradient rounded={18} stops={colors.gradient} />
              <Ionicons name="person" size={27} color={colors.white} />
            </View>
            <View style={styles.badgeStar}>
              <Ionicons name="star" size={10} color={colors.white} />
            </View>
          </IdentityArt>

          <View style={[styles.profileTextWrap, stackAppearance && { flex: 0, width: '100%' }]}>
            <Text style={styles.profileNickname} numberOfLines={undefined}>
              {nickname || t('profile.defaultNickname')}
            </Text>
            <Streak style={styles.streakBadgeText} compact={stackAppearance}
              label={streakDays > 0 ? t('profile.streakDays', { n: streakDays }) : t('profile.streakToday')}>{streakDays}</Streak>
          </View>

          <Touch
            accessibilityRole="button"
            accessibilityLabel={t('profile.nickname')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[styles.editProfileBtn, stackAppearance && { position: 'absolute', right: 16, top: 16 }]}
            onPress={() => {
              setNicknameError(false);
              setNicknameDraft(nickname);
              openDestination('nickname');
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="create-outline" size={17} color={colors.textPrimary} />
          </Touch>
        </View>

        {/* 备份状态卡：整卡进「数据与备份」；按钮原地备份 */}
        <BackupStatusCard
          state={overview.state}
          onPress={() => openDestination('backup')}
          onQuick={overview.start}
        />
        <View style={[styles.shortcuts, stackAppearance && { flexDirection: 'column' }]}>
          {shortcut('statistics', t('tab.insights'))}
          {shortcut('review', t('review_title'))}
        </View>
        <View style={styles.card}>
          <Row icon="repeat-outline" label={t('today_habits')} onPress={() => openDestination('habits')} />
        </View>

        {/* 3. 分组一：通用 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionGeneral')}</Text>
        <View style={styles.card}>
          <Row
            icon="language-outline"
            label={t('profile.language')}
            value={languageValue}
            onPress={() => openDestination('language')}
          />
          <View style={styles.divider} />
          <Row
            icon="color-palette-outline"
            label={t('theme.appearanceSection')}
            value={themeValue}
            onPress={() => openDestination('theme')}
          />
        </View>

        {/* 4. 分组二：打卡 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionCheckin')}</Text>
        <View style={styles.card}>
          <Row
            icon="locate-outline"
            label={t('profile.locationDebug')}
            onPress={() => openDestination('location')}
          />
        </View>

        {/* 5. 分组三：关于 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionAbout')}</Text>
        <View style={styles.card}>
          <Row
            icon="cloud-download-outline"
            label={t('profile.checkUpdate')}
            announce
            value={updateStatus ? t(updateStatus) : version}
            busy={updateStatus === 'profile_checking'}
            onPress={handleCheckUpdate}
          />
          <View style={styles.divider} />
          <Row
            icon="shield-outline"
            label={t('profile.privacy')}
            onPress={() => openDestination('privacy')}
          />
        </View>

        <Text style={styles.footer}>{t('profile.version', { v: version })}</Text>
      </ScrollView>

      {/* 隐私协议 */}
      <Page page={privacy} onRequestClose={privacy.close}>
        <PrivacyAgreement onClose={privacy.close} />
      </Page>

      {/* 语言选择 Modal */}
      <Dialog sheet visible={destination === 'language'} busy={settingBusy} onClose={closeDestination}>
        <Text style={styles.dialogTitle}>{t('profile.languageTitle')}</Text>
        {LANG_OPTIONS.map((opt) => {
          const active = isSystem ? opt.key === 'system' : lang === opt.key;
          return (
            <Touch
              key={opt.key}
              accessibilityRole="radio"
              disabled={settingBusy} accessibilityState={{ checked: active, disabled: settingBusy }}
              accessibilityLabel={t(opt.labelKey)}
              style={[styles.langOption, active && styles.langOptionActive]}
              onPress={() => savePreference('language', opt.key)}
            >
              <Text style={[styles.langOptionText, active && styles.langOptionTextActive]}>
                {t(opt.labelKey)}
              </Text>
              {active && <Ionicons name="checkmark" size={18} color={colors.primaryStrong} />}
            </Touch>
          );
        })}
        <Btn variant="ghost" disabled={settingBusy} label={t('common.cancel')} onPress={closeDestination} />
      </Dialog>

      {/* 外观设置 */}
      <Dialog sheet visible={destination === 'theme'} busy={settingBusy} onClose={closeDestination}>
        <Text style={styles.dialogTitle}>{t('theme.appearanceSection')}</Text>

        <View style={{ flexDirection: stackAppearance ? 'column' : 'row', gap: 8 }}>
          {[
            { key: 'system', labelKey: 'theme.system' },
            { key: 'light', labelKey: 'theme.light' },
            { key: 'dark', labelKey: 'theme.dark' },
          ].map((opt) => {
            const active = mode === opt.key;
            return (
              <Touch
                key={opt.key}
                accessibilityRole="radio"
                disabled={settingBusy} accessibilityState={{ checked: active, disabled: settingBusy }}
                accessibilityLabel={t(opt.labelKey)}
                style={[styles.appearancePill, !stackAppearance && { flex: 1, flexDirection: 'column' }, active && styles.appearancePillActive]}
                onPress={() => savePreference('theme', opt.key)}
                activeOpacity={0.7}
              >
                <AppearancePreview mode={opt.key} />
                {active && <Ionicons name="checkmark-circle" size={16} color={colors.primaryStrong}
                  style={{ position: 'absolute', right: 4, top: 4 }} />}
                <Text style={[styles.appearanceText, active && styles.appearanceTextActive]}>
                  {t(opt.labelKey)}
                </Text>
              </Touch>
            );
          })}
        </View>

        <Btn disabled={settingBusy} label={t('common.done')} onPress={closeDestination} />
      </Dialog>

      {/* 昵称编辑 Modal */}
      <Dialog busy={savingNickname} visible={destination === 'nickname'} onClose={closeDestination}>
        <Text style={styles.dialogTitle}>{t('profile.nickname')}</Text>
        <Field clearable label={t('profile.nickname')}
          editable={!savingNickname}
          value={nicknameDraft}
          onChangeText={setNicknameDraft}
          placeholder={t('profile.nicknamePlaceholder')}
          maxLength={20}
          autoFocus
        />
        {nicknameError && <Text accessibilityLiveRegion="polite" style={{ color: colors.err }}>{t('home.failBody')}</Text>}
        <View style={styles.dialogRow}>
          <Btn variant="ghost" disabled={savingNickname} label={t('common.cancel')} onPress={closeDestination} />
          <Btn loading={savingNickname} label={t('common.save')} onPress={persistNickname} />
        </View>
      </Dialog>

      {/* 位置排查诊断 Modal */}
      <Dialog visible={destination === 'location'} onClose={closeDestination}>
        <Text style={styles.dialogTitle}>{t('profile.locationDebug')}</Text>
        <Text style={styles.dialogSub}>
          {t('profile.locationDebugSub')}
        </Text>
        <View style={styles.dialogRow}>
          <Btn variant="ghost" label={t('common.cancel')} onPress={closeDestination} />
          <Btn label={diagRunning ? t('profile.locationDiagRunning') : t('profile.locationDiag')}
            loading={diagRunning} onPress={() => {
              closeDestination();
              handleLocationDiag();
            }} />
        </View>
      </Dialog>

      {destination === 'habits' && <HabitsScreen navigation={navigation} onClose={closeDestination} />}
      {destination === 'statistics' && <StatisticsPage navigation={insightsNavigation} onClose={closeDestination} />}
      {destination === 'review' && <TimeReviewScreen navigation={insightsNavigation} onBack={closeDestination} />}
      <DataBackupScreen
        overview={overview}
        visible={showDataBackup}
        onReload={loadProfile}
        onClose={() => {
          closeDestination();
          // 恢复/清空/撤销后连续天数可能已变化：返回时重新加载
          loadProfile().catch(() => {});
        }}
      />
    </Scene>
  );
}

const makeStyles = (colors, layout) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: layout.inset + 2, paddingBottom: 10 },
  title: { ...typography.pageTitle, letterSpacing: -0.3, color: colors.textPrimary },
  content: { paddingHorizontal: layout.inset + 2, paddingTop: 2 },

  fancyProfileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 24,
    overflow: 'hidden',
    paddingVertical: 22,
    paddingHorizontal: 18,
    marginBottom: 14,
  },
  avatarFancyWrap: { position: 'relative', marginRight: 14 },
  avatarFancy: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeStar: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: colors.gradient[1],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.primaryTint,
  },
  profileTextWrap: { flex: 1, justifyContent: 'center', gap: 3 },
  profileNickname: { fontSize: 20, fontWeight: '600', letterSpacing: -0.2, color: colors.textPrimary },
  streakBadgeText: { fontSize: 13, fontWeight: '500', color: colors.textPrimary },
  editProfileBtn: {
    width: 36,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 99,
    backgroundColor: colors.card,
  },

  shortcuts: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 10 },
  shortcut: {
    minHeight: 64,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    paddingHorizontal: 16,
    gap: 10,
  },
  shortcutTile: { flex: 1, paddingVertical: 14, alignItems: 'flex-start' },
  shortcutRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  shortcutIcon: {
    width: 40, height: 40, borderRadius: radius.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  clock: {
    position: 'absolute', bottom: 4, right: 3, width: 18, height: 18, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
  },
  shortcutLabel: { ...typography.section, color: colors.textPrimary, maxWidth: '100%' },
  shortcutArrow: { position: 'absolute', right: 14, top: 26 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 2,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  sectionHeader: {
    fontSize: 12.5,
    color: colors.textSecondary,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 6,
  },
  row: { minHeight: 56, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 2 },
  iconHolder: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowValue: { fontSize: 13, color: colors.textSecondary, marginRight: 4, fontWeight: '400' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: 46 },
  footer: { textAlign: 'center', fontSize: 12, color: colors.textSecondary, marginTop: 20, fontWeight: '400' },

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
  appearancePill: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.surfaceSecondary,
  },
  appearancePillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  appearanceText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  appearanceTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
});
