// @ts-check
// 本机备份文件存取：目录扫描即列表（无索引文件），原子写保证失败不伤及已有备份。
// expo-file-system 沿用项目 legacy API 惯例。
import * as FileSystem from 'expo-file-system';
import { parseBackupFilename, validatePackage } from './format';

const BACKUP_DIR = `${FileSystem.documentDirectory}backups/`;

async function ensureBackupDir() {
  const info = await FileSystem.getInfoAsync(BACKUP_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(BACKUP_DIR, { intermediates: true });
}

/**
 * 扫描目录生成备份列表（时间/kind/条数来自文件名，大小来自 getInfoAsync）。
 * 返回按时间倒序：[{ name, at, kind, records, size }]；无法解析的文件名忽略（含 .tmp）。
 */
export async function listVersions() {
  await ensureBackupDir();
  const names = await FileSystem.readDirectoryAsync(BACKUP_DIR);
  const out = [];
  // 限制同时进行的原生文件查询，避免一次发起整个目录的请求。
  const versions = names.map(name => parseBackupFilename(name)).filter(meta => meta != null);
  for (let i = 0; i < versions.length; i += 4) {
    const batch = await Promise.all(versions.slice(i, i + 4).map(async meta => {
      const info = await FileSystem.getInfoAsync(BACKUP_DIR + meta.name).catch(() => null);
      return { ...meta, size: info?.exists ? info.size : 0 };
    }));
    out.push(...batch);
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

// 写临时文件 → 读回校验 JSON+格式 → 改名落位。任何一步失败都清掉 tmp，不触碰已有备份。
/** @param {string} name @param {string} jsonString */
export async function writeBackupAtomic(name, jsonString) {
  await ensureBackupDir();
  const tmp = `${BACKUP_DIR}${name}.tmp`;
  const final = BACKUP_DIR + name;
  try {
    await FileSystem.writeAsStringAsync(tmp, jsonString, { encoding: FileSystem.EncodingType.UTF8 });
    const readBack = await FileSystem.readAsStringAsync(tmp, { encoding: FileSystem.EncodingType.UTF8 });
    const check = validatePackage(readBack);
    if (readBack !== jsonString || !check.ok) throw new Error('backup verify failed');
    const info = await FileSystem.getInfoAsync(tmp);
    if (!info.exists) throw new Error('Missing temporary backup');
    // Android 的本地 moveAsync 直接改名并替换目标，预删会破坏失败时的旧文件。
    await FileSystem.moveAsync({ from: tmp, to: final });
    return { name, size: info.size || 0 };
  } catch (e) {
    try { await FileSystem.deleteAsync(tmp, { idempotent: true }); } catch (e2) {}
    throw e;
  }
}

// 读取并校验一份备份；无效（损坏/旧格式/非本应用）返回 null
export function readPackage(name) {
  return readPackageFromUri(BACKUP_DIR + name);
}

// 读取任意 uri 的文件并校验（供「从文件导入」使用）
/** @param {string} uri */
export async function readPackageFromUri(uri) {
  try {
    const raw = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
    const check = validatePackage(raw);
    return check.ok ? check.pkg : null;
  } catch (e) {
    return null;
  }
}

// 写临时导出文件（CSV 等）到 cacheDirectory，返回 uri 供分享；失败抛出
/** @param {string} name @param {string} content */
export async function writeCacheFile(name, content) {
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, content, { encoding: FileSystem.EncodingType.UTF8 });
  return uri;
}

export async function removeBackup(name) {
  await FileSystem.deleteAsync(BACKUP_DIR + name, { idempotent: true });
}
