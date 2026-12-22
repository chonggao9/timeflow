// @ts-check
import { Linking } from 'react-native';
import Constants from 'expo-constants';

// 版本台账：GitHub Releases。releases/latest 永远指向最新版，稳定不变。
// 每次发版 = 升 app.json 的 version + 打 tag + 把 APK 传成该 Release 的资产。
const REPO = 'chonggao9/timeflow';

// App 当前版本号（构建时注入到 expoConfig）
function getAppVersion() {
  return Constants?.expoConfig?.version || '1.0.0';
}

// "1.0.1" / "v1.0.1" -> [1,0,1]
/** @param {string} v */
function parseVersion(v) {
  return String(v).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
}
// 版本后缀，如 1.0.18-eas8 -> "eas8"。用于宽松规则：核心版本相同时，有后缀视为新版本。
/** @param {string} v */
function parseSuffix(v) {
  const s = String(v).replace(/^v/i, '');
  const i = s.indexOf('-');
  return i < 0 ? '' : s.slice(i + 1);
}

// 判断 a 是否比 b 新（宽松规则）：
// 1. 核心版本号逐段比较，大的新；
// 2. 核心相同但 a 带后缀、b 不带 → a 视为新（如 1.0.18-eas8 > 1.0.18）；
//    后缀都存在则按字典序判，都不带后缀则视为相同（无更新）。
/** @param {string} a @param {string} b */
function isNewer(a, b) {
  const A = parseVersion(a), B = parseVersion(b);
  const len = Math.max(A.length, B.length);
  for (let i = 0; i < len; i++) {
    const x = A[i] || 0, y = B[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  // 核心版本部分相同
  const sa = parseSuffix(a), sb = parseSuffix(b);
  if (sa && !sb) return true;      // a 有后缀 b 没有：如 1.0.18-eas8 vs 1.0.18
  if (sb && !sa) return false;     // b 有后缀 a 没有
  if (sa && sb) return sa !== sb;  // 都有后缀：不同后缀视为有新包
  return false;                    // 都不带后缀且核心相同 → 无更新
}

// 自动检查由启动流程静默处理错误，手动检查需要区分请求失败与确实没有新版。
export async function checkForUpdate({ manual = false } = {}) {
  if (__DEV__ && !manual) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'timeflow-app' },
      signal: controller.signal,
    }).catch(() => { throw new Error('UPDATE_NETWORK'); });
    if (!res.ok) throw new Error('UPDATE_SERVICE');
    const release = await res.json();
    const latestVersion = String(release.tag_name || '').replace(/^v/i, '');
    if (!/^\d+(?:\.\d+)*(?:[-+].+)?$/.test(latestVersion)) throw new Error('UPDATE_SERVICE');
    const current = getAppVersion();
    if (!isNewer(latestVersion, current)) return null;
    const asset = (release.assets || []).find(a => /\.apk$/i.test(a.name)) || (release.assets || [])[0];
    const downloadUrl = asset ? asset.browser_download_url : (release.html_url || '');
    return { currentVersion: current, latestVersion, downloadUrl, releaseUrl: release.html_url || downloadUrl };
  } finally {
    clearTimeout(timer);
  }
}

/** @param {NonNullable<Awaited<ReturnType<typeof checkForUpdate>>>} updateInfo */
export async function openUpdateUrl(updateInfo) {
  if (!updateInfo) return;
  const playUrl = 'market://details?id=com.chonggao.timeflow';
  try {
    const canOpenPlay = await Linking.canOpenURL(playUrl);
    if (canOpenPlay) {
      await Linking.openURL(playUrl);
      return;
    }
  } catch (e) {}

  const target = updateInfo.releaseUrl || updateInfo.downloadUrl;
  if (target) {
    await Linking.openURL(target).catch(() => {});
  }
}
