// @ts-check
import { formatLocalTime } from '../src/utils/dateUtils';
import { loadWidgetSnapshot } from './snapshotStorage';
import { isPlaceholderName } from '../src/utils/travelRules';
import { settleAndPersist } from '../src/pomodoro/settle';
import { deriveDisplay } from '../src/pomodoro/engine';
import { getWidgetLang, getWidgetTheme, makeStrings, fmtWeekday } from './widgetStrings';
import { modePalette, tripPalette, basePalette } from './widgetTheme';

// 4×2 时间轴最多 4 行（行高 26 × 4 ≈ 设计稿 tl 高 104）
const TIMELINE_MAX_ROWS = 4;

// 纯函数：今日记录（升序或乱序皆可）→ 足迹模式时间轴数据。
function deriveTimeline(records, strings, now = Date.now()) {
  const list = (Array.isArray(records) ? records : []).slice().sort((a, b) => a.timestamp - b.timestamp);
  const count = list.length;
  const nameOf = (r) => {
    const n = r && r.locationName;
    if (!n || isPlaceholderName(n)) {
      const timeStr = r && r.timestamp ? formatLocalTime(r.timestamp) : '';
      return timeStr ? strings.justChecked.replace('{t}', timeStr) : strings.unnamed;
    }
    return n;
  };
  const recent = list.slice(-TIMELINE_MAX_ROWS);
  const rows = recent.map((r, i) => ({
    name: nameOf(r),
    time: formatLocalTime(r.timestamp),
    cur: i === recent.length - 1,
  }));
  const latest = count ? list[count - 1] : null;
  return {
    rows,
    empty: count === 0,
    latestName: latest ? nameOf(latest) : null,
    latestTime: latest ? formatLocalTime(latest.timestamp) : null,
    weekday: fmtWeekday(strings, now),
    countText: strings.timesCount.replace('{n}', String(count)),
  };
}

async function langTheme() {
  const [lang, theme] = await Promise.all([getWidgetLang(), getWidgetTheme()]);
  return { strings: makeStrings(lang), isDark: theme.isDark };
}

// 番茄组件使用当前计时状态，结算仍由专注模块负责。
export async function buildFocusData(now = Date.now()) {
  const [{ state }, { strings, isDark }] = await Promise.all([
    settleAndPersist(now),
    langTheme(),
  ]);
  const d = deriveDisplay(state, Date.now());
  return { d, strings, pal: modePalette(d.mode, isDark) };
}

/**
 * @param {number} [now]
 * @param {Pick<import('../src/types').TravelRecord, 'timestamp' | 'locationName'>[]} [travelRecords]
 */
export async function buildTravelData(now = Date.now(), travelRecords) {
  const [records, { strings, isDark }] = await Promise.all([
    travelRecords ?? loadWidgetSnapshot(now).then((snapshot) => snapshot?.travel?.todayRecords),
    langTheme(),
  ]);
  const timeline = deriveTimeline(records, strings, now);
  return { timeline, strings, pal: tripPalette(isDark) };
}

// 旧 TimeFlowWidget 过渡卡：静态文案，无数据读取。
export async function buildLegacyData() {
  const { strings, isDark } = await langTheme();
  return { strings, pal: basePalette(isDark) };
}

