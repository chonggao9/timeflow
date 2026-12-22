const assert = require('node:assert/strict');

function sample(n) {
  const data = { records: [], trips: [], focusSessions: [] };
  const time = i => 1700000000000 + i * 600000;
  for (let i = 0; i < n; i++) {
    const tripId = 't' + Math.floor(i / 10);
    if (i % 10 === 0) data.trips.push({
      id: tripId, startTs: time(i), endTs: time(i + 9), createdAt: time(i), isActive: false, name: '通勤',
    });
    data.records.push({
      id: 'r' + i, tripId, timestamp: time(i), locationName: '测试站' + i,
      lat: 25, lng: 121, locationSource: 'android-wgs84', mode: 'walk',
    });
    if (i % 5 === 0) data.focusSessions.push({
      id: 'f' + i, timestamp: time(i), duration: 1500, category: 'study', partial: 0, goalName: '阅读', note: '合成记录',
    });
  }
  return data;
}

function checkRows(rows, input) {
  for (const key of Object.keys(input)) {
    const expected = new Map(input[key].map(row => [row.id, row]));
    assert.equal(rows[key].length, expected.size);
    for (const row of rows[key]) {
      const original = expected.get(row.id);
      assert.ok(original);
      for (const field of Object.keys(original)) assert.equal(row[field], original[field], key + '.' + field);
      expected.delete(row.id);
    }
    assert.equal(expected.size, 0);
  }
}

module.exports = { sample, checkRows };
