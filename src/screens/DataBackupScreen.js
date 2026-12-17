import { Touch } from '../components/Surface';
import React, { useMemo, useRef, useState } from 'react';
import {
  Modal, ScrollView, StyleSheet, Switch, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { useI18n } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { radius, shadow } from '../theme';
import { readPackage, readPackageFromUri, writeCacheFile } from '../backup/files';
import { computeBackupFingerprint } from '../backup/hash';
import { formatStamp } from '../backup/format';
import { planPrune } from '../backup/plan';
import { collectData } from '../backup/backup';
import { buildCsv } from '../backup/csv';
import { updateBackupState } from '../backup/state';
import { clearWithBackup } from '../backup/restore';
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
  const { reduced, colors, reloadTheme } = useTheme();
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
  const [importPicked, setImportPicked] = useState(null);
  const [importInvalid, setImportInvalid] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [showCloud, setShowCloud] = useState(false);

  const prune = useMemo(() => planPrune(versions), [versions]);
  const starName = prune.starName;

  const refreshAfterChange = async () => {
    try {
      await Promise.all([onReload(), reloadLanguage(), reloadTheme()]);
      setRefreshFailed(false);
    } catch {
      setRefreshFailed(true);
    } finally {
      refresh();
    }
  };

  const handleClearConfirm = async () => {
    if (clearBusy) return;
    setClearBusy(true);
    const result = await clearWithBackup(clearPreview.revision);
    setClearBusy(false);
    setClearPreview(null);
    if (!result.ok) {
      if (result.code === 'CONFLICT') { show(t('backup_conflict')); refresh(); return; }
      const clearFailed = result.code === 'RESTORE_FAIL';
      show(t(clearFailed ? 'restore.failRestore' : 'clear.failSafe'));
      if (clearFailed) refresh().catch(() => {});
      return;
    }
    show(t(result.warning ? 'backup_stateFailed' : 'clear.toast'));
    refreshAfterChange();
  };

  const handleToggleAuto = async val => {
    try {
      await updateBackupState({ autoEnabled: val });
      show(t(val ? 'dataBackup.toastAutoOn' : 'dataBackup.toastAutoOff'));
    } catch {
      show(t('backup_settingFailed'));
    }
  };

  const shareVersion = async (version, selected) => {
    if (sharing.current) return;
    sharing.current = true;
    try {
      const pkg = selected || await readPackage(version.name);
      if (!pkg || (!selected && computeBackupFingerprint(pkg) !== state.lastFingerprint)) {
        show(t('backup_conflict'));
        refresh();
        return;
      }
      const at = Date.now();
      const time = Date.parse(pkg.createdAt);
      const uri = await writeCacheFile(version.name, JSON.stringify(pkg));
      await Sharing.shareAsync(uri, { mimeType: 'application/json',
        dialogTitle: t('backup_exportAt', { time: formatTime(time, lang) }) });
      await updateBackupState({ lastShare: { at, versionAt: time } }).catch(() => {});
      show(t('save.toast'));
    } catch {
      show(t('dataBackup.shareFail'));
    } finally {
      sharing.current = false;
    }
  };

  // 从文件导入：选 .json → 校验（无效文件行内红字提示，可重选）
  const handlePickFile = async () => {
    const id = ++picking.current;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        // 各文件管理器对 .json 的 MIME 上报不一致（常见 octet-stream），
        // 故不收紧过滤，由 validatePackage 严格把关
        type: '*/*',
        copyToCacheDirectory: true,
      });
      const asset = res?.assets?.[0];
      if (!asset) return; // 用户取消
      const pkg = await readPackageFromUri(asset.uri);
      if (id !== picking.current) return;
      if (!pkg) {
        setImportPicked(null);
        setImportInvalid(true);
        return;
      }
      setImportPicked({ pkg, name: asset.name || 'backup.json', size: asset.size || 0 });
      setImportInvalid(false);
    } catch (e) {
      if (id !== picking.current) return;
      setImportPicked(null);
      setImportInvalid(true);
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
      show(t('dataBackup.exportFail'));
    } finally {
      setExporting(false);
    }
  };

  const ui = state.uiStatus;
  const latest = versions.find(v => v.name === state.lastName);
  const mainLabel = state.running ? t('dataBackup.btnBacking') : state.retryUpload ? t('backup_retryUpload')
    : ui === 'empty' ? t('dataBackup.btnFirst') : ui === 'failed' ? t('dataBackup.btnRetry') : t('dataBackup.btnQuick');

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.screen}>
        {/* 导航行 */}
        <View style={[styles.nav, { paddingTop: insets.top + 8 }]}>
          <Touch accessibilityRole="button" accessibilityLabel={t('common_back')} onPress={onClose} style={styles.backBtn} activeOpacity={0.6}>
            <Ionicons name="chevron-back" size={24} color={colors.ink} />
          </Touch>
          <Text style={styles.navTitle}>{t('dataBackup.navTitle')}</Text>
          <View style={styles.backBtn} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
        >
          <HeroCard state={state} exporting={exporting} onExport={handleExportCsv} />
          {!!state.feedback && <Text accessibilityLiveRegion="polite" style={styles.copyNote}>{t(state.feedback)}</Text>}
          {refreshFailed && (
            <GroupRow icon="refresh" label={t('backup_refresh')} note={t('backup_refreshFailed')} onPress={refreshAfterChange} last />
          )}
          {ui !== 'checking' && !state.uploading && (colors.apple ? (
            <View style={{ marginBottom: 12 }}><Btn label={mainLabel} loading={state.running} onPress={start} /></View>
          ) : (
            <Touch style={[styles.mainBtn, { backgroundColor: colors.primary }, shadow.primary]}
              accessibilityRole="button" disabled={state.running} onPress={start}>
              <Text style={styles.mainBtnText}>{mainLabel}</Text>
            </Touch>
          ))}
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.line }]}>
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
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.switchRow}>
              <View style={[styles.iconHolder, { backgroundColor: colors.icoBg }]}>
                <Ionicons name="sync-outline" size={17} color={colors.ico} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowLabel}>{t('dataBackup.autoSwitch')}</Text>
                <Text style={styles.rowSub}>{t('dataBackup.autoSwitchSub')}</Text>
              </View>
              <Switch
                accessibilityLabel={t('dataBackup.autoSwitch')}
                value={state.autoEnabled}
                onValueChange={handleToggleAuto}
                trackColor={{ true: colors.primary, false: colors.line2 }}
                thumbColor="#FFFFFF"
              />
            </View>
            <View style={[styles.divider, { backgroundColor: colors.line }]} />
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
              <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.line }]}>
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
          onDeleted={() => { setDetailVer(null); show(t('dataBackup.toastDeleted')); refresh().catch(() => {}); }}
        />
        {restoreSrc && <RestoreSheet
          visible={!!restoreSrc}
          source={restoreSrc}
          onClose={() => setRestoreSrc(null)}
          onUndoToast={warning => show(t(warning ? 'backup_deleteFailed' : 'restore.undoToast'))}
          onFinished={refreshAfterChange}
        />}
        <ImportSheet
          visible={showImport}
          picked={importPicked}
          invalid={importInvalid}
          onClose={() => { picking.current++; setShowImport(false); setImportPicked(null); }}
          onPickFile={handlePickFile}
          onProceed={(picked) => { setShowImport(false); setImportPicked(null); setRestoreSrc({ pkg: picked.pkg, fromFile: true }); }}
        />
        <ClearConfirmModal
          visible={!!clearPreview}
          totalCount={clearPreview?.total}
          busy={clearBusy}
          onClose={() => setClearPreview(null)}
          onConfirm={handleClearConfirm}
        />
        <CloudCopyScreen
          visible={showCloud}
          onClose={() => setShowCloud(false)}
          onChanged={(ev) => {
            refresh().catch(() => {});
            if (ev === 'enabled') show(t('cloud.toastOn'));
            else if (ev === 'disabled') show(t('cloud.toastOff'));
          }}
        />
        {toastNode}
      </View>
    </Modal>
  );

  // ---------- 页内子组件（共享闭包里的 colors/styles/t） ----------

  function GroupRow({ icon, label, note, onPress, danger, last, expanded }) {
    return (
      <View>
        <Touch accessibilityRole="button" accessibilityState={{ expanded }} style={styles.groupRow} onPress={onPress} activeOpacity={0.6}>
          <View style={[styles.iconHolder, { backgroundColor: danger ? colors.errBg : colors.icoBg }]}>
            <Ionicons name={icon} size={17} color={danger ? colors.err : colors.ico} />
          </View>
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowLabel, danger && { color: colors.err }]}>{label}</Text>
            {!!note && <Text style={styles.rowSub}>{note}</Text>}
          </View>
          <Ionicons name={expanded ? "chevron-down" : "chevron-forward"} size={17} color={colors.ink3} />
        </Touch>
        {!last && <View style={[styles.divider, { backgroundColor: colors.line }]} />}
      </View>
    );
  }
}

const makeStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8 },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: colors.ink },
  content: { paddingHorizontal: 16, paddingTop: 4 },

  copyNote: { fontSize: 13, color: colors.ink2, marginBottom: 12 },
  mainBtn: { minHeight: 56, paddingVertical: 10, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 18, overflow: 'hidden' },
  mainBtnText: { color: colors.onPrimary || '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  sectionHeader: { fontSize: 13, color: colors.ink2, fontWeight: '700', marginTop: 6, marginBottom: 8, marginLeft: 4 },
  group: { borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: 14, marginBottom: 14, overflow: 'hidden' },
  groupRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  iconHolder: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowTextWrap: { flex: 1, minWidth: 0 },
  rowLabel: { fontSize: 15, fontWeight: '600', color: colors.ink },
  rowSub: { fontSize: 13, color: colors.ink3, marginTop: 2, lineHeight: 16 },
  divider: { height: 1, marginLeft: 46 },
});
