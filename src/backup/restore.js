// 恢复：replace（回到这个时间点）/ merge（只补回缺少的记录），事务化执行，
// 恢复前自动生成 safe 备份，完成后可一键撤销。
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAll, getDataCounts, importRecords, replaceAllData } from '../storage/store';
import { extractCounts, PREF_KEYS } from './format';
import { computeBackupFingerprint } from './hash';
import { planRestore } from './plan';
import { readPackage, removeBackup } from './files';
import { readBackupTables, withBackupOperation, withSafetyBackup } from './backup';

// 偏好白名单回写：只写 PREF_KEYS，其余键一律忽略（防注入）
export async function restorePreferences(prefs) {
  if (!prefs || typeof prefs !== 'object') return;
  for (const key of PREF_KEYS) {
    const val = prefs[key];
    try {
      if (val == null) await AsyncStorage.removeItem(key);
      else await AsyncStorage.setItem(key, val);
    } catch (e) { /* 单键失败不阻塞整体恢复 */ }
  }
}

// 恢复预览遵循 SQLite 的主键作用域：不同表里的相同 id 是不同的行。
export async function previewRestore(pkg) {
  const current = await readBackupTables();
  const incoming = pkg?.data || {};
  let replaceOverwritten = 0;
  let mergeIds = [];
  for (const table of ['trips', 'records', 'focusSessions']) {
    const rows = Array.isArray(incoming[table]) ? incoming[table] : [];
    const plan = planRestore(current[table].map((row) => row.id), rows.map((row) => row.id));
    replaceOverwritten += plan.replaceOverwritten;
    mergeIds = mergeIds.concat(plan.mergeIds);
  }
  return { replaceOverwritten, mergeAdded: mergeIds.length, mergeIds, currentCounts: extractCounts(current) };
}

/**
 * 执行恢复。pkg 由 validatePackage 校验。安全备份成功后才允许写库。
 * replace 整体替换，merge 按主键补入。
 */
export function restoreFromPackage(pkg, mode = 'replace') {
  return withSafetyBackup(async (safe) => {
    const { trips, records, focusSessions, prefs } = pkg.data;
    const data = { trips, records, focusSessions };
    if (mode === 'replace') {
      await replaceAllData(data);
      await restorePreferences(prefs);
    } else {
      await importRecords(data);
    }
    const newCounts = await getDataCounts().catch(() => null);
    return { ok: true, safeName: safe.name, safeFingerprint: safe.fingerprint, newCounts };
  });
}

export function clearWithBackup() {
  return withSafetyBackup(async () => {
    await clearAll();
    return { ok: true };
  });
}

/**
 * 撤销恢复：用刚才的 safe 备份整体还原，并删除该 safe 文件。
 * 返回 { ok:true } 或 { ok:false, code }
 */
export function undoRestore(safeName, safeFingerprint) {
  return withBackupOperation(async () => {
    if (!safeName || !safeFingerprint) return { ok: false, code: 'NO_SAFE' };
    const pkg = await readPackage(safeName);
    // 文件名精确到分钟，完整备份指纹识别本次撤销的实际快照。
    if (!pkg || computeBackupFingerprint(pkg) !== safeFingerprint) {
      return { ok: false, code: 'SAFE_GONE' };
    }
    try {
      await replaceAllData({
        trips: pkg.data.trips,
        records: pkg.data.records,
        focusSessions: pkg.data.focusSessions,
      });
      await restorePreferences(pkg.data.prefs);
    } catch (e) {
      return { ok: false, code: 'RESTORE_FAIL' };
    }
    await removeBackup(safeName);
    return { ok: true };
  }, { ok: false, code: 'BUSY' });
}
