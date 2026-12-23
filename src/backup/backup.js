// @ts-check
// 本机校验落位后发布结果，WebDAV 队列独立处理上传和轮转。
// 凭证（WebDAV 账号密码）永不入包：偏好仅收 PREF_KEYS 白名单。
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { readBackupTables, getBackupRevision } from '../storage/store';
import { PREF_KEYS, buildPackage, makeBackupFilename, nextSafeFilename, extractCounts } from './format';
import { computeBackupFingerprint, computeContentHash, fingerprintJson } from './hash';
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

export async function collectPreferences() {
  const entries = await AsyncStorage.multiGet(PREF_KEYS);
  const prefs = Object.fromEntries(entries);
  if (PREF_KEYS.some(key => prefs[key] === undefined)) throw new Error('Incomplete preferences');
  return prefs;
}

export async function collectData() {
  const [data, prefs] = await Promise.all([readBackupTables(), collectPreferences()]);
  return { ...data, prefs };
}

// 仅保留当前数据库版本的摘要，不缓存整包。文件每次独立核验。
let summary;
function summarize(data) {
  summary = { revision: data.revision, prefs: JSON.stringify(data.prefs),
    hash: computeContentHash(data), counts: extractCounts(data) };
  return summary;
}

async function currentSummary() {
  const [revision, prefs] = await Promise.all([getBackupRevision(), collectPreferences()]);
  if (revision && summary?.revision === revision && summary.prefs === JSON.stringify(prefs)) return summary;
  const data = { ...await readBackupTables(), prefs };
  return { ...summarize(data), data };
}

async function verifiedPackage(state) {
  if (!state.lastName || !state.lastFingerprint || !state.lastHash) return null;
  const pkg = await readPackage(state.lastName);
  return pkg && computeBackupFingerprint(pkg) === state.lastFingerprint ? pkg : null;
}

const checks = new Map();
export async function readBackupOverview() {
  const [state, revision, prefs] = await Promise.all([getBackupState(), getBackupRevision(), collectPreferences()]);
  const key = JSON.stringify([revision, prefs, state]);
  if (checks.has(key)) return checks.get(key);
  const check = inspectOverview(state, revision, prefs).finally(() => checks.delete(key))
    .then(result => result || readBackupOverview());
  checks.set(key, check);
  return check;
}

async function inspectOverview(state, revision, prefs) {
  const cached = revision && summary?.revision === revision && summary.prefs === JSON.stringify(prefs);
  const [versions, createdAt, current] = await Promise.all([
    listVersions(), verifiedPackage(state).then(pkg => pkg?.createdAt),
    cached ? summary : readBackupTables().then(data => summarize({ ...data, prefs })),
  ]);
  const [latest, nextRevision, nextPrefs] = await Promise.all([getBackupState(), getBackupRevision(), collectPreferences()]);
  if (nextRevision !== current.revision || JSON.stringify(nextPrefs) !== current.prefs ||
      JSON.stringify(latest) !== JSON.stringify(state)) return null;
  const local = !versions.length ? 'empty'
    : !createdAt || !versions.some(v => v.name === state.lastName) ? 'unknown'
    : state.lastHash === current.hash ? 'current' : 'changed';
  const cloud = !state.cloudEnabled ? 'off'
    : local !== 'current' ? 'pending'
    : state.lastCloudError ? 'failed'
    : state.lastCloudAt && state.lastCloudHash === current.hash &&
      state.lastCloudFingerprint === state.lastFingerprint ? 'current' : 'pending';
  return { local, cloud, versions, uploading: uploads.has(JSON.stringify(state.pendingUpload)), counts: current.counts, revision: current.revision,
    versionAt: createdAt ? Date.parse(createdAt) : null };
}

async function getDeviceName() {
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
      return { ok: false, code: e?.code === 'CONFLICT' ? 'CONFLICT' : 'RESTORE_FAIL' };
    }
  }, { ok: false, code: 'BUSY' });
}

// 上传串行处理，只排队小型凭据。落盘的待传记录允许进程重启后重新核对。
let tail = Promise.resolve();
const uploads = new Map();

/** @param {import('../types').BackupUpload} job */
function matches(state, job) {
  return state.cloudEnabled && state.cloudRevision === job.target &&
    state.lastName === job.name && state.lastFingerprint === job.fingerprint && state.lastHash === job.hash;
}

/** @param {import('../types').BackupUpload} job */
async function transfer(job) {
  const state = await getBackupState();
  if (!matches(state, job)) return;
  let maintain;
  let error = null;
  try {
    const pkg = await verifiedPackage(state);
    if (!pkg || !matches(await getBackupState(), job)) return;
    maintain = await uploadBackup(job.name, JSON.stringify(pkg), state);
  } catch (e) {
    error = { code: e?.code || 'CLOUD_FAIL', at: Date.now() };
  }
  if (!await verifiedPackage(state)) return;
  await updateBackupState(s => {
    if (!matches(s, job)) return s;
    if (error) return { ...s, lastCloudError: error, pendingUpload: null };
    return { ...s, lastCloudError: null, pendingUpload: null, lastCloudHash: job.hash,
      lastCloudAt: Date.now(), lastCloudFingerprint: job.fingerprint };
  });
  if (maintain) {
    try { await maintain(); } catch { /* 目录维护不改变 PUT 的确认结果。 */ }
  }
}

/** @param {import('../types').BackupUpload} job */
function enqueueUpload(job) {
  const key = JSON.stringify(job);
  if (!uploads.has(key)) {
    tail = tail.then(() => transfer(job)).catch(async () => {
      await updateBackupState(s => matches(s, job) ? { ...s, pendingUpload: null,
        lastCloudError: { code: 'CLOUD_FAIL', at: Date.now() } } : s).catch(() => {});
    }).finally(() => uploads.delete(key));
    uploads.set(key, tail);
  }
  return uploads.get(key);
}

export async function resumeUpload() {
  const state = await getBackupState();
  const job = state.pendingUpload;
  if (job && matches(state, job) && (await currentSummary()).hash === job.hash) await enqueueUpload(job);
}

async function performBackup(kind, force) {
  try {
    const state = await getBackupState();
    const check = !force && state.lastHash && !state.lastError && (kind === 'auto' || state.uiStatus !== 'stale')
      ? await currentSummary() : null;
    if (check && check.hash === state.lastHash && await verifiedPackage(state)) {
      if (kind === 'auto' || !state.cloudEnabled || (state.lastCloudAt && state.lastCloudFingerprint === state.lastFingerprint &&
          state.lastCloudHash === state.lastHash && !state.lastCloudError)) return { status: 'skipped' };
      const job = { name: state.lastName, hash: state.lastHash, fingerprint: state.lastFingerprint, target: state.cloudRevision };
      await updateBackupState(s => matches(s, job) ? { ...s, pendingUpload: job, lastCloudError: null } : s);
      return { status: 'retry', upload: enqueueUpload(job) };
    }

    const data = check?.data || await collectData();
    const { hash, counts } = check?.data ? check : summarize(data);
    const now = new Date();
    const pkg = buildPackage(data, data.prefs, { device: await getDeviceName(), createdAt: now.toISOString() });
    const json = JSON.stringify(pkg);
    const fingerprint = fingerprintJson(json);
    const baseName = makeBackupFilename(kind, now, counts.records, pkg.v);
    const name = kind === 'safe' ? nextSafeFilename(baseName, await listVersions()) : baseName;
    const written = await writeBackupAtomic(name, json);
    // 撤销只回退本机索引。云端任务、连接配置和用户设置仍以当前状态为准。
    const { lastName, lastHash, lastFingerprint, lastSuccessAt, lastCounts } = state;
    const result = { status: 'done', name, counts, size: written.size, fingerprint,
      revision: data.revision, prefs: data.prefs, guidance: kind === 'safe' ? data.guidance : null,
      previous: kind === 'safe' ? { lastName, lastHash, lastFingerprint, lastSuccessAt, lastCounts } : undefined };
    const job = { name, hash, fingerprint, target: state.cloudRevision };
    let pendingUpload;
    try {
      await updateBackupState(s => {
        pendingUpload = state.cloudEnabled && s.cloudEnabled && s.cloudRevision === job.target ? job : null;
        return { ...s, lastSuccessAt: Date.now(), lastCounts: counts, lastHash: hash,
          lastName: name, lastFingerprint: fingerprint, lastError: null, pendingUpload, lastCloudError: null,
          lastAutoAt: kind === 'auto' ? Date.now() : s.lastAutoAt };
      });
    } catch {
      return { ...result, warning: 'STATE_FAIL' };
    }
    if (kind === 'auto') {
      const versions = await listVersions().catch(() => []);
      for (const stale of planPrune(versions, name).toDelete) {
        await removeBackup(stale).catch(() => {});
      }
    }
    return { ...result, upload: pendingUpload ? enqueueUpload(job) : undefined };
  } catch (e) {
    const code = classifyWriteError(e);
    await updateBackupState(s => ({ ...s, lastError: { code, at: Date.now() } })).catch(() => {});
    return { status: 'error', code };
  }
}

// 先解除安全副本的引用再删除文件。概况查询仍需重新校验旧文件和当前数据。
export async function discardUndoBackup(token) {
  await updateBackupState(state => {
    if (state.lastName !== token.name || state.lastFingerprint !== token.fingerprint) return state;
    return { ...state, ...token.previous, pendingUpload: null };
  });
  await removeBackup(token.name);
}
