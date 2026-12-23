// @ts-check
// 持有番茄钟的 AsyncStorage 状态与旧键迁移。状态机保持纯函数。
import { createState, normalizeState, LEGACY_ACTIVE_KEY } from './engine.js';

/** @typedef {import('../types').PomodoroState} PomodoroState */

export const STATE_KEY = 'timeflow_pomodoro_state';

let storageImpl = null;
/** @type {PomodoroState | null} */
let pendingState = null;
let pendingIo = Promise.resolve();

function storage() {
  if (!storageImpl) {
    storageImpl = require('@react-native-async-storage/async-storage').default;
  }
  return storageImpl;
}

// 纯 Node 测试注入 AsyncStorage 适配器。
export function __useStorage(mock) {
  storageImpl = mock;
  pendingState = null;
}

/**
 * 一个 JS 运行时内的读取、迁移和写入共用队列。
 * @template T
 * @param {() => Promise<T>} operation
 */
function withStateIo(operation) {
  const result = pendingIo.then(operation);
  pendingIo = result.then(() => {}, () => {});
  return result;
}

async function readJson(key) {
  const raw = await storage().getItem(key);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// 保留旧键供旧版本回退；今日专注条数用于初始化长休节奏。
async function migrateLegacy(now) {
  const legacy = await readJson(LEGACY_ACTIVE_KEY);
  if (!legacy) return null;
  let completedToday = 0;
  try {
    const { getTodayFocusSessions } = require('../storage/store');
    const sessions = await getTodayFocusSessions();
    completedToday = Array.isArray(sessions) ? sessions.length : 0;
  } catch (e) {}
  return normalizeState(legacy, now, { completedToday });
}

/** @param {unknown} value */
function stateVersion(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
    ? value : 0;
}

/**
 * @param {PomodoroState} state
 * @param {number} previousVersion
 */
async function persistState(state, previousVersion) {
  const next = { ...state, updatedAt: Math.max(Date.now(), previousVersion + 1) };
  try {
    await storage().setItem(STATE_KEY, JSON.stringify(next));
    return { ok: true, state: next };
  } catch (e) {
    return { ok: false, state: next };
  }
}

/** @param {number} now */
function emptyState(now) {
  return { ...createState({ now }), updatedAt: 0 };
}

/** @param {number} now */
async function readState(now) {
  if (pendingState) return pendingState;
  const saved = await readJson(STATE_KEY);
  if (saved) return { ...normalizeState(saved, now), updatedAt: stateVersion(saved.updatedAt) };

  const migrated = await migrateLegacy(now);
  if (!migrated) return emptyState(now);
  const result = await persistState(migrated, 0);
  return result.ok ? result.state : { ...migrated, updatedAt: 0 };
}

/** @returns {Promise<PomodoroState>} */
export function loadState(now = Date.now()) {
  return withStateIo(() => readState(now).catch(() => emptyState(now)));
}

/** 显式保存失败时保留最新会话并通知界面，重试只写当前待存状态。
 * @param {PomodoroState} state
 */
export function saveState(state) {
  return withStateIo(async () => {
    const saved = await readJson(STATE_KEY).catch(() => null);
    const previous = Math.max(stateVersion(saved?.updatedAt), stateVersion(state.updatedAt), stateVersion(pendingState?.updatedAt));
    const result = await persistState(state, previous);
    pendingState = result.ok ? null : result.state;
    if (!result.ok) throw new Error('STATE_WRITE');
    return result.state;
  });
}

export function retryPendingState() {
  return withStateIo(async () => {
    if (!pendingState) return;
    await storage().setItem(STATE_KEY, JSON.stringify(pendingState));
    pendingState = null;
  });
}

/**
 * 按版本比较并保存。仅在同一 JS 运行时提供原子性。
 * @param {number} expectedUpdatedAt
 * @param {(cur: PomodoroState) => PomodoroState} fn
 * @param {boolean} [keepOnFailure] 仅结算可暂存在内存，通知编号失败仍需取消。
 * @returns {Promise<{ok: boolean, state: PomodoroState, pendingWrite?: boolean}>}
 */
export function saveStateCAS(expectedUpdatedAt, fn, keepOnFailure = false) {
  return withStateIo(async () => {
    const now = Date.now();
    const current = await readState(now).catch(() => null);
    if (!current) return { ok: false, state: emptyState(now) };
    if (current.updatedAt !== expectedUpdatedAt) return { ok: false, state: current };
    const result = await persistState(fn(current), current.updatedAt);
    if (result.ok) pendingState = null;
    else if (keepOnFailure) {
      pendingState = result.state;
      return { ok: false, state: pendingState, pendingWrite: true };
    }
    return result.ok ? result : { ok: false, state: current };
  });
}
