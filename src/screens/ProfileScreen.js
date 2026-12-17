import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Modal,
  Linking,
  Platform,
  Animated,
  Easing,
} from 'react-native';
import { Btn, Dialog, Field } from '../components/Controls';
import Svg, { Defs, LinearGradient as SvgGradient, Stop, Rect } from 'react-native-svg';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCheckInStreak } from '../storage/store';
import { getProfile, saveProfile } from '../storage/profile';
import { checkForUpdate, openUpdateUrl } from '../utils/updater';
import { diagnoseLocation } from '../utils/location';
import { languages } from '../i18n/languages';
import { useI18n } from '../i18n/LanguageContext';
import { radius } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import PrivacyAgreement from './PrivacyAgreement';
import { useBackupOverview } from '../backup/useBackupOverview';
import BackupStatusCard from '../components/backup/BackupStatusCard';
import DataBackupScreen from './DataBackupScreen';
import WidgetGuideModal from '../components/WidgetGuideModal';

// 统一列表 Row 项：默认统一暖色调图标风格
function Row({ icon, label, value, onPress, danger, iconColor, iconBg }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const defaultIconColor = colors.ico;
  const defaultIconBg = colors.icoBg;

  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={[label, value].filter(Boolean).join(", ")} style={styles.row} onPress={onPress} activeOpacity={0.6}>
      <View
        style={[
          styles.iconHolder,
          { backgroundColor: danger ? 'rgba(239, 68, 68, 0.12)' : (iconBg || defaultIconBg) },
        ]}
      >
        <Ionicons
          name={icon}
          size={17}
          color={danger ? colors.danger : (iconColor || defaultIconColor)}
        />
      </View>
      <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
      {value != null && <Text style={styles.rowValue}>{value}</Text>}
      {onPress && <Ionicons name="chevron-forward" size={17} color={colors.ink3} />}
    </TouchableOpacity>
  );
}

const languageKey = key => key.includes('-') ? 'language_' + key.replace('-', '') : 'language.' + key;
const LANG_OPTIONS = [
  { key: 'system', labelKey: 'language.system' },
  ...languages.map(key => ({ key, labelKey: languageKey(key) })),
];

const THEME_OPTIONS = [
  { key: 'system', labelKey: 'theme.system' },
  { key: 'light', labelKey: 'theme.light' },
  { key: 'dark', labelKey: 'theme.dark' },
];

export default function ProfileScreen({ route }) {
  const insets = useSafeAreaInsets();
  const { t, lang, isSystem, setLang } = useI18n();
  const { colors, theme, skin, skins, isSystem: themeIsSystem, isDark, setTheme, setSkin } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const skinFadeAnim = useRef(new Animated.Value(1)).current;

  const handleSelectSkin = (skinId) => {
    if (skinId === skin) return;
    skinFadeAnim.setValue(0.6);
    setSkin(skinId);
    Animated.timing(skinFadeAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const [nickname, setNickname] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showLang, setShowLang] = useState(false);
  const [showTheme, setShowTheme] = useState(false);

  const [showLocationDebug, setShowLocationDebug] = useState(false);
  const [showWidgetGuide, setShowWidgetGuide] = useState(false);
  const [diagRunning, setDiagRunning] = useState(false);

  // 处理深链参数：timeflow://widgets → 打开小组件说明页
  React.useEffect(() => {
    if (route?.params?.openWidgets) {
      setShowWidgetGuide(true);
    }
  }, [route?.params?.openWidgets]);

  const [streakDays, setStreakDays] = useState(0);
  const [showEditNickname, setShowEditNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');

  const [showDataBackup, setShowDataBackup] = useState(false);
  const overview = useBackupOverview(showDataBackup, nickname, lang, theme, skin);
  const [backupInitialAction, setBackupInitialAction] = useState(null);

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
  const currentSkinConf = (skins || []).find((s) => s.id === skin);
  const themeValue = `${themeIsSystem ? t('theme.system') : (theme === 'dark' ? t('theme.dark') : t('theme.light'))} · ${currentSkinConf ? t(currentSkinConf.nameKey) : t('theme.skinCoral')}`;

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>{t('profile.title')}</Text>
        <Text style={styles.subtitle}>{t('profile.subtitle')}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {/* 1. 现代个人身份卡片 */}
        <View style={styles.fancyProfileCard}>
          <View style={styles.avatarFancyWrap}>
            <View style={styles.avatarFancy}>
              <Ionicons name="person" size={26} color="#FFFFFF" />
            </View>
            <View style={styles.badgeStar}>
              <Text style={styles.badgeStarText}>★</Text>
            </View>
          </View>

          <View style={styles.profileTextWrap}>
            <Text style={styles.profileNickname} numberOfLines={1}>
              {nickname || t('profile.defaultNickname')}
            </Text>
            <View style={styles.streakBadge}>
              <Text style={styles.streakBadgeText}>
                {streakDays > 0 ? t('profile.streakDays', { n: streakDays }) : t('profile.streakToday')}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('profile.nickname')}
            style={styles.editProfileBtn}
            onPress={() => {
              setNicknameDraft(nickname);
              setShowEditNickname(true);
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.editProfileBtnText}>{t('profile.editProfile')} ✎</Text>
          </TouchableOpacity>
        </View>

        {/* 2. 备份状态卡：整卡进「数据与备份」；pill = 进页并立即备份 */}
        <BackupStatusCard
          state={overview.state}
          onPress={() => { setBackupInitialAction(null); setShowDataBackup(true); }}
          onQuick={() => { setBackupInitialAction('quick'); setShowDataBackup(true); }}
        />

        {/* 3. 分组一：通用 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionGeneral', '通用')}</Text>
        <View style={styles.card}>
          <Row
            icon="language-outline"
            label={t('profile.language')}
            value={languageValue}
            onPress={() => setShowLang(true)}
          />
          <View style={styles.divider} />
          <Row
            icon="color-palette-outline"
            label={t('profile.theme')}
            value={themeValue}
            onPress={() => setShowTheme(true)}
          />
        </View>

        {/* 4. 分组二：打卡 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionCheckin', '打卡')}</Text>
        <View style={styles.card}>
          <Row
            icon="shapes-outline"
            label={t('profile.sectionWidget')}
            value={t('profile.widgetGuideAction')}
            onPress={() => setShowWidgetGuide(true)}
          />
          <View style={styles.divider} />
          <Row
            icon="locate-outline"
            label={t('profile.locationDebug')}
            onPress={() => setShowLocationDebug(true)}
          />
        </View>

        {/* 5. 分组三：关于 */}
        <Text style={styles.sectionHeader}>{t('profile.sectionAbout')}</Text>
        <View style={styles.card}>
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
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setShowPrivacy(false)}
      >
        <PrivacyAgreement onClose={() => setShowPrivacy(false)} />
      </Modal>

      {/* 语言选择 Modal */}
      <Dialog visible={showLang} onClose={() => setShowLang(false)}>
        <Text style={styles.dialogTitle}>{t('profile.languageTitle')}</Text>
        {LANG_OPTIONS.map((opt) => {
          const active = isSystem ? opt.key === 'system' : lang === opt.key;
          return (
            <TouchableOpacity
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
            </TouchableOpacity>
          );
        })}
        <Btn variant="ghost" label={t('common.cancel')} onPress={() => setShowLang(false)} />
      </Dialog>

      {/* 主题与皮肤设置 Modal */}
      <Dialog visible={showTheme} onClose={() => setShowTheme(false)}>
        <Text style={styles.dialogTitle}>{t('profile.themeTitle')}</Text>

        {/* 1. 外观模式 */}
        <Text style={styles.themeSectionTitle}>{t('theme.appearanceSection')}</Text>
        <View style={styles.appearanceRow}>
          {[
            { key: 'system', icon: 'hardware-chip-outline', labelKey: 'theme.system' },
            { key: 'light', icon: 'sunny-outline', labelKey: 'theme.light' },
            { key: 'dark', icon: 'moon-outline', labelKey: 'theme.dark' },
          ].map((opt) => {
            const active = themeIsSystem ? opt.key === 'system' : (!themeIsSystem && theme === opt.key);
            return (
              <TouchableOpacity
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
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 2. 色彩皮肤（横向 3 张迷你首页预览卡） */}
        <Text style={styles.themeSectionTitle}>{t('theme.skinSection')}</Text>
        <Animated.View style={[styles.skinsRow, { opacity: skinFadeAnim }]}>
          {(skins || []).map((s) => {
            const active = skin === s.id;
            const sTokens = isDark ? s.dark : s.light;
            return (
              <TouchableOpacity
                key={s.id}
                accessibilityLabel={t(s.nameKey)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[
                  styles.skinCard,
                  active && styles.skinCardActive,
                ]}
                onPress={() => handleSelectSkin(s.id)}
                activeOpacity={0.8}
              >
                {/* 迷你首页预览视口 */}
                <View style={[styles.miniScreen, { backgroundColor: sTokens.background, borderColor: sTokens.divider }]}>
                  {/* 迷你卡片 */}
                  <View style={[styles.miniCard, { backgroundColor: sTokens.card, borderColor: sTokens.divider }]}>
                    <View style={[styles.miniAccentDot, { backgroundColor: sTokens.accent }]} />
                    <View style={[styles.miniCardLine, { backgroundColor: sTokens.textSecondary, opacity: 0.35 }]} />
                  </View>
                  {/* 迷你打卡渐变按钮 */}
                  <View style={[styles.miniButton, { backgroundColor: sTokens.primary }]}>
                    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                      <Defs>
                        <SvgGradient id={`miniGrad-${s.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop offset="0%" stopColor={sTokens.primary} />
                          <Stop offset="100%" stopColor={sTokens.primary2 || sTokens.primary} />
                        </SvgGradient>
                      </Defs>
                      <Rect x="0" y="0" width="100%" height="100%" rx={4} ry={4} fill={`url(#miniGrad-${s.id})`} />
                    </Svg>
                    <View style={[styles.miniBtnInnerDot, { backgroundColor: sTokens.onPrimary || '#FFF' }]} />
                  </View>
                </View>

                {/* 下方标题与选中状态 */}
                <View style={styles.skinBottomRow}>
                  <Text style={[styles.skinName, active && styles.skinNameActive]}>
                    {t(s.nameKey)}
                  </Text>
                  {active && (
                    <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </Animated.View>

        <Btn label={t('common.done')} onPress={() => setShowTheme(false)} />
      </Dialog>

      {/* 桌面小组件指南 Modal */}
      <WidgetGuideModal visible={showWidgetGuide} onClose={() => setShowWidgetGuide(false)} />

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
        initialAction={backupInitialAction}
        onClose={() => {
          setShowDataBackup(false);
          // 恢复/清空/撤销后连续天数可能已变化：返回时重新加载
          loadProfile();
        }}
      />
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  title: { fontSize: 26, fontWeight: '700', color: colors.ink },
  subtitle: { fontSize: 13, color: colors.ink3, marginTop: 2, fontWeight: '500' },
  content: { paddingHorizontal: 16, paddingTop: 4 },

  fancyProfileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.line,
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
    borderColor: colors.surface,
  },
  badgeStarText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  profileTextWrap: { flex: 1, justifyContent: 'center' },
  profileNickname: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  streakBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  streakBadgeText: { fontSize: 13, fontWeight: '600', color: colors.primaryStrong },
  editProfileBtn: {
    maxWidth: '40%',
    minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.chip,
  },
  editProfileBtnText: { textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.ink2 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: 4,
    paddingHorizontal: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.line,
  },
  sectionHeader: {
    fontSize: 13,
    color: colors.ink2,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 8,
    marginLeft: 4,
  },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 4 },
  iconHolder: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { flex: 1, fontSize: 15, color: colors.ink, fontWeight: '600' },
  rowValue: { maxWidth: '46%', fontSize: 13, color: colors.ink3, marginRight: 4, fontWeight: '500' },
  divider: { height: 1, backgroundColor: colors.line, marginHorizontal: 6 },
  footer: { textAlign: 'center', fontSize: 12, color: colors.ink3, marginTop: 12, fontWeight: '500' },

  dialogTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, textAlign: 'center', marginBottom: 8 },
  dialogSub: { fontSize: 13, color: colors.ink3, marginTop: 2, marginBottom: 8, lineHeight: 18 },
  dialogRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  langOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  langOptionActive: { backgroundColor: colors.primarySofter },
  langOptionText: { flexShrink: 1, fontSize: 15, color: colors.ink },
  langOptionTextActive: { color: colors.primaryStrong, fontWeight: '700' },

  themeSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 12,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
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
    fontWeight: '700',
  },
  skinsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  skinCard: {
    flex: 1,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.divider,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  skinCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  miniScreen: {
    width: '100%',
    height: 72,
    borderRadius: 9,
    borderWidth: 1,
    padding: 6,
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  miniCard: {
    width: '100%',
    height: 22,
    borderRadius: 5,
    borderWidth: 0.5,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniAccentDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  miniCardLine: {
    flex: 1,
    height: 3,
    borderRadius: 1.5,
  },
  miniButton: {
    width: '100%',
    height: 16,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  miniBtnInnerDot: {
    width: 6,
    height: 2,
    borderRadius: 1,
  },
  skinBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    gap: 3,
  },
  skinName: {
    textAlign: 'center', flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  skinNameActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});
