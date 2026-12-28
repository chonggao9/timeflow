// 恢复弹层（3 步）：选方式（replace 默认 / merge）→ 执行中 → 完成（可撤销）。
// source: { pkg, fromFile } —— pkg 必须已通过 validatePackage。
import { Touch } from '../Surface';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { extractCounts } from '../../backup/format';
import { PROFILE_KEY, LANG_KEY, THEME_KEY, TRANSPORT_MODE_KEY, SKIN_KEY } from '../../storage/preferenceKeys';
import { previewRestore, restoreFromPackage, undoRestore } from '../../backup/restore';
import { Btn, Dialog } from '../Controls';
import { CountTiles, SafeNote, SheetTitle } from './Buttons';

export default function RestoreSheet({ visible, source, onReleaseSource, onClose, onUndoToast, onFinished }) {
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const submitting = useRef(false);
  const [step, setStep] = useState('choose'); // choose | running | done | error
  const [mode, setMode] = useState('replace');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const preview = loaded?.source === source && loaded?.attempt === attempt ? loaded?.preview : null;
  const failed = loaded?.source === source && loaded?.attempt === attempt && loaded?.failed;
  const [result, setResult] = useState(null);
  const [errMsg, setErrMsg] = useState('');
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    setLoaded(null);
    if (!visible || !source?.pkg) return;
    let active = true;
    if (!attempt) setErrMsg('');
    setStep('choose');
    if (!attempt) setMode('replace');
    setResult(null);
    previewRestore(source.pkg, () => active).then(value => {
      if (active) setLoaded({ source, attempt, preview: value });
    }).catch(() => {
      if (active) setLoaded({ source, attempt, failed: true });
    });
    return () => { active = false; };
  }, [visible, source, attempt]);

  const pkg = source?.pkg;
  if (!pkg && step === 'choose') return null;
  const close = () => { if (!submitting.current) onClose(); };

  const startRestore = async () => {
    if (!preview || step !== 'choose' || submitting.current) return;
    submitting.current = true;
    setErrMsg('');
    setStep('running');
    const res = await restoreFromPackage(pkg, mode, preview, source.name);
    submitting.current = false;
    if (res.code === 'BUSY') {
      setErrMsg(t('restore.busy'));
      setStep('choose');
      return;
    }
    if (res.code === 'CONFLICT') {
      setErrMsg(t('backup_conflict'));
      setAttempt(n => n + 1);
      return;
    }
    // 完成和错误页只用结果。撤销按安全副本名称和指纹重新读取。
    setLoaded(null);
    onReleaseSource(source);
    if (res.ok) {
      setResult(res);
      setStep('done');
      onFinished?.();
    } else {
      if (res.committed) onFinished?.();
      setErrMsg(errorLabel(res));
      setStep('error');
    }
  };

  const errorLabel = res => {
    if (res.code === 'PREF_FAIL') return t('backup_prefsFailed');
    if (res.code === 'CONFLICT' || res.code === 'SAFE_GONE') return t('backup_conflict');
    return t(['SAFE_FAIL', 'WRITE_FAIL', 'NO_SPACE'].includes(res.code) ? 'restore.failSafe' : 'restore.failRestore');
  };

  const handleUndo = async () => {
    if (submitting.current || !result?.safeName) return;
    submitting.current = true;
    setErrMsg('');
    setUndoing(true);
    const res = await undoRestore(result.safeName, result.safeFingerprint);
    submitting.current = false;
    setUndoing(false);
    if (res.code === 'BUSY') {
      setErrMsg(t('restore.busy'));
      return;
    }
    if (res.ok) {
      onUndoToast?.(res.warning);
      onFinished?.();
      onClose();
    } else {
      if (res.committed) onFinished?.();
      setErrMsg(errorLabel(res));
      setStep('error');
    }
  };

  const replaceBody = preview && preview.replaceOverwritten > 0
    ? t('restore.modeReplaceBody', { n: preview.replaceOverwritten })
    : t('restore.modeReplaceBodyNone');
  const mergeBody = preview && preview.mergeAdded > 0
    ? t('restore.modeMergeBody', { n: preview.mergeAdded })
    : t('restore.modeMergeBodyNone');

  const changedPrefs = [
    [PROFILE_KEY, 'profile.nickname'], [LANG_KEY, 'profile.language'], [THEME_KEY, 'theme.appearanceSection'],
    [TRANSPORT_MODE_KEY, 'travel_mode'], [SKIN_KEY, 'backup_legacySkin'],
  ].filter(([key]) => Object.hasOwn(pkg?.data.prefs || {}, key) && pkg.data.prefs[key] !== preview?.prefs?.[key])
    .map(([, label]) => t(label));

  const Option = ({ value, title, body }) => {
    const active = mode === value;
    return (
      <Touch
        style={[styles.option, { backgroundColor: active ? colors.primaryTint : colors.surfaceSecondary, borderColor: active ? colors.primary : 'transparent' }]}
        accessibilityRole="radio" accessibilityState={{ checked: active }}
        onPress={() => setMode(value)}
        activeOpacity={0.8}
      >
        <View style={[styles.radio, { borderColor: active ? colors.primary : colors.textSecondary }]}>
          {active && <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />}
        </View>
        <View style={styles.optionText}>
          <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.optionBody, { color: colors.textSecondary }]}>{body}</Text>
        </View>
      </Touch>
    );
  };

  return (
    <Dialog sheet visible={visible} busy={step === 'running' || undoing} onClose={close}>
      {step === 'choose' && (
        <>
          <SheetTitle
            title={t('restore.title')}
            sub={[t(source.fromFile ? 'restore.sourceFile' : 'restore.sourceLocal'),
              pkg.createdAt && new Date(pkg.createdAt).toLocaleString(lang)].filter(Boolean).join(' · ')}
          />
          <CountTiles counts={extractCounts(pkg.data)} />
          {!!errMsg && <Text accessibilityLiveRegion="polite" style={{ color: colors.warn }}>{errMsg}</Text>}
          {!preview ? failed
            ? <Btn label={t('dataBackup.btnRetry')} onPress={() => setAttempt(n => n + 1)} />
            : <ActivityIndicator color={colors.primary} />
          : <>
          <View style={styles.options}>
            <Option value="replace" title={t('restore.modeReplaceTitle')} body={replaceBody} />
            <Option value="merge" title={t('restore.modeMergeTitle')} body={mergeBody} />
          </View>
          {pkg.v < 3 && preview?.tables?.plans?.removed > 0 && <SafeNote text={t('today_legacy')} />}
          {pkg.v === 1 && <SafeNote text={t('route_legacy')} />}
          {Object.entries(preview.tables).map(([table, impact]) => (
            <Text style={{ color: colors.textSecondary, fontSize: 13 }} key={table}>
              {t('backup_impact', { name: table === 'records' ? t('dataBackup.tileRecords')
                : table === 'plans' ? t('today_data') : table === 'routes' ? t('route_title') : table === 'trips' ? t('dataBackup.tileTrips') : t('dataBackup.tileFocus'),
              add: impact.added, remove: mode === 'merge' ? 0 : impact.removed, same: impact.shared })}
            </Text>
          ))}
          <SafeNote text={t(mode === 'merge' ? 'backup_merge' : 'backup_replace')} />
          {mode === 'replace' && changedPrefs.length > 0 && (
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              {t('backup_changedPrefs', { names: changedPrefs.join(' · ') })}
            </Text>
          )}
          <SafeNote text={t('restore.safeNote')} />
          </>}
          <View style={styles.row}>
            <Btn variant="ghost" label={t('common.cancel')} onPress={close} />
            <Btn label={t(mode === 'merge' ? 'restore.confirmMerge' : 'restore.confirmReplace')} disabled={!preview} onPress={startRestore} />
          </View>
        </>
      )}

      {step === 'running' && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.centerTitle, { color: colors.textPrimary }]}>{t('restore.running')}</Text>
          <Text style={[styles.centerSub, { color: colors.textSecondary }]}>{t('restore.runningSub')}</Text>
        </View>
      )}

      {step === 'done' && (
        <View>
          <View style={styles.center}>
            <View style={[styles.doneIcon, { backgroundColor: colors.successBg }]}>
              <Ionicons name="checkmark" size={40} color={colors.success} />
            </View>
            <Text style={[styles.centerTitle, { color: colors.textPrimary }]}>{t('restore.doneTitle')}</Text>
            {result?.warning && <Text style={{ color: colors.warn }}>{t('backup_stateFailed')}</Text>}
            <Text style={[styles.centerSub, { color: colors.textSecondary }]}>{t('restore.doneBody')}</Text>
            {!!errMsg && <Text accessibilityLiveRegion="polite" style={{ color: colors.warn }}>{errMsg}</Text>}
          </View>
          {result?.newCounts && <>
            <Text style={[styles.centerSub, { color: colors.textSecondary }]}>{t('restore.currentTotals')}</Text>
            <CountTiles counts={result.newCounts} />
          </>}
          <View style={styles.row}>
            <Btn variant="ghost" label={t('restore.undo')} onPress={handleUndo} loading={undoing} />
            <Btn label={t('common.done')} disabled={undoing} onPress={close} />
          </View>
        </View>
      )}

      {step === 'error' && (
        <View>
          <View style={styles.center}>
            <View style={[styles.doneIcon, { backgroundColor: colors.errBg }]}>
              <Ionicons name="alert-circle" size={36} color={colors.err} />
            </View>
            <Text style={[styles.centerSub, { color: colors.textSecondary, textAlign: 'center' }]}>{errMsg}</Text>
          </View>
          <View style={styles.row}>
            <Btn label={t('common.done')} onPress={onClose} />
          </View>
        </View>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  options: { gap: 10, marginTop: 14, marginBottom: 12 },
  option: { flexDirection: 'row', gap: 11, borderRadius: 15, padding: 13, borderWidth: 1 },
  radio: { width: 19, height: 19, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 9, height: 9, borderRadius: 5 },
  optionText: { flex: 1, minWidth: 0 },
  optionTitle: { fontSize: 14, fontWeight: '600' },
  optionBody: { fontSize: 13, lineHeight: 17, marginTop: 3 },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  center: { alignItems: 'center', paddingVertical: 26, gap: 6 },
  centerTitle: { fontSize: 16, fontWeight: '600', marginTop: 6 },
  centerSub: { fontSize: 13, lineHeight: 19 },
  doneIcon: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
