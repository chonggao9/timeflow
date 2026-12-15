// @ts-check
// 番茄结算编排：App 前台与 widget headless 共用。
// 已决策「保持手动保存」：结算只推进状态机（completedToday++、模式循环、pendingHarvests 入队），
// 永不写 focus_sessions——落库仍由 App 收获页手动保存这一条路径（store.js 零改动）。
import { isEnded, settle } from './engine.js';
import { loadState, saveStateCAS } from './stateStore.js';
import { syncNotifications, cancelEndNotification } from './notifications.js';

// 惰性结算：已结束则迁移状态并按版本落盘。
// 返回 {state, harvested}；harvested 非空 = 本次调用完成了 focus 结算，
// App 侧据此补显收获页（headless 侧忽略，仅状态推进）。
// 冲突或存取失败时返回可读状态（harvested:null），
// 未保存会话仍在 pendingHarvests 队列里，App 前台补显逻辑会消费。
export async function settleAndPersist(now = Date.now()) {
  const state = await loadState(now);
  if (!isEnded(state, now)) return { state, harvested: null };

  const { state: next, harvested } = settle(state, now);
  const result = await saveStateCAS(state.updatedAt, () => next);
  if (!result.ok) {
    return { state: result.state, harvested: null };
  }
  // 已排期的结束通知：到点 OS 自会弹出；结算后取消残留排期（如心跳兜底结算晚于 endAt）
  await cancelEndNotification(state);
  return { state: result.state, harvested };
}

/**
 * 对账只提交通知编号，过期排期不能覆盖更新的计时状态。
 * @param {import('../types').PomodoroState} state
 * @param {{title: string, body: string}} [texts]
 * @param {import('../types').PomodoroState | null} [prev]
 */
export async function reconcileEndNotification(state, texts, prev = null) {
  const synced = await syncNotifications(state, texts, prev);
  if (synced.notifId === state.notifId) return state;

  const result = await saveStateCAS(state.updatedAt, (current) => ({
    ...current, notifId: synced.notifId,
  }));
  if (!result.ok && synced.notifId && synced.notifId !== result.state.notifId) {
    await cancelEndNotification(synced);
  }
  return result.state;
}

/**
 * Widget 的变换先提交计时状态，成功后再处理通知副作用。
 * @param {import('../types').PomodoroState} base
 * @param {import('../types').PomodoroState} next
 * @param {{title: string, body: string}} [texts]
 */
export async function commitPomodoroTransition(base, next, texts) {
  const result = await saveStateCAS(base.updatedAt, () => next);
  if (!result.ok) return result.state;
  return reconcileEndNotification(result.state, texts, base);
}
