// @ts-check
import { buildTrendBuckets } from './trendBuckets.js';
import { normalizeCategory } from './focusCategories.js';
import { startOfDay, startOfWeek, startOfMonth } from './dateUtils.js';

export { startOfDay, startOfWeek, startOfMonth } from './dateUtils.js';
export { computeTravelTrendBars } from './travelInsights.js';

// ---------------- 洞察与统计优化核心纯函数 (无 RN 依赖) ----------------

/**
 * S3 同进度公平环比对比：
 * - today: 昨天 00:00 到 昨天同一时刻
 * - week: 上周一 00:00 到 上周同一星期几同一时刻
 * - month: 上月1日 00:00 到 上月同日同一时刻
 * - all: 不对比 (growthRate: null)
 * - 上期为 0: growthRate: null (显示 —, 绝不编造 +100%)
 */
export function computeLikeForLikeProgress(records = [], range = 'week', nowInput = new Date()) {
  const now = new Date(nowInput);
  const nowTs = now.getTime();

  let curStart, curEnd, prevStart, prevEnd, daysCount;

  if (range === 'today') {
    const curStartD = startOfDay(now);
    curStart = curStartD.getTime();
    curEnd = nowTs;

    const prevStartD = new Date(curStartD);
    prevStartD.setDate(prevStartD.getDate() - 1);
    prevStart = prevStartD.getTime();

    const prevEndD = new Date(now);
    prevEndD.setDate(prevEndD.getDate() - 1);
    prevEnd = prevEndD.getTime();
    daysCount = 1;
  } else if (range === 'week') {
    const curStartD = startOfWeek(now);
    curStart = curStartD.getTime();
    curEnd = nowTs;

    const prevStartD = new Date(curStartD);
    prevStartD.setDate(prevStartD.getDate() - 7);
    prevStart = prevStartD.getTime();

    const prevEndD = new Date(now);
    prevEndD.setDate(prevEndD.getDate() - 7);
    prevEnd = prevEndD.getTime();
    daysCount = now.getDay() || 7;
  } else if (range === 'month') {
    const curStartD = startOfMonth(now);
    curStart = curStartD.getTime();
    curEnd = nowTs;

    const prevStartD = new Date(curStartD.getFullYear(), curStartD.getMonth() - 1, 1);
    prevStart = prevStartD.getTime();

    // 上月同日同一时刻（若上月天数少于当前日期，取上月最后一天同时刻）
    const targetDay = now.getDate();
    const daysInPrevMonth = new Date(curStartD.getFullYear(), curStartD.getMonth(), 0).getDate();
    const safeDay = Math.min(targetDay, daysInPrevMonth);
    const prevEndD = new Date(curStartD.getFullYear(), curStartD.getMonth() - 1, safeDay, now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
    prevEnd = prevEndD.getTime();
    daysCount = now.getDate();
  } else {
    // 'all'
    const sorted = (records || []).slice().sort((a, b) => a.timestamp - b.timestamp);
    const firstTs = sorted.length > 0 ? sorted[0].timestamp : startOfDay(now).getTime();
    curStart = firstTs;
    curEnd = nowTs;
    prevStart = 0;
    prevEnd = 0;
    const diffDays = Math.max(1, Math.ceil((nowTs - firstTs) / (24 * 3600 * 1000)));
    daysCount = diffDays;
  }

  const curRecords = (records || []).filter(r => r.timestamp >= curStart && r.timestamp <= curEnd);
  const prevRecords = prevStart > 0 ? (records || []).filter(r => r.timestamp >= prevStart && r.timestamp < prevEnd) : [];

  const curTotalSec = curRecords.reduce((sum, r) => sum + (Number(r.duration) || 0), 0);
  const prevTotalSec = prevRecords.reduce((sum, r) => sum + (Number(r.duration) || 0), 0);

  let growthRate = null;
  let canCompare = false;

  if (range !== 'all' && prevTotalSec > 0) {
    growthRate = Math.round(((curTotalSec - prevTotalSec) / prevTotalSec) * 100);
    canCompare = true;
  }

  return {
    curStart,
    curEnd,
    prevStart,
    prevEnd,
    curRecords,
    prevRecords,
    curTotalSec,
    prevTotalSec,
    growthRate,
    canCompare,
    daysCount,
  };
}

/**
 * 决策 1 (收窄范围)：专注指标纯函数计算
 * - 番茄数只统计完整番茄 (partial === 0)
 * - 时长统计全部
 * - 暴露 partialCount (提前结束次数)
 * - 暴露 maxSessionSec (最长单次)
 * @param {Array<import('../types').FocusSession & { startTime?: number, taskName?: string }>} [focusRecords]
 * @param {number | string} [daysCountOrRange]
 * @param {Date} [nowInput]
 */
export function computeFocusMetrics(focusRecords = [], daysCountOrRange = 1, nowInput = new Date()) {
  const allList = Array.isArray(focusRecords) ? focusRecords : [];
  let filteredRecords = allList;
  let daysCount = typeof daysCountOrRange === 'number' ? Math.max(1, daysCountOrRange) : 1;
  let growthRate = null;
  let canCompare = false;

  // 如果第二个参数是时间范围字符串 ('today' | 'week' | 'month' | 'all')
  if (typeof daysCountOrRange === 'string') {
    const progress = computeLikeForLikeProgress(allList, daysCountOrRange, nowInput);
    filteredRecords = progress.curRecords || [];
    growthRate = progress.growthRate;
    canCompare = progress.canCompare;
    daysCount = progress.daysCount;
  }

  let totalDurationSec = 0;
  let completedPomodoros = 0;
  let partialCount = 0;
  let maxSessionSec = 0;

  for (const r of filteredRecords) {
    const sec = Number(r.duration) || 0;
    totalDurationSec += sec;
    if (r.partial) {
      partialCount++;
    } else {
      completedPomodoros++;
    }
    if (sec > maxSessionSec) {
      maxSessionSec = sec;
    }
  }

  const dailyAvgSec = Math.round(totalDurationSec / Math.max(1, daysCount));
  const avgPomodoroMin = completedPomodoros > 0
    ? Math.round(
        (filteredRecords.filter(r => !r.partial).reduce((s, r) => s + (Number(r.duration) || 0), 0) / completedPomodoros) / 60
      )
    : 0;

  // 黄金时段分布 (上午 6-12, 下午 12-18, 晚上 18-24, 深夜 0-6)
  const periods = [
    { key: 'morning', label: '上午', span: '6–12 点', sec: 0 },
    { key: 'afternoon', label: '下午', span: '12–18 点', sec: 0 },
    { key: 'evening', label: '晚上', span: '18–24 点', sec: 0 },
    { key: 'lateNight', label: '深夜', span: '0–6 点', sec: 0 },
  ];
  for (const r of filteredRecords) {
    const ts = r.timestamp || r.startTime || 0;
    if (!ts) continue;
    const h = new Date(ts).getHours();
    const sec = Number(r.duration) || 0;
    if (h >= 6 && h < 12) periods[0].sec += sec;
    else if (h >= 12 && h < 18) periods[1].sec += sec;
    else if (h >= 18 && h < 24) periods[2].sec += sec;
    else periods[3].sec += sec;
  }
  const peakPeriod = [...periods].sort((a, b) => b.sec - a.sec)[0];

  // 分类分布与 Top 5 任务
  const catMap = new Map();
  catMap.set('uncategorized', {
    key: 'uncategorized',
    name: '未分类',
    color: '#B8AFA8',
    sec: 0,
    count: 0,
    tasks: new Map(),
  });
  const STANDARD_CATS = [
    { key: 'work', name: '工作', color: '#3A62D8' },
    { key: 'study', name: '学习', color: '#D33A3A' },
    { key: 'create', name: '创作', color: '#E8891B' },
    { key: 'wellbeing', name: '身心', color: '#2E9A6B' },
    { key: 'life', name: '生活', color: '#1F90B0' },
    { key: 'review', name: '规划', color: '#7B55C4' },
  ];
  for (const c of STANDARD_CATS) {
    catMap.set(c.key, {
      key: c.key,
      name: c.name,
      color: c.color,
      sec: 0,
      count: 0,
      tasks: new Map(),
    });
  }

  for (const r of filteredRecords) {
    const normKey = normalizeCategory(r.category) || 'uncategorized';
    if (!catMap.has(normKey)) {
      catMap.set(normKey, {
        key: normKey,
        name: r.category || '未分类',
        color: '#B8AFA8',
        sec: 0,
        count: 0,
        tasks: new Map(),
      });
    }
    const target = catMap.get(normKey);
    const sec = Number(r.duration) || 0;
    target.sec += sec;
    target.count += 1;
    const taskName = (r.goalName || r.taskName || '未命名专注').trim();
    target.tasks.set(taskName, (target.tasks.get(taskName) || 0) + sec);
  }

  const categories = [];
  for (const [key, item] of catMap.entries()) {
    if (item.count > 0) {
      const topTasks = [...item.tasks.entries()]
        .map(([name, sec]) => ({ name, sec }))
        .sort((a, b) => b.sec - a.sec)
        .slice(0, 5);
      const percent = totalDurationSec > 0 ? Math.round((item.sec / totalDurationSec) * 100) : 0;
      categories.push({
        key,
        name: item.name,
        color: item.color,
        sec: item.sec,
        count: item.count,
        percent,
        topTasks,
      });
    }
  }
  categories.sort((a, b) => b.sec - a.sec);

  return {
    filteredRecords,
    totalDurationSec,
    completedPomodoros,
    partialCount,
    maxSessionSec,
    dailyAvgSec,
    avgPomodoroMin,
    daysCount,
    growthRate,
    canCompare,
    periods,
    peakPeriod,
    categories,
    // 兼容别名
    totalSec: totalDurationSec,
    pomodoroCount: completedPomodoros,
    longestSec: maxSessionSec,
    avgSec: dailyAvgSec,
  };
}

/**
 * 决策 2：月度日历热力图生成函数 (7 列 × 5~6 行)
 * @param {Array} records 待聚合的记录
 * @param {Date|number} nowInput 基准日期
 * @param {Function|string} valueExtractorOrType 从当天记录数组提取聚合值的函数或类型 ('focus' | 'travel')
 */
export function computeMonthHeatmap(records = [], nowInput = new Date(), valueExtractorOrType) {
  let valueExtractor;
  if (valueExtractorOrType === 'travel') {
    valueExtractor = (recs) => recs.length;
  } else if (typeof valueExtractorOrType === 'function') {
    valueExtractor = valueExtractorOrType;
  } else {
    // 默认 focus 模式：累计分钟数
    valueExtractor = (recs) => recs.reduce((s, r) => s + (Number(r.duration) || 0), 0) / 60;
  }

  const base = new Date(nowInput);
  const year = base.getFullYear();
  const month = base.getMonth(); // 0-based
  const todayStart = startOfDay(base).getTime();

  // 当月 1 号与最后一天
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const totalDays = lastDay.getDate();

  // 周对齐：1 号对应的星期几 1(一) .. 7(日)
  const firstDayOfWeek = firstDay.getDay() || 7;
  // 前置补齐天数
  const prevPads = firstDayOfWeek - 1;

  // 按日期归档记录: YYYY-M-D -> records[]
  const dayRecordsMap = new Map();
  for (const r of (records || [])) {
    const ts = r.timestamp || r.startTime;
    if (!ts) continue;
    const d = new Date(ts);
    const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (!dayRecordsMap.has(key)) dayRecordsMap.set(key, []);
    dayRecordsMap.get(key).push(r);
  }

  /** @type {Array<{ date: Date, dateStr: string, dayOfMonth: number, isCurrentMonth: boolean, isToday: boolean, isFuture: boolean, value: number, records: any[], startTs: number, endTs: number, level?: number }>} */
  const cells = [];
  let maxVal = 0;

  const toDateStr = (dateObj) => {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // 1. 前置上月填充单元格
  for (let i = prevPads; i > 0; i--) {
    const padDate = new Date(year, month, 1 - i);
    const padStart = startOfDay(padDate).getTime();
    const padEnd = padStart + 24 * 3600 * 1000;
    const key = `${padDate.getFullYear()}-${padDate.getMonth() + 1}-${padDate.getDate()}`;
    const dayRecs = dayRecordsMap.get(key) || [];
    const val = Math.round(valueExtractor(dayRecs) || 0);
    if (val > maxVal) maxVal = val;
    cells.push({
      date: padDate,
      dateStr: toDateStr(padDate),
      dayOfMonth: padDate.getDate(),
      isCurrentMonth: false,
      isToday: padStart === todayStart,
      isFuture: padStart > todayStart,
      value: val,
      records: dayRecs,
      startTs: padStart,
      endTs: padEnd,
    });
  }

  // 2. 当月真实单元格
  for (let d = 1; d <= totalDays; d++) {
    const curDate = new Date(year, month, d);
    const curStart = startOfDay(curDate).getTime();
    const curEnd = curStart + 24 * 3600 * 1000;
    const key = `${year}-${month + 1}-${d}`;
    const dayRecs = dayRecordsMap.get(key) || [];
    const val = Math.round(valueExtractor(dayRecs) || 0);
    if (val > maxVal) maxVal = val;
    cells.push({
      date: curDate,
      dateStr: toDateStr(curDate),
      dayOfMonth: d,
      isCurrentMonth: true,
      isToday: curStart === todayStart,
      isFuture: curStart > todayStart,
      value: val,
      records: dayRecs,
      startTs: curStart,
      endTs: curEnd,
    });
  }

  // 3. 后置下月填充单元格，补齐至 7 的整数倍
  const tailPads = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= tailPads; i++) {
    const padDate = new Date(year, month + 1, i);
    const padStart = startOfDay(padDate).getTime();
    const padEnd = padStart + 24 * 3600 * 1000;
    const key = `${padDate.getFullYear()}-${padDate.getMonth() + 1}-${padDate.getDate()}`;
    const dayRecs = dayRecordsMap.get(key) || [];
    const val = Math.round(valueExtractor(dayRecs) || 0);
    if (val > maxVal) maxVal = val;
    cells.push({
      date: padDate,
      dateStr: toDateStr(padDate),
      dayOfMonth: padDate.getDate(),
      isCurrentMonth: false,
      isToday: padStart === todayStart,
      isFuture: padStart > todayStart,
      value: val,
      records: dayRecs,
      startTs: padStart,
      endTs: padEnd,
    });
  }

  // 4. 赋予颜色等级 level (0: 无, 1: 1~25%, 2: 25~50%, 3: 50~75%, 4: 75~100%)
  for (const cell of cells) {
    if (cell.value <= 0 || cell.isFuture) {
      cell.level = 0;
    } else if (maxVal <= 0) {
      cell.level = 1;
    } else {
      const ratio = cell.value / maxVal;
      if (ratio <= 0.25) cell.level = 1;
      else if (ratio <= 0.5) cell.level = 2;
      else if (ratio <= 0.75) cell.level = 3;
      else cell.level = 4;
    }
  }

  // 按 7 列分行 (共 4~6 行)
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  return {
    year,
    month: month + 1,
    rows,
    days: rows, // 兼容 days 与 rows 访问
    maxVal,
    totalRecords: (records || []).length,
  };
}

/**
 * 趋势图动态分桶函数 (柱状图)
 * - today: 8 根柱 (每 3 小时一段)
 * - week: 7 根柱 (周一至周日)
 * - all: 跨度 <= 12 周按周，> 12 周按自然月聚合
 */
export function computeTrendBars(records = [], range = 'week', nowInput = new Date(), lang = 'zh') {
  return buildTrendBuckets(records, range, nowInput, lang, true).map((bar) => ({
    ...bar,
    mins: Math.round(bar.records.reduce((sum, row) => sum + (Number(row.duration) || 0), 0) / 60),
  }));
}

/**
 * 紧凑时长格式化（用于统计卡片与趋势图表）：
 * 0 -> '0m'
 * 45s -> '<1m'
 * 3600s -> '1h'
 * 3660s -> '1h 1m'
 * @param {number} sec 秒数
 * @returns {string}
 */
export function formatShortDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s === 0) return '0m';
  if (s < 60) return '<1m';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}


