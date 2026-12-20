// 「云端副本」页（全屏 Modal）：测试连接通过才能保存并开启。
// 设计稿要点：每次进入页面重置 tested=false，测试通过前「保存并开启」不可点；
// 应用密码只存 SecureStore，绝不写入备份。
import { Touch } from '../components/Surface';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/LanguageContext';
import { typography } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { useBackupState, updateBackupState } from '../backup/state';
import { getCloudConfig, saveCloudConfig, testConnection } from '../backup/cloud';
import { Btn, Field } from '../components/Controls';

export default function CloudCopyScreen({ visible, onClose, onChanged }) {
  const insets = useSafeAreaInsets();
  const { reduced, colors, modalBounds } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const state = useBackupState();

  const [url, setUrl] = useState('');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [testState, setTestState] = useState('idle'); // idle | testing | ok | fail
  const [busy, setBusy] = useState(false);

  // 表单最新值的镜像：测试请求在飞行途中用户改了输入时，旧结果不得给新内容放行
  const formRef = useRef({ url: '', user: '', pass: '' });
  const setField = (key, value) => {
    formRef.current = { ...formRef.current, [key]: value };
    setTestState('idle');
  };

  // 每次进入页面重置测试状态（设计要求：需重新测试连接才能保存），并回填已保存的配置
  useEffect(() => {
    if (!visible) return;
    setTestState('idle');
    const empty = { url: '', user: '', pass: '' };
    formRef.current = empty;
    setUrl('');
    setUser('');
    setPass('');
    let alive = true;
    getCloudConfig()
      .then((cfg) => {
        if (!alive || formRef.current !== empty) return;
        formRef.current = { url: cfg.url || '', user: cfg.username || '', pass: cfg.password || '' };
        setUrl(formRef.current.url);
        setUser(formRef.current.user);
        setPass(formRef.current.pass);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [visible]);

  const handleTest = async () => {
    if (testState === 'testing') return;
    setTestState('testing');
    const snapshot = formRef.current;
    const res = await testConnection(snapshot.url, snapshot.user, snapshot.pass);
    // 请求期间输入被改过：结果作废，回到未测试态（保存按钮保持不可点）
    if (formRef.current !== snapshot) return;
    setTestState(res.ok ? 'ok' : 'fail');
  };

  const handleSaveOn = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await saveCloudConfig({ url, username: user, password: pass });
      if (onChanged) onChanged('enabled');
      onClose();
    } catch (e) {
      setTestState('saveFailed');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 仅停止同步，保留凭证配置（下次开启仍需重新测试连接）
      await updateBackupState((s) => ({ ...s, cloudEnabled: false, pendingUpload: null }));
      if (onChanged) onChanged('disabled');
      onClose();
    } catch {
      setTestState('disableFailed');
    } finally {
      setBusy(false);
    }
  };

  const canSave = testState === 'ok';

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, modalBounds]}>
        <View style={[styles.nav, { paddingTop: insets.top + 8 }]}>
          <Touch accessibilityRole="button" accessibilityLabel={t('common_back')} onPress={onClose} style={styles.backBtn} activeOpacity={0.6}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </Touch>
          <Text style={styles.navTitle}>{t('cloud.title')}</Text>
          <View style={styles.backBtn} />
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.intro}>{t('backup_transfer')}</Text>

            <Text style={styles.label}>{t('cloud.url')}</Text>
            <Field label={t('cloud.url')}
              value={url}
              onChangeText={(v) => { setUrl(v); setField('url', v); }}
              placeholder={t('cloud.urlPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {/* 非 HTTPS 时如实提示明文传输风险（不阻断：家用 NAS 局域网是合法场景） */}
            {!!url.trim() && /^http:\/\//i.test(url.trim()) && (
              <View style={[styles.testNote, { backgroundColor: colors.warnBg }]}>
                <Text style={{ color: colors.warn, fontSize: 12, fontWeight: '600' }}>{t('cloud.httpWarn')}</Text>
              </View>
            )}

            <Text style={styles.label}>{t('cloud.user')}</Text>
            <Field label={t('cloud.user')}
              value={user}
              onChangeText={(v) => { setUser(v); setField('user', v); }}
              placeholder={t('cloud.userPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>{t('cloud.pass')}</Text>
            <Field label={t('cloud.pass')}
              value={pass}
              onChangeText={(v) => { setPass(v); setField('pass', v); }}
              placeholder={t('cloud.passPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />

            <View style={styles.testRow}>
              <View style={{ flex: 1 }}>
                <Btn
                  variant="ghost"
                  label={testState === 'testing' ? t('cloud.testing') : t('cloud.test')}
                  onPress={handleTest}
                  loading={testState === 'testing'}
                  disabled={!url.trim() || !user.trim() || !pass.trim()}
                />
              </View>
            </View>

            {testState === 'ok' && (
              <View style={[styles.testNote, { backgroundColor: colors.successBg }]}>
                <Text style={{ color: colors.success, fontSize: 12.5, fontWeight: '600' }}>{t('cloud.testOk')}</Text>
              </View>
            )}
            {testState === 'fail' && (
              <View style={[styles.testNote, { backgroundColor: colors.errBg }]}>
                <Text style={{ color: colors.err, fontSize: 12.5, fontWeight: '600' }}>{t('cloud.testFail')}</Text>
              </View>
            )}

            {['disableFailed', 'saveFailed'].includes(testState) && (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.err }}>
                {t(testState === 'disableFailed' ? 'backup_disableFailed' : 'backup_settingFailed')}
              </Text>
            )}
            <View style={styles.saveRow}>
              <Btn label={t('cloud.saveOn')} onPress={handleSaveOn} disabled={!canSave} loading={busy} />
            </View>

            {state.cloudEnabled && (
              <View style={styles.disableRow}>
                <Btn variant="danger" label={t('cloud.disable')} onPress={handleDisable} disabled={busy} />
              </View>
            )}

            <Text style={styles.note}>{t('cloud.note')}</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8 },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flex: 1, textAlign: 'center', ...typography.heading, color: colors.textPrimary },
  content: { paddingHorizontal: 16, paddingTop: 6 },
  intro: { fontSize: 13, lineHeight: 20, color: colors.textSecondary, marginBottom: 14 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary, marginTop: 12, marginBottom: 6 },
  testRow: { flexDirection: 'row', marginTop: 16 },
  testNote: { borderRadius: 12, padding: 11, marginTop: 10 },
  saveRow: { flexDirection: 'row', marginTop: 14 },
  disableRow: { flexDirection: 'row', marginTop: 10 },
  note: { fontSize: 11.5, lineHeight: 17.5, color: colors.textSecondary, marginTop: 20 },
});
