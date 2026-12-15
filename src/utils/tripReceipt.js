// @ts-check
import { formatDuration, isPlaceholderName } from './stats.js';
import { formatLocalTime } from './dateUtils.js';

const MODE_EMOJIS = {
  walk: '🚶',
  bike: '🚲',
  drive: '🚗',
  taxi: '🚕',
  subway: '🚇',
  transit: '🚌',
  train: '🚄',
  flight: '✈️',
  boat: '🚢',
};

/**
 * @param {{
 *   tripId?: string, startTs?: number, endTs?: number, firstT?: number, lastT?: number, mode?: string,
 *   records?: Array<{id?: string, timestamp: number, locationName?: string | null, mode?: string}>
 * }} trip
 * @param {string} unnamed
 * @param {number} [now]
 */
export function buildTripReceipt(trip, unnamed, now = Date.now()) {
  const records = trip.records || [];
  const first = records[0];
  const last = records[records.length - 1];
  const startTs = trip.startTs || trip.firstT || (first ? first.timestamp : now);
  const endTs = trip.endTs || trip.lastT || (last ? last.timestamp : startTs);
  const secondsBetween = (start, end) => Math.max(0, Math.round((end - start) / 1000));
  const shortCode = String(trip.tripId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'TRIP';
  const date = new Date(startTs);
  const serialNo = `TF-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}-${shortCode}`;

  const stops = records.map((record, index) => {
    const next = records[index + 1];
    return {
      id: record.id,
      placeName: isPlaceholderName(record.locationName) ? unnamed : record.locationName,
      time: formatLocalTime(record.timestamp),
      mode: record.mode || 'walk',
      legSec: next ? secondsBetween(record.timestamp, next.timestamp) : null,
    };
  });
  return {
    startTs,
    serialNo,
    durationSec: secondsBetween(startTs, endTs),
    mode: trip.mode || first?.mode || 'walk',
    firstName: stops[0]?.placeName ?? unnamed,
    lastName: stops[stops.length - 1]?.placeName ?? unnamed,
    stops,
  };
}

/** @param {ReturnType<typeof buildTripReceipt>} receipt */
export function buildTripReceiptText(receipt, t, lang, dateStr) {
  const { stops, firstName, lastName, durationSec, serialNo } = receipt;
  if (!stops.length) return '';
  const title = stops.length > 1 ? `${firstName} → ${lastName}` : firstName;

  const lines = [
    '┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓',
    `  ✦ TIMEFLOW · ${t('receipt.title')} ✦`,
    `  ${dateStr}`,
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛',
    '',
    `${t('receipt.departure')} / ${t('receipt.arrival')}: ${title}`,
    `${t('receipt.duration')}: ${formatDuration(durationSec, lang)} · ${t('receipt.stops', { n: stops.length })}`,
    '',
    '────────── [途经明细] ──────────',
  ];
  for (const { time, placeName, legSec, mode } of stops) {
    lines.push(`${time}  ${placeName}`);
    if (legSec !== null) {
      lines.push(`   ↓   ${formatDuration(legSec, lang)} · ${t(`mode.${mode}`)} ${MODE_EMOJIS[mode] || '•'}`);
    }
  }
  lines.push('───────────────────────────────');
  lines.push(`${t('receipt.serial')}: ${serialNo}`);
  lines.push(`★ ${t('receipt.footer')} ★`);
  return lines.join('\n');
}
