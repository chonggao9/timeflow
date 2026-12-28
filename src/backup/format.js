// @ts-check
// 备份文件 V3 格式：构建 / 文件名校验解析 / 导入校验。
// 纯函数模块（不依赖 RN/expo），可在 node 测试脚本中直接 require。
//
// 文件为可直接阅读的明文 JSON：
// v1 没有 routes，v2 在 counts 和 data 中显式包含 routes，空数组表示零条路线。
//
// 文件名：timeflow-YYYYMMDD-HHmm-{kind}-{records}[-v2|-v3].json，安全副本重名时追加 -序号。
// kind ∈ auto | manual | safe，条数直接写在文件名里 —— 列表页扫描目录即可渲染，无需索引文件。

import { validPlans } from '../utils/planner.js';
import { validRoute } from '../utils/routes.js';
import { parseProfile } from '../utils/profileData.js';
import { TRANSPORT_MODES } from '../utils/travelRules.js';
import { PROFILE_KEY, LANG_KEY, THEME_KEY, SKIN_KEY, TRANSPORT_MODE_KEY } from '../storage/preferenceKeys.js';

const BACKUP_APP = 'timeflow';
const BACKUP_V = 3;

// 需快照的偏好键白名单（原始 AsyncStorage 键名）。凭证（WebDAV 配置/密码）永不入包。
export const PREF_KEYS = [
  PROFILE_KEY,
  LANG_KEY,
  THEME_KEY,
  SKIN_KEY,
  TRANSPORT_MODE_KEY,
];

const pad = (n) => String(n).padStart(2, '0');

// 本地时间戳 YYYYMMDD-HHmm（备份文件名与 CSV 导出名共用，保证口径一致）
export function formatStamp(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

// 由 Date 生成本地时间文件名，如 timeflow-20261014-1015-auto-1248.json
export function makeBackupFilename(kind, date, recordCount, version = 1) {
  return `timeflow-${formatStamp(date)}-${kind}-${Math.max(0, recordCount | 0)}${version === 3 ? '-v3' : version === 2 ? '-v2' : ''}.json`;
}

// 同分钟同条数的安全副本按序号区分，旧文件排在新副本之前。
export function nextSafeFilename(name, versions) {
  const stem = name.slice(0, -'.json'.length);
  let sequence = -1;
  for (const version of versions) {
    if (version.name === name || version.name.startsWith(stem + '-')) {
      sequence = Math.max(sequence, Number(NAME_RE.exec(version.name)?.[8] || 0));
    }
  }
  if (sequence < 0) return name;
  if (sequence >= 59999) throw new Error('SAFE_NAME_LIMIT');
  return `${stem}-${sequence + 1}.json`;
}

const NAME_RE = /^timeflow-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-(auto|manual|safe)-(\d+)(?:-v[23])?(?:-([1-9]\d{0,4}))?\.json$/;

// 解析文件名 → { at(ms), kind, records }；不匹配返回 null
export function parseBackupFilename(name) {
  const m = NAME_RE.exec(name || '');
  if (!m) return null;
  const [, y, mo, d, h, mi, kind, records, sequence] = m;
  if (sequence && (kind !== 'safe' || +sequence >= 60000)) return null;
  const at = new Date(+y, +mo - 1, +d, +h, +mi).getTime() + Number(sequence || 0);
  if (Number.isNaN(at)) return null;
  return { name, at, kind, records: +records };
}

export function extractCounts(data) {
  return {
    records: (data?.records || []).length,
    focus: (data?.focusSessions || []).length,
    trips: (data?.trips || []).length,
    ...(data?.plans ? { plans: data.plans.length } : {}),
    ...(data?.routes ? { routes: data.routes.length } : {}),
  };
}

/**
 * 备份持久化数据的字段由这里定义，文件和去重哈希共用。
 * @param {Partial<import('../types').BackupPackage['data']> | null} [data]
 * @param {Record<string, any> | null} [prefs]
 * @returns {import('../types').BackupPackage['data']}
 */
export function buildBackupData(data, prefs) {
  return {
    records: Array.isArray(data?.records) ? data.records : [],
    trips: Array.isArray(data?.trips) ? data.trips : [],
    focusSessions: Array.isArray(data?.focusSessions) ? data.focusSessions : [],
    ...(data?.plans ? { plans: data.plans } : {}),
    ...(data?.routes ? { routes: data.routes } : {}),
    prefs: prefs && typeof prefs === 'object' ? prefs : {},
  };
}

/**
 * 组装完整备份包（明文对象，调用方负责序列化）
 * @param {Partial<import('../types').BackupPackage['data']>} [data]
 * @param {Record<string, any>} [prefs]
 * @param {{ createdAt?: string, device?: string }} [meta]
 * @returns {import('../types').BackupPackage}
 */
export function buildPackage(data, prefs, meta = {}) {
  const payload = buildBackupData(data, prefs);
  return {
    app: BACKUP_APP,
    v: payload.plans ? BACKUP_V : payload.routes ? 2 : 1,
    createdAt: meta.createdAt || new Date().toISOString(),
    device: meta.device || '',
    counts: extractCounts(payload),
    data: payload,
  };
}

// 时间和主键在写入前验证，避免 SQLite 类型转换改变记录。
function validTime(value) {
  return Number.isSafeInteger(value) && Math.abs(value) <= 8640000000000000;
}

function isRowArray(arr) {
  return Array.isArray(arr) && arr.every(
    (r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id.trim() && validTime(r.timestamp)
  );
}

/**
 * 导入校验。返回 { ok:true, pkg } 或 { ok:false }。
 * 统一失败语义（UI 提示「这不是 TimeFlow 备份文件，请重新选择」）：
 * - 损坏 JSON / 非对象
 * - 旧版加密包（含 ciphertext，app:'TimeFlow' 大写也一并拒掉）
 * - 未来版本（仅支持 1、2、3）
 * - data 字段类型不符
 * @param {unknown} raw
 * @returns {{ ok: true, pkg: import('../types').BackupPackage } | { ok: false, pkg?: undefined }}
 */
export function validatePackage(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch (e) { return { ok: false }; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false };
  const pkg = /** @type {any} */ (obj);
  if (pkg.app !== BACKUP_APP || (pkg.v !== 1 && pkg.v !== 2 && pkg.v !== BACKUP_V)) return { ok: false };
  const d = pkg.data;
  if (!d || typeof d !== 'object') return { ok: false };
  if (pkg.v >= 2) {
    if (!Array.isArray(d.routes) || pkg.counts?.routes !== d.routes.length ||
        !d.routes.every(validRoute) || new Set(d.routes.map(r => r.id)).size !== d.routes.length) return { ok: false };
  } else if ('routes' in d || pkg.counts?.routes != null) return { ok: false };
  if (!isRowArray(d.records) || !isRowArray(d.focusSessions)) return { ok: false };
  if (pkg.v === 3) {
    if (!validPlans(d.plans,d.focusSessions) || pkg.counts?.plans !== d.plans.length) return { ok:false };
  } else if ('plans' in d || pkg.counts?.plans != null) return { ok:false };
  // trips 使用 startTs，另外两张业务表使用 timestamp。
  if (!Array.isArray(d.trips) || !d.trips.every((t) => t && typeof t === 'object' && typeof t.id === 'string' && t.id.trim() && validTime(t.startTs))) {
    return { ok: false };
  }
  if (d.prefs != null && (typeof d.prefs !== 'object' || Array.isArray(d.prefs))) return { ok: false };
  if (typeof pkg.createdAt !== 'string' || !Number.isFinite(Date.parse(pkg.createdAt)) || !pkg.counts) return { ok: false };
  for (const [table, key] of [['records', 'records'], ['trips', 'trips'], ['focusSessions', 'focus']]) {
    const ids = new Set();
    if (pkg.counts[key] !== d[table].length) return { ok: false };
    for (const row of d[table]) {
      if (ids.has(row.id)) return { ok: false };
      ids.add(row.id);
    }
  }
  const text = value => value == null || typeof value === 'string';
  const optionalTime = value => value == null || validTime(value);
  const flag = value => value == null || typeof value === 'boolean' || value === 0 || value === 1;
  if (d.trips.some(t => !text(t.name) || !optionalTime(t.createdAt) || !optionalTime(t.endTs) ||
        !flag(t.isActive) || (t.endTs != null && (t.isActive || t.endTs < t.startTs))) ||
      d.records.some(r => !text(r.locationName) || !text(r.locationSource) ||
        (r.mode != null && !TRANSPORT_MODES.includes(r.mode)) ||
        (r.lat == null) !== (r.lng == null) ||
        (r.lat != null && (!Number.isFinite(r.lat) || Math.abs(r.lat) > 90 ||
          !Number.isFinite(r.lng) || Math.abs(r.lng) > 180))) ||
      d.focusSessions.some(f => !text(f.goalName) || !text(f.category) || !text(f.note) || !flag(f.partial))) return { ok: false };
  const profile = d.prefs?.[PROFILE_KEY];
  if (profile != null && (typeof profile !== 'string' || !parseProfile(profile))) return { ok: false };
  const trips = new Set(d.trips.map(t => t.id));
  if (d.records.some(r => !trips.has(r.tripId)) || d.trips.filter(t => t.isActive).length > 1 ||
      d.focusSessions.some(f => !Number.isSafeInteger(f.duration) || f.duration < 0) ||
      PREF_KEYS.some(key => d.prefs?.[key] != null && typeof d.prefs[key] !== 'string')) return { ok: false };
  return { ok: true, pkg: /** @type {import('../types').BackupPackage} */ (pkg) };
}
