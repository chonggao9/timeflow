// @ts-check
import CryptoJS from 'crypto-js';
import { buildBackupData } from './format.js';

// 限制 CryptoJS 每次 UTF-8 转换和字数组的大小。不能拆开 UTF-16 代理对。
const CHUNK = 32768;

/** @param {string} json */
function* chunks(json) {
  for (let start = 0; start < json.length;) {
    let end = Math.min(start + CHUNK, json.length);
    const last = json.charCodeAt(end - 1);
    if (end < json.length && last >= 0xd800 && last <= 0xdbff) end--;
    yield json.slice(start, end);
    start = end;
  }
}

/** @param {string} json */
export function fingerprintJson(json) {
  const hash = CryptoJS.algo.SHA256.create();
  for (const chunk of chunks(json)) hash.update(chunk);
  return hash.finalize().toString(CryptoJS.enc.Hex);
}

/** @param {string} json @param {() => boolean} [active] */
export async function previewFingerprint(json, active = () => true) {
  if (json.length <= CHUNK) return fingerprintJson(json);
  const hash = CryptoJS.algo.SHA256.create();
  let last = Date.now();
  for (const chunk of chunks(json)) {
    if (!active()) throw new Error('CANCELLED');
    hash.update(chunk);
    if (Date.now() - last >= 16) {
      await new Promise(resolve => setTimeout(resolve, 0));
      last = Date.now();
    }
  }
  if (!active()) throw new Error('CANCELLED');
  return hash.finalize().toString(CryptoJS.enc.Hex);
}

/** @param {import('../types').BackupPackage} pkg */
export function computeBackupFingerprint(pkg) {
  return fingerprintJson(JSON.stringify(pkg));
}

/** @param {Partial<import('../types').BackupPackage['data']> | null} [data] */
export function computeContentHash(data) {
  return fingerprintJson(JSON.stringify(buildBackupData(data, data?.prefs)));
}
