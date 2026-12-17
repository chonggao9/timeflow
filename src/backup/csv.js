// @ts-check
// 真 CSV 导出（可用 Excel 打开）：纯字符串构建，不依赖 RN/expo，可 node 测试。
// 写入文件时由调用方在最前面加 UTF-8 BOM（﻿），保证 Excel 中文不乱码。

import { translate } from '../i18n/translations.js';

function esc(v) {
  if (v == null) return '';
  let s = String(v);
  // 防公式注入：以 = + - @ 开头的文本在 Excel 里会被当公式执行，加前导单引号变为纯文本。
  // 数值（如负数经纬度）原样输出，不受影响。
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function ts(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function row(cells) {
  return cells.map(esc).join(',');
}

/**
 * data: { trips, records, focusSessions }（collectData() 的输出子集）。
 * opts: { lang: string, now: Date }
 * 三段结构：打卡 / 专注 / 行程，段间空行分隔。
 * @param {{ records?: import('../types').TravelRecord[], trips?: import('../types').Trip[], focusSessions?: import('../types').FocusSession[] }} [data]
 * @param {{ lang?: string, now?: Date }} [opts]
 * @returns {string}
 */
export function buildCsv(data, opts = {}) {
  const t = key => translate(opts.lang || 'zh', key);
  const now = ts(opts.now ? opts.now.getTime() : Date.now());
  const records = Array.isArray(data?.records) ? data.records : [];
  const focus = Array.isArray(data?.focusSessions) ? data.focusSessions : [];
  const trips = Array.isArray(data?.trips) ? data.trips : [];

  const L = [];
  L.push(row([t('csv_title')]));
  L.push(row([t('csv_created'), now]));
  L.push('');

  L.push(row([t('csv_checkins')]));
  L.push(row(['ID', t('csv_time'), t('csv_place'), t('csv_lat'), t('csv_lng'), t('csv_mode'), t('csv_tripId')]));
  for (const r of records) {
    L.push(row([r.id, ts(r.timestamp), r.locationName, r.lat, r.lng, r.mode, r.tripId]));
  }
  L.push('');

  L.push(row([t('csv_focus')]));
  L.push(row(['ID', t('csv_time'), t('csv_goal'), t('csv_seconds'), t('csv_category'), t('csv_note'), t('csv_partial')]));
  for (const f of focus) {
    L.push(row([
      f.id,
      ts(f.timestamp),
      f.goalName,
      f.duration,
      f.category,
      f.note,
      f.partial ? t('csv_yes') : t('csv_no')
    ]));
  }
  L.push('');

  L.push(row([t('csv_trips')]));
  L.push(row(['ID', t('csv_start'), t('csv_end'), t('csv_name')]));
  for (const t of trips) {
    L.push(row([t.id, ts(t.startTs), t.endTs ? ts(t.endTs) : '', t.name]));
  }
  L.push('');

  return L.join('\r\n');
}

export { esc as csvEscape };
