// @ts-check
import { formatLocalTime, localDateKey } from './dateUtils.js';
import { translations } from '../i18n/translations.js';

const legacyNames = new Set(Object.values(translations).map(dict => dict['home.unnamedFocus']));
const UNNAMED_FOCUS_GOAL = '未命名专注';

/** @param {string | null | undefined} goalName */
export function focusGoalGroup(goalName) {
  return (goalName || UNNAMED_FOCUS_GOAL).trim();
}

/** @param {string | null | undefined} name */
export function isUnnamedFocus(name) {
  const value = name?.trim();
  return !value || legacyNames.has(value) || value.toLowerCase() === 'unnamed focus';
}

/**
 * 仅提交实际修改的字段，避免把本地化的分类或占位文案存成任务名。
 * @param {Pick<import('../types').FocusSession, 'goalName' | 'category'>} original
 * @param {string | null} category
 * @param {string} draft
 */
export function focusEditPatch(original, category, draft) {
  const name = draft.trim();
  const previous = isUnnamedFocus(original.goalName) ? '' : original.goalName?.trim();
  return {
    ...(category !== original.category ? { category } : {}),
    ...(name !== previous ? { goalName: name || null } : {}),
  };
}

/**
 * @param {(key: string, params: { time: string }) => string} t
 * @param {number} now
 * @param {number} endAt
 */
export function focusEndLabel(t, now, endAt) {
  const sameDay = localDateKey(now) === localDateKey(endAt);
  return t(sameDay ? 'pomodoro.endsToday' : 'pomodoro.endsTomorrow', { time: formatLocalTime(endAt) });
}
