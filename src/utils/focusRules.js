// @ts-check
export const UNNAMED_FOCUS_GOAL = '未命名专注';

/** @param {string | null | undefined} goalName */
export function focusGoalGroup(goalName) {
  return (goalName || UNNAMED_FOCUS_GOAL).trim();
}
