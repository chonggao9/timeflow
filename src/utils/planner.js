// @ts-check
/** @typedef {import('../types').Plan} Plan */
/** @typedef {import('../types').FocusSession} Focus */

import { localDateKey } from './dateUtils.js';
import { validHabitOptions } from './habits.js';
export const dayKey = localDateKey;

/** @param {string} day @param {number} delta */
export function shiftDay(day, delta) {
  const d = new Date(day + 'T12:00:00');
  return dayKey(d.setDate(d.getDate() + delta));
}

/** @param {Plan} row */
export function validPlan(row) {
  if (!row || (row.kind !== 'link' && (row.focusId || String(row.id).startsWith('focus:'))) || typeof row.id !== 'string' || !row.id.trim()) return false;
  const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  if (row.kind !== 'check' && row.kind !== 'manual' && row.kind !== 'link' && row.taskId) return false;
  const day = typeof row.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.day) && shiftDay(row.day,0) === row.day;
  const named = typeof row.name === 'string' && !!row.name.trim();
  if ([row.taskId,row.habitId,row.note,row.category,row.previous,row.forward].some(x => x != null && typeof x !== 'string') ||
      [row.star,row.archived,row.cancelled,row.done,row.countUp].some(x => x != null && typeof x !== 'boolean')) return false;
  switch (row.kind) {
    case 'task': return named && (row.original == null || integer(row.original,0,1440)) &&
      (row.order == null || Number.isSafeInteger(row.order)) && (day || row.day === '') && integer(row.minutes,0,1440) &&
      (row.start == null || (integer(row.start,0,1439) && integer(row.span,1,1440-Number(row.start))));
    case 'habit': return named && day && (!row.archived || (typeof row.until==='string' && shiftDay(row.until,0)===row.until)) && ['minutes','times','once'].includes(row.unit || '') &&
      integer(row.goal,1,1440) && Array.isArray(row.days) && !!row.days.length && row.days.every(n=>integer(n,0,6)) &&
      validHabitOptions(row);
    case 'manual': return day && integer(row.minutes,1,1440);
    case 'check': return day && !!row.habitId && row.id === 'check:'+row.day+':'+row.habitId && integer(row.amount,0,row.minutesUnit ? 86400 : 1440);
    case 'link': return typeof row.focusId === 'string' && !!row.focusId && row.id === 'focus:' + row.focusId;
    default: return false;
  }
}

/** @param {Plan[]} rows @param {Focus[]} sessions */
export function validPlans(rows, sessions) {
  if (!Array.isArray(rows) || !rows.every(validPlan)) return false;
  const all = new Map(rows.map(r => [r.id,r]));
  const ids = new Set(sessions.map(s => s.id));
  return all.size === rows.length && rows.every(r =>
    (!r.taskId || all.get(r.taskId)?.kind === 'task') &&
    (!r.habitId || (all.get(r.habitId)?.kind === 'habit' && (r.kind === 'check' || all.get(r.habitId)?.unit === 'minutes'))) &&
    (!r.previous || (all.get(r.previous)?.kind === 'task' && all.get(r.previous)?.forward === r.id)) &&
    (!r.forward || (all.get(r.forward)?.kind === 'task' && all.get(r.forward)?.previous === r.id)) &&
    (r.kind !== 'link' || ids.has(r.focusId || "")));
}

/** 单位为秒，次数型习惯保留次数。@param {Plan[]} plans @param {Focus[]} sessions @param {string} day */
export function dayTotals(plans, sessions, day) {
  const tasks = new Map(), habits = new Map(), links = new Map();
  let focus = 0, manual = 0, planned = 0, countUp = 0;
  function credit(row, seconds) {
    if (row.taskId) tasks.set(row.taskId, (tasks.get(row.taskId) || 0) + seconds);
    if (row.habitId) habits.set(row.habitId, (habits.get(row.habitId) || 0) + seconds);
  }
  for (const row of plans) {
    if (row.kind === 'link') links.set(row.focusId,row);
    if (row.day !== day) continue;
    if (row.kind === 'manual') {
      const seconds = Number(row.minutes)*60;
      manual += seconds;
      credit(row, seconds);
    }
    if (row.kind === 'check') credit(row, row.amount);
  }
  for (const s of sessions) {
    if (dayKey(s.timestamp) !== day) continue;
    focus += s.duration;
    const link = links.get(s.id);
    if (link?.countUp) countUp++;
    if (link?.taskId) planned += s.duration;
    if (link) credit(link,s.duration);
  }
  return {tasks, habits, focus, manual, planned, countUp};
}

/** 跨日汇总沿顺延链回溯，每次投入只计入原关联项。
 * @param {Plan[]} plans @param {{id:string,duration:number}[]} linked @param {Plan} task */
export function taskTotal(plans, linked, task) {
  const byId = new Map(plans.map(r=>[r.id,r]));
  const ids = new Set();
  let entry = task;
  while (entry && !ids.has(entry.id)) {
    ids.add(entry.id);
    if (!entry.previous) break;
    const previous = byId.get(entry.previous);
    if (!previous) break;
    entry=previous;
  }
  let seconds=0;
  for (const row of linked) {
    if (ids.has(byId.get('focus:'+row.id)?.taskId)) seconds+=row.duration;
  }
  for (const row of plans) {
    if (row.kind==='manual' && ids.has(row.taskId)) seconds+=Number(row.minutes)*60;
  }
  return seconds;
}
