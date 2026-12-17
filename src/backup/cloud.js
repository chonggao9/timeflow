// @ts-check
// WebDAV 云端副本：精简客户端（手写 fetch，Basic Auth）。
// 两个 SecureStore 槽位交替写入，状态落盘时才切换整组连接参数。
import * as SecureStore from 'expo-secure-store';
import { getBackupState, updateBackupState } from './state';
import CryptoJS from 'crypto-js';
import { fetchWithTimeout } from '../utils/withTimeout';
import { parseBackupFilename } from './format';
import { planCloudPrune } from './plan';

const SLOT = 'timeflow_webdav_config_';
export const REMOTE_FOLDER = 'timeflow';
const TIMEOUT_MS = 15000;         // 探测/小请求
const UPLOAD_TIMEOUT_MS = 60000;  // PUT 大文件（蜂窝网络下留足余量，避免假失败）

export async function getCloudConfig(state = null) {
  const { cloudSlot, cloudRevision } = state || await getBackupState();
  if (cloudSlot == null) return { url: '', username: '', password: '' };
  const raw = await SecureStore.getItemAsync(SLOT + cloudSlot);
  const cfg = raw && JSON.parse(raw);
  if (!cfg || cfg.revision !== cloudRevision) throw new Error('CONFIG');
  return cfg;
}

export function saveCloudConfig({ url, username, password }) {
  return updateBackupState(async state => {
    const revision = state.cloudRevision + 1;
    const slot = state.cloudSlot === 0 ? 1 : 0;
    const cfg = { url: base(url), username: username.trim(), password, revision };
    await SecureStore.setItemAsync(SLOT + slot, JSON.stringify(cfg));
    return { ...state, cloudEnabled: true, cloudRevision: revision, cloudSlot: slot,
      lastCloudHash: null, lastCloudFingerprint: null, lastCloudAt: null, lastCloudError: null, pendingUpload: null };
  });
}

function authHeader(username, password) {
  const raw = `${username}:${password}`;
  return `Basic ${CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse(raw))}`;
}

function base(url) {
  return (url || '').trim().replace(/\/+$/, '');
}

async function request(targetUrl, cfg, method, body, extraHeaders = {}, timeoutMs = TIMEOUT_MS) {
  if (!cfg.url || !cfg.username || !cfg.password) {
    throw Object.assign(new Error('webdav not configured'), { code: 'CONFIG' });
  }
  return fetchWithTimeout(targetUrl, {
    method,
    headers: { Authorization: authHeader(cfg.username, cfg.password), ...extraHeaders },
    body,
  }, timeoutMs);
}

function classify(res) {
  if (res.status === 401 || res.status === 403) return 'AUTH';
  if (res.status === 507) return 'QUOTA';
  if (res.status === 404) return 'NOT_FOUND';
  return 'SERVER';
}

/**
 * 测试连接：PROPFIND Depth 0 探测根地址。
 * 返回 { ok:true } | { ok:false, reason:'AUTH'|'NET'|'NOT_FOUND'|'SERVER' }
 */
export async function testConnection(url, username, password) {
  const cfg = { url: base(url), username: (username || '').trim(), password: password || '' };
  try {
    const res = await request(cfg.url, cfg, 'PROPFIND', undefined, { Depth: '0' });
    if (res.ok) return { ok: true };
    return { ok: false, reason: classify(res) };
  } catch (e) {
    return { ok: false, reason: 'NET' };
  }
}

// 解析 PROPFIND 多状态 XML：只认「当前命名规范」的文件（legacy 天然被过滤，永不触碰）。
// 命名空间前缀可有可无（部分服务器用默认 xmlns 返回无前缀标签）。
const NS = '(?:[A-Za-z0-9_.-]+:)?';
const RESPONSE_RE = new RegExp(`<${NS}response[\\s>][\\s\\S]*?</${NS}response\\s*>`, 'gi');
const HREF_RE = new RegExp(`<${NS}href[^>]*>([^<]+)</${NS}href\\s*>`, 'i');

function parsePropfind(xmlText) {
  const out = [];
  if (!xmlText) return out;
  const blocks = xmlText.match(RESPONSE_RE) || [];
  for (const block of blocks) {
    const hrefMatch = block.match(HREF_RE);
    if (!hrefMatch) continue;
    let cleanHref = hrefMatch[1].trim();
    try { cleanHref = decodeURIComponent(cleanHref); } catch (e) { /* 含裸 % 的 href：按原样用 */ }
    cleanHref = cleanHref.replace(/\/+$/, '');
    const name = cleanHref.split('/').pop();
    const meta = parseBackupFilename(name);
    if (!meta) continue; // 非当前格式（含 legacy/目录自身）：跳过
    out.push({ name, at: meta.at });
  }
  return out;
}

/**
 * 上传一份本机备份到 {base}/timeflow/，并把云端轮转到最近 3 份。
 * 失败抛出带 code 的 Error（CONFIG/AUTH/QUOTA/NET/SERVER），调用方记 CLOUD_FAIL。
 */
export async function uploadBackup(name, content, state) {
  const cfg = await getCloudConfig(state);
  const folderUrl = base(cfg.url) + '/' + REMOTE_FOLDER;
  let res;
  try {
    // 确保 timeflow/ 目录存在（已存在时 MKCOL 返回 405，视为成功）
    res = await request(folderUrl, cfg, 'PROPFIND', undefined, { Depth: '0' });
    if (!res.ok && res.status === 404) {
      const mk = await request(folderUrl, cfg, 'MKCOL');
      if (!mk.ok && mk.status !== 405) {
        throw Object.assign(new Error('MKCOL failed'), { code: classify(mk) });
      }
    } else if (!res.ok) {
      throw Object.assign(new Error('folder probe failed'), { code: classify(res) });
    }

    const current = await getBackupState();
    if (!current.cloudEnabled || current.cloudRevision !== cfg.revision) throw new Error('CONFIG');
    // 上传（大文件用更长超时；同名重传即覆盖，不会产生重复）
    res = await request(`${folderUrl}/${encodeURIComponent(name)}`, cfg, 'PUT', content, {
      'Content-Type': 'application/json; charset=utf-8',
    }, UPLOAD_TIMEOUT_MS);
    if (!res.ok && res.status !== 201 && res.status !== 204) {
      throw Object.assign(new Error('PUT failed'), { code: classify(res) });
    }
  } catch (e) {
    if (e && e.code) throw e;
    throw Object.assign(new Error((e && e.message) || 'network error'), { code: e && e.message === 'timeout' ? 'NET' : 'SERVER' });
  }

  // 上传结果立即返回，队列在下一次 PUT 前完成轮转。
  return () => pruneRemote(cfg, folderUrl, name);
}

async function pruneRemote(cfg, folderUrl, name) {
  try {
    const list = await request(folderUrl, cfg, 'PROPFIND', undefined, { Depth: '1' });
    if (!list.ok) return;
    const entries = parsePropfind(await list.text());
    for (const stale of planCloudPrune(entries, name)) {
      try {
        const current = await getBackupState();
        if (!current.cloudEnabled || current.cloudRevision !== cfg.revision) return;
        await request(`${folderUrl}/${encodeURIComponent(stale)}`, cfg, 'DELETE');
      } catch (e) { /* 继续处理其他待清理文件 */ }
    }
  } catch (e) { /* 列表或响应体不可读时保留已上传副本 */ }
}
