// 备份主流程：收集 → 哈希比对（无变化跳过）→ 原子写 → 清理 → 更新状态。
// 凭证（WebDAV 账号密码）永不入包：偏好仅收 PREF_KEYS 白名单。
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { readBackupTables } from '../storage/store';
import { PREF_KEYS, buildPackage, makeBackupFilename, nextSafeFilename, extractCounts } from './format';
import { computeBackupFingerprint, computeContentHash } from './hash';
import { listVersions, readPackage, writeBackupAtomic, removeBackup } from './files';
import { planPrune } from './plan';
import { getBackupState, updateBackupState } from './state';
import { uploadBackup } from './cloud';

let isRunning = false;
// 创建与撤销共享同一运行时的互斥区，文件校验、恢复和删除之间不会发生同名写入。
export async function withBackupOperation(operation, busyResult) {
  if (isRunning) return busyResult;
  isRunning = true;
  try {
    return await operation();
  } finally {
    isRunning = false;
  }
}

async function collectPreferences() {
  const prefs = {};
  for (const key of PREF_KEYS) {
    try { prefs[key] = await AsyncStorage.getItem(key); } catch (e) { prefs[key] = null; }
  }
  return prefs;
}

export async function collectData() {
  const [data, prefs] = await Promise.all([readBackupTables(), collectPreferences()]);
  return { ...data, prefs };
}

// 文件可能已经被删除、轮转或被同名包替换。只信读回校验过的内容。
async function verifiedHash(name) {
  if (!name) return null;
  const pkg = await readPackage(name);
  return pkg ? computeContentHash(pkg.data) : null;
}

export async function readBackupOverview() {
  const [state, versions, data] = await Promise.all([getBackupState(), listVersions(), collectData()]);
  const current = computeContentHash(data);
  const latest = versions.find(v => v.name === state.lastName) || versions[0];
  const stored = await verifiedHash(latest?.name);
  const local = !latest ? 'empty'
    : !stored || stored !== state.lastHash ? 'unknown'
    : stored === current ? 'current' : 'changed';
  const cloud = !state.cloudEnabled ? 'off'
    : state.lastCloudError ? 'failed'
    : state.lastCloudAt && state.lastCloudHash === current ? 'current' : 'pending';
  return { local, cloud, versions, counts: extractCounts(data) };
}

export async function getDeviceName() {
  try {
    return Constants.deviceName || (Constants.platform?.android ? 'Android Device' : 'iOS Device');
  } catch (e) {
    return 'Android Device';
  }
}

// 写失败错误分类：空间不足单独提示（诚实告知旧备份仍在），其余归 WRITE_FAIL。
// 只匹配明确的「空间不足」措辞，避免 namespace 等含 space 的无关报错被误判为 NO_SPACE。
function classifyWriteError(e) {
  const msg = String((e && e.message) || e || '');
  if (/no space|enospc|not enough space|out of space|storage quota|disk full/i.test(msg)) return 'NO_SPACE';
  return 'WRITE_FAIL';
}

/**
 * 执行一次备份。
 * kind: 'auto' | 'manual' | 'safe'（safe = 危险操作前强制生成，永远写入）
 * force: 跳过「内容无变化」判定（safe/重试场景）
 * 返回：{ status:'done', name, counts } | { status:'skipped' } | { status:'error', code }
 */
export function runBackup({ kind = 'manual', force = false } = {}) {
  return withBackupOperation(() => performBackup(kind, force), { status: 'busy' });
}

// 将安全快照与受保护的修改放入同一个互斥区。
export function withSafetyBackup(operation) {
  return withBackupOperation(async () => {
    const backup = await performBackup('safe', true);
    if (backup.status !== 'done') {
      return { ok: false, code: backup.status === 'error' ? backup.code : 'SAFE_FAIL' };
    }
    try {
      return await operation(backup);
    } catch (e) {
      return { ok: false, code: 'RESTORE_FAIL' };
    }
  }, { ok: false, code: 'BUSY' });
}

async function performBackup(kind, force) {
  try {
    const state = await getBackupState();
    const data = await collectData();
    const hash = computeContentHash(data);

    // 数据没有变化：不生成新文件（failed 态下的「重试」与 safe 备份除外）
    const needsUpload = state.cloudEnabled && (state.lastCloudError || !state.lastCloudAt || state.lastCloudHash !== hash);
    if (!force && kind !== 'safe' && state.uiStatus !== 'stale' && !needsUpload && hash === state.lastHash && !state.lastError
        && await verifiedHash(state.lastName) === hash) {
      return { status: 'skipped' };
    }

    const device = await getDeviceName();
    const now = new Date();
    const pkg = buildPackage(data, data.prefs, { device, createdAt: now.toISOString() });
    const counts = pkg.counts;
    const baseName = makeBackupFilename(kind, now, counts.records);
    const fingerprint = kind === 'safe' ? computeBackupFingerprint(pkg) : undefined;

    let written;
    try {
      const name = kind === 'safe' ? nextSafeFilename(baseName, await listVersions()) : baseName;
      written = await writeBackupAtomic(name, JSON.stringify(pkg, null, 2));
    } catch (e) {
      const code = classifyWriteError(e);
      await updateBackupState((s) => ({ ...s, lastError: { code, at: Date.now() } }));
      return { status: 'error', code };
    }

    // 只有新备份写入并校验成功后，才执行清理
    try {
      const versions = await listVersions();
      const { toDelete } = planPrune(versions);
      for (const n of toDelete) await removeBackup(n);
    } catch (e) { /* 清理失败不影响本次备份成功 */ }

    await updateBackupState((s) => ({
      ...s,
      lastSuccessAt: Date.now(),
      lastCounts: counts,
      lastHash: hash,
      lastName: written.name,
      lastError: null,
      lastAutoAt: kind === 'auto' ? Date.now() : s.lastAutoAt,
    }));

    // 配置变化后旧上传结果不能标记新目标已同步。
    let cloud = 'off';
    if (state.cloudEnabled) {
      try {
        await uploadBackup(written.name);
        await updateBackupState((s) => {
          if (!s.cloudEnabled || s.cloudRevision !== state.cloudRevision) return s;
          cloud = 'ok';
          return { ...s, lastCloudError: null, lastCloudHash: hash, lastCloudAt: Date.now() };
        });
      } catch (e) {
        cloud = 'fail';
        try {
          await updateBackupState((s) => s.cloudRevision !== state.cloudRevision ? s : ({ ...s, lastCloudError: { code: (e && e.code) || 'CLOUD_FAIL', at: Date.now() } }));
        } catch (e2) {}
      }
    }

    return { status: 'done', name: written.name, counts, size: written.size, cloud, fingerprint };
  } catch (e) {
    // 收集/写状态等意外错误：按 WRITE_FAIL 呈现，不抛出
    try {
      await updateBackupState((s) => ({ ...s, lastError: { code: 'WRITE_FAIL', at: Date.now() } }));
    } catch (e2) {}
    return { status: 'error', code: 'WRITE_FAIL' };
  }
}
