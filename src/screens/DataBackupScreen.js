import Page, { usePage } from '../components/Page';
import { Touch } from '../components/Surface';
import React, { useMemo, useRef, useState } from 'react';
import {
  Alert, ScrollView, StyleSheet, Switch, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { useI18n } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { radius, typography } from '../theme';
import * as FileSystem from 'expo-file-system';
import { readPackage, readPackageFromUri, writeCacheFile } from '../backup/files';
import { computeBackupFingerprint } from '../backup/hash';
import { formatStamp } from '../backup/format';
import { planPrune } from '../backup/plan';
import { collectData } from '../backup/backup';
import { buildCsv } from '../backup/csv';
import { updateBackupState } from '../backup/state';
import { syncHabitReminders } from '../services/habitReminders';
import { scheduleTripReminder } from '../services/tripNotifications';
import { useRestoreRefresh } from './home/HomeData';
import { clearWithBackup, dismissRestoreUndo, undoRestore } from '../backup/restore';
import { Btn } from '../components/Controls';
import HeroCard from '../components/backup/HeroCard';
import VersionList from '../components/backup/VersionList';
import VersionDetailSheet from '../components/backup/VersionDetailSheet';
import RestoreSheet from '../components/backup/RestoreSheet';
import ImportSheet from '../components/backup/ImportSheet';
import ClearConfirmModal from '../components/backup/ClearConfirmModal';
import { useToast } from '../components/Feedback';
import { formatTime } from '../components/backup/util';
import CloudCopyScreen from './CloudCopyScreen';

export default function DataBackupScreen({ overview, visible, onReload, onClose }) {
  const insets = useSafeAreaInsets();
  const page = usePage(visible, onClose);
  const { colors, reloadTheme, modalBounds } = useTheme();
  const { t, lang, reloadLanguage } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { state, versions, counts, refresh, start, versionAt } = overview;
  const { show, node: toastNode } = useToast();

  const [history, setHistory] = useState(false);
  const [more, setMore] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const sharing = useRef(false);
  const picking = useRef(0);
  const [clearPreview, setClearPreview] = useState(null);
  const [detailVer, setDetailVer] = useState(null);
  const [restoreSrc, setRestoreSrc] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [reading, setReading] = useState(false);
  const [importPicked, setImportPicked] = useState(null);
  const [importInvalid, setImportInvalid] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const clearing = useRef(false);
  const [showCloud, setShowCloud] = useState(false);

  const prune = useMemo(() => planPrune(versions), [versions]);
  const starName = prune.starName;

  const reloadMode = useRestoreRefresh(visible && !!restoreSrc);
  const refreshAfterChange = async () => {
    syncHabitReminders(t);
    scheduleTripReminder(t('notification.tripReminderTitle'), t('notification.tripReminderBody'));
    try {
      await Promise.all([onReload(), reloadMode(), reloadLanguage(), reloadTheme()]);
      setRefreshFailed(false);
    } catch {
      setRefreshFailed(true);
    } finally {
      refresh();
    }
  };

  const handleClearConfirm = async () => {
    if (clearing.current || !clearPreview) return;
    clearing.current = true;
    setClearBusy(true);
    const result = await clearWithBackup(clearPreview.revision);
    clearing.current = false;
    setClearBusy(false);
    setClearPreview(null);
    if (!result.ok) {
      if (result.code === 'BUSY') { show(t('restore.busy'), 'warning'); return; }
      if (result.code === 'CONFLICT') { show(t('backup_conflict'), 'warning'); refresh(); return; }
      const clearFailed = result.code === 'RESTORE_FAIL';
      show(t(clearFailed ? 'clear.failWrite' : 'clear.failSafe'), 'error');
      if (clearFailed) refresh().catch(() => {});
      return;
    }
    const message = t(result.warning ? 'backup_clearStateFailed' : 'clear.toast');
    if (result.safeName) {
      Alert.alert(message, t('clear.safeNote'), [
        { text: t('common.done'), onPress: dismissRestoreUndo },
        { text: t('common.undo'), onPress: async () => {
          const res = await undoRestore(result.safeName, result.safeFingerprint);
          dismissRestoreUndo();
          show(t(res.ok ? (res.warning ? 'backup_undoCleanupFailed' : 'restore.undoToast') : 'backup_conflict'), res.ok && !res.warning ? 'success' : 'warning');
          refreshAfterChange();
        } },
      ]);
    } else show(message, result.warning ? 'warning' : 'success');
    refreshAfterChange();
  };

  const handleToggleAuto = async val => {
    try {
      await updateBackupState({ autoEnabled: val });
      show(t(val ? 'dataBackup.toastAutoOn' : 'dataBackup.toastAutoOff'), 'success');
    } catch {
      show(t('backup_settingFailed'), 'error');
    }
  };

  const shareVersion = async (version, selected) => {
    if (sharing.current) return;
    sharing.current = true;
    try {
      const pkg = selected || await readPackage(version.name);
      if (!pkg || (!selected && computeBackupFingerprint(pkg) !== state.lastFingerprint)) {
        show(t('backup_conflict'), 'warning');
        refresh();
        return;
      }
      if (pkg.v >= 2 && !await new Promise(resolve => Alert.alert(t('dataBackup.saveFile'), t('route_backup') + ' ' + t('today_backup'), [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('common.confirm'), onPress: () => resolve(true) },
      ]))) return;
      const at = Date.now();
      const time = Date.parse(pkg.createdAt);
      const uri = await writeCacheFile(version.name, JSON.stringify(pkg));
      await Sharing.shareAsync(uri, { mimeType: 'application/json',
        dialogTitle: t('backup_exportAt', { time: formatTime(time, lang) }) });
      await updateBackupState({ lastShare: { at, versionAt: time } }).catch(() => {});
      show(t('save.toast'));
    } catch {
      show(t('dataBackup.shareFail'), 'error');
    } finally {
      sharing.current = false;
    }
  };

  // 从文件导入：选 .json → 校验（无效文件行内红字提示，可重选）
  const handlePickFile = async () => {
    if (reading) return;
    setReading(true);
    const id = ++picking.current;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        // 各文件管理器对 .json 的 MIME 上报不一致（常见 octet-stream），
        // 故不收紧过滤，由 validatePackage 严格把关
        type: '*/*',
        copyToCacheDirectory: true,
      });
      const asset = res?.assets?.[0];
      if (!asset || id !== picking.current) return;
      const info = await FileSystem.getInfoAsync(asset.uri);
      if (!info.exists || info.isDirectory || !info.size) throw new Error('Empty file');
      if (info.size >= 10 * 1024 * 1024) {
        const proceed = await new Promise(resolve => Alert.alert(t('import.title'),
          t('backup_largeFile', { size: Math.ceil(info.size / 1048576) }), [
            { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
            { text: t('import.cont'), onPress: () => resolve(true) },
          ]));
        if (!proceed) return;
      }
      if (id !== picking.current) return;
      const pkg = await readPackageFromUri(asset.uri);
      if (id !== picking.current) return;
      if (!pkg) {
        setImportPicked(null);
        setImportInvalid(true);
        return;
      }
      setImportPicked({ pkg, name: asset.name || 'backup.json', size: info.size });
      setImportInvalid(false);
    } catch (e) {
      if (id !== picking.current) return;
      setImportPicked(null);
      setImportInvalid(true);
    } finally {
      if (id === picking.current) setReading(false);
    }
  };

  // 导出为表格（真 CSV，UTF-8 BOM 保证 Excel 中文不乱码；文件名与备份共用时间戳口径）
  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await collectData();
      const now = new Date();
      const csv = buildCsv(data, { lang, now });
      const uri = await writeCacheFile(`timeflow-export-${formatStamp(now)}.csv`, `﻿${csv}`);
      await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: t('dataBackup.exportCsv') });
    } catch (e) {
      show(t('dataBackup.exportFail'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const ui = state.uiStatus;
  const latest = versions.find(v => v.name === state.lastName);
  const mainLabel = state.running ? t('dataBackup.btnBacking') : state.retryUpload ? t('backup_retryUpload')
    : ui === 'empty' ? t('dataBackup.btnFirst') : ui === 'failed' ? t('dataBackup.btnRetry') : t('dataBackup.btnQuick');

  return (
    <Page page={page} onRequestClose={page.close}>
      <View style={[styles.screen, modalBounds]}>
        {/* 导航行 */}
        <View style={[styles.nav, { paddingTop: insets.top + 8 }]}>
          <Touch accessibilityRole="button" accessibilityLabel={t('common_back')} onPress={page.close} style={styles.backBtn} activeOpacity={0.6}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </Touch>
          <Text style={styles.navTitle}>{t('dataBackup.navTitle')}</Text>
          <View style={styles.backBtn} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
        >
          <HeroCard state={state} exporting={exporting} onExport={handleExportCsv} />
          <Text style={styles.copyNote}>{t('route_backup') + ' ' + t('today_backup')}</Text>
          {!!state.feedback && <Text accessibilityLiveRegion="polite" style={styles.copyNote}>{t(state.feedback)}</Text>}
          {refreshFailed && (
            <GroupRow icon="refresh" label={t('backup_refresh')} note={t('backup_refreshFailed')} onPress={refreshAfterChange} last />
          )}
          {ui !== 'checking' && !state.uploading && ((
            <View style={{ marginBottom: 12 }}><Btn label={mainLabel} loading={state.running} onPress={start} /></View>
          ))}
          <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.hairline }]}>
            {counts && latest && !!versionAt && (
              <GroupRow icon="share-social-outline" label={t('dataBackup.saveFile')}
                note={t('backup_exportAt', { time: formatTime(versionAt, lang) })} onPress={() => shareVersion(latest)} />
            )}
            <GroupRow icon="download-outline" label={t('dataBackup.importFile')} note={t('backup_transfer')}
              onPress={() => { setImportPicked(null); setImportInvalid(false); setShowImport(true); }} last />
          </View>
          {!!state.lastShare && <Text style={styles.copyNote}>{t('backup_shareOpened', {
            time: formatTime(state.lastShare.at, lang), version: formatTime(state.lastShare.versionAt, lang),
          })}</Text>}
          <GroupRow icon="time-outline" label={t('dataBackup.versionsTitle')} expanded={history}
            onPress={() => setHistory(!history)} last />
          {history && (counts ? <VersionList versions={versions} onPress={setDetailVer}
            starName={starName} overManualSafe={prune.overManualSafe} />
            : <Text style={styles.copyNote}>{t(ui === 'checking' ? 'backup_checking' : 'backup_unknown')}</Text>)}

          {/* 设置 */}
          <Text style={styles.sectionHeader}>{t('dataBackup.settingsTitle')}</Text>
          <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.hairline }]}>
            <View style={styles.switchRow}>
              <View style={[styles.iconHolder, { backgroundColor: colors.primaryTint }]}>
                <Ionicons name="sync-outline" size={17} color={colors.primary} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowLabel}>{t('dataBackup.autoSwitch')}</Text>
                <Text style={styles.rowSub}>{t('dataBackup.autoSwitchSub')}</Text>
              </View>
              <Switch
                accessibilityLabel={t('dataBackup.autoSwitch')}
                value={state.autoEnabled}
                onValueChange={handleToggleAuto}
                trackColor={{ true: colors.primary, false: colors.divider }}
                thumbColor={colors.white}
              />
            </View>
            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
            <GroupRow
              icon="cloud-outline"
              label={t('dataBackup.cloudEntry')}
              note={state.cloudEnabled ? t('dataBackup.cloudOn') : t('dataBackup.cloudOff')}
              onPress={() => setShowCloud(true)}
              last
            />
          </View>

          <GroupRow icon="options-outline" label={t('backup_more')} expanded={more} onPress={() => setMore(!more)} last />
          {more && (
            <GroupRow icon="grid-outline" label={t('dataBackup.exportCsv')}
              note={exporting ? t('dataBackup.exporting') : t('dataBackup.exportCsvNote')} onPress={handleExportCsv} last />
          )}
          {more && counts && (
            <>
              <Text style={[styles.sectionHeader, { color: colors.err }]}>{t('dataBackup.dangerTitle')}</Text>
              <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.hairline }]}>
                <GroupRow
                  icon="trash-outline"
                  danger
                  label={t('dataBackup.clearAll')}
                  note={t('dataBackup.clearAllSub')}
                  onPress={() => setClearPreview({ revision: overview.revision, total: counts.records + counts.focus + counts.trips })}
                  last
                />
              </View>
            </>
          )}
        </ScrollView>

        {/* 弹层 */}
        <VersionDetailSheet
          version={detailVer}
          starName={starName}
          visible={!!detailVer}
          onClose={() => setDetailVer(null)}
          onRestore={(pkg, version) => { setDetailVer(null); setRestoreSrc({ pkg, name: version.name, fromFile: false }); }}
          onSave={(v, pkg) => { setDetailVer(null); shareVersion(v, pkg); }}
          onDeleted={() => { setDetailVer(null); show(t('dataBackup.toastDeleted'), 'success'); refresh().catch(() => {}); }}
        />
        {restoreSrc && <RestoreSheet
          visible={!!restoreSrc}
          source={restoreSrc}
          onReleaseSource={used => setRestoreSrc(current => current === used ? { pkg: null } : current)}
          onClose={() => { dismissRestoreUndo(); setRestoreSrc(null); }}
          onUndoToast={warning => show(t(warning ? 'backup_undoCleanupFailed' : 'restore.undoToast'), warning ? 'warning' : 'success')}
          onFinished={refreshAfterChange}
        />}
        <ImportSheet
          visible={showImport}
          busy={reading}
          picked={importPicked}
          invalid={importInvalid}
          onClose={() => { picking.current++; setReading(false); setShowImport(false); setImportPicked(null); }}
          onPickFile={handlePickFile}
          onProceed={(picked) => { setShowImport(false); setImportPicked(null); setRestoreSrc({ pkg: picked.pkg, fromFile: true }); }}
        />
        <ClearConfirmModal
          visible={!!clearPreview}
          totalCount={clearPreview?.total}
          busy={clearBusy}
          onClose={() => { if (!clearing.current) setClearPreview(null); }}
          onConfirm={handleClearConfirm}
        />
        <CloudCopyScreen
          visible={showCloud}
          onClose={() => setShowCloud(false)}
          onChanged={(ev) => {
            refresh().catch(() => {});
            if (ev === 'enabled') show(t('cloud.toastOn'), 'success');
            else if (ev === 'disabled') show(t('cloud.toastOff'), 'success');
          }}
        />
        {toastNode}
      </View>
    </Page>
  );

  // ---------- 页内子组件（共享闭包里的 colors/styles/t） ----------

  function GroupRow({ icon, label, note, onPress, danger, last, expanded }) {
    return (
      <View>
        <Touch accessibilityRole="button" accessibilityState={{ expanded }} style={styles.groupRow} onPress={onPress} activeOpacity={0.6}>
          <View style={[styles.iconHolder, { backgroundColor: danger ? colors.errBg : colors.primaryTint }]}>
            <Ionicons name={icon} size={17} color={danger ? colors.err : colors.primary} />
          </View>
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowLabel, danger && { color: colors.err }]}>{label}</Text>
            {!!note && <Text style={styles.rowSub}>{note}</Text>}
          </View>
          <Ionicons name={expanded ? "chevron-down" : "chevron-forward"} size={17} color={colors.textSecondary} />
        </Touch>
        {!last && <View style={[styles.divider, { backgroundColor: colors.hairline }]} />}
      </View>
    );
  }
}

const makeStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8 },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flex: 1, textAlign: 'center', ...typography.heading, color: colors.textPrimary },
  content: { paddingHorizontal: 16, paddingTop: 4 },

  copyNote: { fontSize: 12, color: colors.textSecondary, marginBottom: 10 },
  sectionHeader: { fontSize: 12.5, color: colors.textSecondary, fontWeight: '600', marginTop: 16, marginBottom: 8, marginLeft: 6 },
  group: { borderRadius: radius.lg, borderWidth: 0.5, paddingHorizontal: 16, marginBottom: 12, overflow: 'hidden' },
  groupRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  switchRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  iconHolder: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTextWrap: { flex: 1, minWidth: 0 },
  rowLabel: { ...typography.row, color: colors.textPrimary },
  rowSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2, lineHeight: 16 },
  divider: { height: 0.5, marginLeft: 44 },
});
