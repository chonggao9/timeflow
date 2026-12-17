// @ts-check
// backupState：唯一持久化状态对象 + useBackupState Hook + 界面四态推导。
// 界面状态（ok/stale/empty/failed）由本对象派生，不落盘。
import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const STATE_STORAGE_KEY = 'timeflow_backup_state';
export const STALE_MS = 7 * 24 * 60 * 60 * 1000; // 超过 7 天未成功 → stale

// sv 为状态结构版本：旧版（口令/needConfirm 时代）无此字段或结构不符 → 直接重置
const STATE_SV = 3;

export const DEFAULT_STATE = {
  sv: STATE_SV,
  lastSuccessAt: null,       // 最近一次本机备份成功时间
  lastCounts: null,          // { records, focus, trips }
  lastError: null,           // null | { code: 'NO_SPACE'|'WRITE_FAIL', at }（仅本机备份失败）
  lastCloudError: null,      // null | { code, at }（云端上传失败；本机备份仍是成功，不进四态推导）
  autoEnabled: true,         // 自动备份总开关，默认开
  cloudEnabled: false,       // 云端副本，默认关
  lastShare: null,           // 仅记录打开分享面板和所选版本，无法确认目标是否保存
  lastName: null,
  lastCloudHash: null,
  lastCloudAt: null,
  cloudRevision: 0,
  cloudSlot: null,
  pendingUpload: null,
  lastFingerprint: null,
  lastCloudFingerprint: null,
  // 内部运行字段（非 UI 语义）：
  lastHash: null,            // 上一份备份的内容哈希，用于跳过无变化备份
  lastAutoAt: null,          // 最近一次 auto 备份成功日，用于「每天最多一次」
};

let cachedState = null;
let loadingState = null;
let pendingUpdate = Promise.resolve();
const listeners = new Set();

function notifyListeners() {
  for (const fn of listeners) {
    try { fn(cachedState); } catch (e) {}
  }
}

// 界面状态推导：failed > empty > stale > ok
export function deriveUiStatus(state) {
  if (state?.lastError) return 'failed';
  if (!state?.lastSuccessAt) return 'empty';
  if (Date.now() - state.lastSuccessAt > STALE_MS) return 'stale';
  return 'ok';
}

function withDerived(raw) {
  return { ...raw, uiStatus: deriveUiStatus(raw) };
}

export async function getBackupState() {
  if (!cachedState) {
    loadingState ??= (async () => {
      try {
        const rawStr = await AsyncStorage.getItem(STATE_STORAGE_KEY);
        const parsed = rawStr ? JSON.parse(rawStr) : null;
        // 自动备份是用户设置，独立于备份索引版本。
        cachedState = parsed?.sv === STATE_SV ? { ...DEFAULT_STATE, ...parsed } : { ...DEFAULT_STATE, autoEnabled: parsed?.autoEnabled !== false };
      } catch (e) {
        loadingState = null;
        throw e;
      }
    })();
    await loadingState;
  }
  return withDerived(cachedState);
}

export function updateBackupState(updater) {
  // 前台操作和调度器顺序读取前一次更新，避免并发覆盖彼此的字段。
  const write = pendingUpdate.then(async () => {
    const current = await getBackupState();
    const next = typeof updater === 'function' ? await updater(current) : { ...current, ...updater };
    // uiStatus 为派生展示字段，不属于持久化契约。
    const { uiStatus, ...persisted } = next;
    if (next === current) return current;
    const saved = { ...DEFAULT_STATE, ...persisted, sv: STATE_SV };
    await AsyncStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(saved));
    cachedState = saved;
    notifyListeners();
    return withDerived(cachedState);
  });
  pendingUpdate = write.catch(() => {});
  return write;
}

// 供组件使用的响应式 Hook
export function useBackupState() {
  const [state, setState] = useState(() => (cachedState ? withDerived(cachedState) : withDerived(DEFAULT_STATE)));

  useEffect(() => {
    let mounted = true;
    getBackupState().then((s) => { if (mounted) setState(s); }).catch(() => {});
    const handler = (s) => { if (mounted) setState(withDerived(s)); };
    listeners.add(handler);
    return () => { mounted = false; listeners.delete(handler); };
  }, []);

  return state;
}
