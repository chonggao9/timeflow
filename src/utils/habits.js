// @ts-check
import { DAY_MS, localDateKey } from './dateUtils.js';

/** @typedef {import('../types').Plan} Plan */
/** @typedef {{focus:number, manual:number, check:number, amount:number}} Entry */
/** @typedef {Map<string,Entry>} Log */

export const habitIcons = ['book-outline','water-outline','sunny-outline','walk-outline','create-outline',
  'leaf-outline','moon-outline','school-outline','star-outline'];
export const periods = ['any','morning','daytime','evening'];
export const milestones = [7,30,100];
export const reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/;

/** @param {Plan} h */
export function validHabitOptions(h) {
  if (h.habitIcon != null && !habitIcons.includes(h.habitIcon)) return false;
  if (h.habitColor != null && !(Number.isInteger(h.habitColor) && h.habitColor>=0 && h.habitColor<6)) return false;
  if (h.period != null && !periods.includes(h.period)) return false;
  if (h.reminder != null && (typeof h.reminder!=='string' || !reminderTime.test(h.reminder))) return false;
  if (h.paused != null && typeof h.paused!=='boolean') return false;
  if (h.priorRules == null) return true;
  let start=h.day || '';
  return Array.isArray(h.priorRules) && h.priorRules.every(rule=>{
    if (!rule || typeof rule.until!=='string' || rule.until<=start ||
        !/^\d{4}-\d{2}-\d{2}$/.test(rule.until) || localDateKey(Date.parse(rule.until+'T12:00:00'))!==rule.until ||
        !Number.isInteger(rule.goal) || rule.goal<1 || rule.goal>1440 ||
        !Array.isArray(rule.days) || !rule.days.every(n=>Number.isInteger(n) && n>=0 && n<=6)) return false;
    start=rule.until;
    return true;
  });
}

/** 返回当天目标，未排期为 0。时长按秒计算。@param {Plan} h @param {string} day */
export function habitTarget(h,day) {
  if (!h?.day || day<h.day) return 0;
  const rule=h.priorRules?.find(r=>day<r.until);
  if (!rule && (h.paused || (h.archived && day>=String(h.until)))) return 0;
  const days=rule?.days ?? h.days;
  if (!days?.includes(new Date(day+'T12:00:00').getDay())) return 0;
  return (rule?.goal ?? Number(h.goal))*(h.unit==='minutes'?60:1);
}

/** 保留变更日前的排期，同一天多次调整只记录一次。@param {Plan} old @param {Plan} next @param {string} today @returns {Plan} */
export function reviseHabit(old,next,today) {
  const priorRules=[...(old.priorRules || [])];
  const start=priorRules.at(-1)?.until ?? old.day;
  if (!start || start>=today || (old.goal===next.goal && old.days?.join()===next.days?.join() &&
      !!old.paused===!!next.paused && !!old.archived===!!next.archived)) return next;
  // 旧版归档只有截止日期，恢复时补齐此前休息区间。
  if (old.archived && old.until && old.until<today && old.until>start) {
    priorRules.push({until:old.until,days:old.days || [],goal:Number(old.goal)});
  }
  priorRules.push({until:today,days:old.paused || old.archived ? [] : old.days || [],goal:Number(old.goal)});
  return {...next,priorRules};
}

/** 一次遍历关联记录，避免逐日扫描整份快照。
 * @param {Plan[]} plans @param {{id:string,timestamp:number,duration:number}[]} sessions
 * @returns {Map<string,Log>} */
export function habitLogs(plans,sessions) {
  const logs=new Map(), links=new Map();
  function add(id,day,key,value) {
    if (!id || !day || !value) return;
    if (!logs.has(id)) logs.set(id,new Map());
    const log=logs.get(id);
    const entry=log.get(day) || {focus:0,manual:0,check:0,amount:0};
    entry[key]+=value;
    entry.amount+=value;
    log.set(day,entry);
  }
  for (const row of plans) {
    if (!row.habitId) continue;
    if (row.kind==='link') links.set(row.focusId,row.habitId);
    if (row.kind==='check') add(row.habitId,row.day,'check',row.amount);
    if (row.kind==='manual') add(row.habitId,row.day,'manual',Number(row.minutes)*60);
  }
  for (const session of sessions) {
    if (links.has(session.id)) add(links.get(session.id),localDateKey(session.timestamp),'focus',session.duration);
  }
  return logs;
}

/** 按日历序号计计划日，整周一次累计，不受夏令时影响。
 * @param {string} first @param {string} end @param {number[]} days */
function scheduled(first,end,days) {
  const start=Date.parse(first);
  const count=(Date.parse(end)-start)/DAY_MS;
  if (count<=0) return 0;
  const weekday=new Date(start).getUTCDay();
  let total=Math.floor(count/7)*new Set(days).size;
  for (let i=0;i<count%7;i++) if (days.includes((weekday+i)%7)) total++;
  return total;
}

/** @param {Plan} h @param {Log|undefined} log @param {string} today */
export function habitStats(h,log,today) {
  let first=String(h.day), total=0, completed=0, streak=0, best=0;
  const dates=[...(log?.keys() || [])].filter(d=>d<=today).sort();
  const sum=dates.reduce((n,d)=>n+(log?.get(d)?.amount || 0),0);
  const rules=[...(h.priorRules || []),{
    until:h.archived ? String(h.until) : '9999-12-31',days:h.paused?[]:h.days || [],goal:Number(h.goal)
  }];
  let index=0, last=0;
  for (const rule of rules) {
    if (first>today) break;
    const end=rule.until<today?rule.until:today;
    while (index<dates.length && dates[index]<rule.until) {
      const d=dates[index++];
      const amount=log?.get(d)?.amount || 0;
      const goal=habitTarget(h,d);
      if (!goal || amount<goal) continue;
      const position=total+scheduled(first,d,rule.days)+1;
      streak=position===last+1?streak+1:1;
      best=Math.max(best,streak);
      last=position;
      completed++;
    }
    total+=scheduled(first,end,rule.days);
    first=rule.until;
  }
  const target=habitTarget(h,today);
  const pending=target && (log?.get(today)?.amount || 0)<target;
  if (target) total++;
  if (last<total-(pending?1:0)) streak=0;
  return {total,completed,streak,best,sum,rate:total?Math.round(completed*100/total):0};
}
