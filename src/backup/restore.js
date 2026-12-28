// @ts-check
// 恢复：replace（回到这个时间点）/ merge（只补回缺少的记录），事务化执行，
// 恢复前自动生成 safe 备份，完成后可一键撤销。
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAll, getBackupRevision, getDataCounts, importRecords, readBackupIds, readRestoreImpact, replaceAllData } from '../storage/store';
import { PREF_KEYS, validatePackage } from './format';
import { computeBackupFingerprint, previewFingerprint } from './hash';
import { planRestore } from './plan';
import { readPackage, removeBackup } from './files';
import { collectPreferences, discardUndoBackup, withBackupOperation, withSafetyBackup } from './backup';

let undoToken;

async function checkPreferences(expected) {
  const actual = await collectPreferences();
  if (PREF_KEYS.some(key => actual[key] !== expected[key])) {
    throw Object.assign(new Error('CONFLICT'), { code: 'CONFLICT' });
  }
}

// SQLite 已提交，偏好独立写入。任何失败都保留安全副本供手动恢复。
async function restorePreferences(prefs, before) {
  const expected = { ...before };
  for (const key of PREF_KEYS) {
    if (!Object.hasOwn(prefs || {}, key) || prefs[key] === before[key]) continue;
    await checkPreferences(expected);
    if (prefs[key] == null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, prefs[key]);
    expected[key] = prefs[key];
  }
  await checkPreferences(expected);
  return expected;
}

/** @param {import('../types').BackupPackage} pkg
 * @param {() => boolean} [active]
 * @returns {Promise<import('../types').BackupPreview>} */
export async function previewRestore(pkg, active = () => true) {
  const optimized = process.env.EXPO_PUBLIC_RESTORE_COUNTS === '1';
  const [current, prefs] = await Promise.all([
    optimized ? readRestoreImpact(pkg.data) : legacyImpact(pkg.data),
    collectPreferences(),
  ]);
  if (!active()) throw new Error('CANCELLED');
  const { tables, revision } = current;
  const { records, trips, focusSessions } = tables;
  // 大包只在预览期间保留序列化快照，避免两次同步散列。持久化指纹不变。
  const json = JSON.stringify(pkg);
  const exact = optimized || json.length >= 1024 * 1024;
  const identify = exact ? JSON.stringify : computeBackupFingerprint;
  const snapshot = exact ? json : await previewFingerprint(json, active);
  return { tables, revision, prefs, matchesPackage: candidate => identify(candidate) === snapshot,
    replaceOverwritten: records.removed + trips.removed + focusSessions.removed + (tables.plans?.removed || 0) + (tables.routes?.removed || 0),
    mergeAdded: records.added + trips.added + focusSessions.added + (tables.plans?.added || 0) + (tables.routes?.added || 0),
    currentCounts: { records: records.removed + records.shared, trips: trips.removed + trips.shared,
      focus: focusSessions.removed + focusSessions.shared,
      ...(tables.plans ? {plans: tables.plans.removed + tables.plans.shared} : {}),
      ...(tables.routes ? { routes: tables.routes.removed + tables.routes.shared } : {}) } };
}

/** @param {import('../types').BackupPackage['data']} data */
async function legacyImpact(data) {
  const current = await readBackupIds();
  function impact(table) {
    const plan = planRestore((current[table] || []).map(row => row.id), (data[table] || []).map(row => row.id));
    return { removed: plan.replaceOverwritten, added: plan.mergeAdded,
      shared: (current[table] || []).length - plan.replaceOverwritten };
  }
  const tables = { ...(data.plans || current.plans?.length ? {plans:impact("plans")} : {}), ...(data.routes ? { routes: impact('routes') } : {}), records: impact('records'), trips: impact('trips'), focusSessions: impact('focusSessions') };
  return { tables, revision: current.revision };
}

/**
 * @param {import('../types').BackupPackage} pkg
 * @param {'replace' | 'merge'} mode
 * @param {import('../types').BackupPreview} [preview]
 * @param {string} [name]
 */
export async function restoreFromPackage(pkg, mode = 'replace', preview, name) {
  if (!validatePackage(pkg).ok || !['replace', 'merge'].includes(mode)) {
    return { ok: false, code: 'INVALID' };
  }
  if (preview) {
    try {
      await checkPreferences(preview.prefs);
      if (preview.revision !== await getBackupRevision()) return { ok: false, code: 'CONFLICT' };
    } catch (error) {
      return { ok: false, code: error?.code === 'CONFLICT' ? 'CONFLICT' : 'SAFE_FAIL' };
    }
  }
  return withSafetyBackup(async safe => {
    if (preview && (preview.revision !== safe.revision || !preview.matchesPackage(pkg) ||
        PREF_KEYS.some(key => preview.prefs[key] !== safe.prefs[key]))) return { ok: false, code: 'CONFLICT' };
    if (name) {
      const file = await readPackage(name);
      if (!file || !preview?.matchesPackage(file)) return { ok: false, code: 'SAFE_GONE' };
    }
    await checkPreferences(safe.prefs);
    const replace = mode === 'replace';
    const revision = await (replace ? replaceAllData : importRecords)(pkg.data, safe.revision);
    undoToken = null;
    try {
      const prefs = replace ? await restorePreferences(pkg.data.prefs, safe.prefs) : safe.prefs;
      undoToken = { revision, prefs, guidance: safe.guidance, fingerprint: safe.fingerprint, name: safe.name, previous: safe.previous };
    } catch {
      return { ok: false, committed: true, code: 'PREF_FAIL', safeName: safe.name };
    }
    const newCounts = await getDataCounts(true).catch(() => null);
    return { ok: true, safeName: safe.name, safeFingerprint: safe.fingerprint, newCounts, warning: safe.warning };
  });
}

export function clearWithBackup(expected) {
  return withSafetyBackup(async safe => {
    if (expected != null && expected !== safe.revision) return { ok: false, code: 'CONFLICT' };
    await checkPreferences(safe.prefs);
    const revision = await clearAll(safe.revision);
    undoToken = { revision, prefs: safe.prefs, guidance: safe.guidance,
      fingerprint: safe.fingerprint, name: safe.name, previous: safe.previous };
    return { ok: true, warning: safe.warning, safeName: safe.name, safeFingerprint: safe.fingerprint };
  });
}

export function deleteVersion(name, selected) {
  return withBackupOperation(async () => {
    const current = await readPackage(name);
    if ((current || selected) && (!current || !selected ||
        computeBackupFingerprint(current) !== computeBackupFingerprint(selected))) {
      return { ok: false, code: 'CONFLICT' };
    }
    await removeBackup(name);
    return { ok: true };
  }, { ok: false, code: 'BUSY' });
}

export function dismissRestoreUndo() {
  undoToken = null;
}

export function undoRestore(safeName, safeFingerprint) {
  return withBackupOperation(async () => {
    if (!safeName || !safeFingerprint) return { ok: false, code: 'NO_SAFE' };
    const token = undoToken;
    if (token?.name !== safeName || token.fingerprint !== safeFingerprint) return { ok: false, code: 'CONFLICT' };
    const pkg = await readPackage(safeName);
    if (!pkg || computeBackupFingerprint(pkg) !== safeFingerprint) return { ok: false, code: 'SAFE_GONE' };
    try {
      await checkPreferences(token.prefs);
      await replaceAllData(pkg.data, token.revision, token.guidance);
    } catch (e) {
      return { ok: false, code: e?.code === 'CONFLICT' ? 'CONFLICT' : 'RESTORE_FAIL' };
    }
    undoToken = null;
    try {
      await restorePreferences(pkg.data.prefs, token.prefs);
    } catch {
      return { ok: false, committed: true, code: 'PREF_FAIL', safeName };
    }
    try {
      await discardUndoBackup(token);
    } catch {
      return { ok: true, warning: 'DELETE_FAIL' };
    }
    return { ok: true };
  }, { ok: false, code: 'BUSY' });
}
