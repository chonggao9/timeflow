// @ts-check
// 已决策「保持手动保存」：结算只推进状态机（completedToday++、模式循环、pendingHarvests 入队），
// 永不写 focus_sessions——落库仍由 App 收获页手动保存这一条路径（store.js 零改动）。
import { isEnded, settle } from './engine.js';
import { loadState, saveStateCAS } from './stateStore.js';
import { syncNotifications, cancelEndNotification } from './notifications.js';

// 惰性结算：已结束则迁移状态并按版本落盘。
// 返回 {state, harvested}；harvested 非空 = 本次调用完成了 focus 结算。
// 版本冲突不结算，写失败保留内存收获并提示重试。
// 未保存会话仍在 pendingHarvests 队列里，App 前台补显逻辑会消费。
export async function settleAndPersist(now = Date.now()) {
  const state = await loadState(now);
  if (!isEnded(state, now)) return { state, harvested: null };

  const { state: next, harvested } = settle(state, now);
  const result = await saveStateCAS(state.updatedAt, () => next, true);
  if (!result.ok && !result.pendingWrite) {
    return { state: result.state, harvested: null };
  }
  return { state: result.state, harvested, pendingWrite: result.pendingWrite };
}

/**
 * 对账只提交通知编号，过期排期不能覆盖更新的计时状态。
 * @param {import('../types').PomodoroState} state
 * @param {{title: string, body: string}} [texts]
 * @param {import('../types').PomodoroState | null} [prev]
 * @param {boolean} [refresh]
 */
export async function reconcileEndNotification(state, texts, prev = null, refresh = false) {
  const synced = await syncNotifications(state, texts, prev, refresh);
  if (refresh && state.running && state.notifId && synced.notifId === state.notifId) {
    // 同编号重排不写状态。若其间已经暂停或加时，清掉晚到的旧排期。
    const current = await loadState();
    if (current.notifId !== state.notifId) await cancelEndNotification(state);
    return current;
  }
  if (synced.notifId === state.notifId) return state;

  const result = await saveStateCAS(state.updatedAt, (current) => ({
    ...current, notifId: synced.notifId,
  }));
  if (!result.ok && synced.notifId && synced.notifId !== result.state.notifId) {
    await cancelEndNotification(synced);
  }
  return result.state;
}
