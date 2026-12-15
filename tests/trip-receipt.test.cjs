const assert = require('node:assert/strict');
const test = require('node:test');
const { buildTripReceipt, buildTripReceiptText } = require('../src/utils/tripReceipt.js');

test('行程小票图片数据和分享文本共用编号、地点、时间与分段', () => {
  const at = (minute) => new Date(2026, 0, 2, 9, minute).getTime();
  const receipt = buildTripReceipt({
    tripId: 'old-ab12345', startTs: at(0), endTs: at(30), mode: 'drive',
    records: [
      { id: 'first', timestamp: at(5), locationName: '未知位置', mode: 'bike' },
      { id: 'last', timestamp: at(25), locationName: '车站' },
    ],
  }, 'Unnamed');
  assert.deepEqual(receipt, {
    startTs: at(0),
    serialNo: 'TF-20260102-B12345',
    durationSec: 1800,
    mode: 'drive',
    firstName: 'Unnamed',
    lastName: '车站',
    stops: [
      { id: 'first', placeName: 'Unnamed', time: '09:05', mode: 'bike', legSec: 1200 },
      { id: 'last', placeName: '车站', time: '09:25', mode: 'walk', legSec: null },
    ],
  });
  const t = (key, params) => params ? `${key}=${params.n}` : key;
  const text = buildTripReceiptText(receipt, t, 'en', 'Jan 2');
  assert.equal(text, [
    '┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓', '  ✦ TIMEFLOW · receipt.title ✦', '  Jan 2',
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛', '',
    'receipt.departure / receipt.arrival: Unnamed → 车站',
    'receipt.duration: 30 min · receipt.stops=2', '',
    '────────── [途经明细] ──────────', '09:05  Unnamed', '   ↓   20 min · mode.bike 🚲', '09:25  车站',
    '───────────────────────────────', 'receipt.serial: TF-20260102-B12345', '★ receipt.footer ★',
  ].join('\n'));
  assert.equal(buildTripReceiptText(buildTripReceipt({}, 'Unnamed', at(0)), t, 'en', 'Jan 2'), '');
});
