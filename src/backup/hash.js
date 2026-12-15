// @ts-check
import CryptoJS from 'crypto-js';
import { buildBackupData } from './format.js';

/** @param {object} value */
function hashJson(value) {
  return CryptoJS.SHA256(JSON.stringify(value)).toString(CryptoJS.enc.Hex);
}

/** @param {import('../types').BackupPackage} pkg */
export function computeBackupFingerprint(pkg) {
  return hashJson(pkg);
}

/** @param {Partial<import('../types').BackupPackage['data']> | null} [data] */
export function computeContentHash(data) {
  return hashJson(buildBackupData(data, data?.prefs));
}
