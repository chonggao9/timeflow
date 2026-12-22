// @ts-check
import CryptoJS from 'crypto-js';
import { buildBackupData } from './format.js';

/** @param {string} json */
export function fingerprintJson(json) {
  return CryptoJS.SHA256(json).toString(CryptoJS.enc.Hex);
}

/** @param {import('../types').BackupPackage} pkg */
export function computeBackupFingerprint(pkg) {
  return fingerprintJson(JSON.stringify(pkg));
}

/** @param {Partial<import('../types').BackupPackage['data']> | null} [data] */
export function computeContentHash(data) {
  return fingerprintJson(JSON.stringify(buildBackupData(data, data?.prefs)));
}
