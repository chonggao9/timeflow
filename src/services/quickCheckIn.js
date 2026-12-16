// @ts-check
// 「一键打卡」共享数据层：App 首页与桌面小组件 headless 调同一函数（验收硬性要求）。
// 只负责数据写入与位置补位，不含任何 UI（振动/提示/刷新由调用方处理）。
// 流程与现网一致：立即乐观落库（地名占位）→ 后台用最近已知坐标补位 + 反查地名。
import { saveRecord, saveCheckInPosition, saveCheckInAddress, getRecordById, getLastMode } from '../storage/store';
import { UNNAMED, isPlaceholderName } from '../utils/stats';
import { getPosition, resolveAddress } from '../utils/location';

// 打卡与补记共用记录 ID。
export const makeRecordId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * 核心写入：新建/复用今日行程 + 落一条占位记录。失败抛错，由调用方决定 UI 反馈。
 * @param {{ mode?: import('../types').TransportMode, timestamp?: number, endTripId?: string | null }} [options]
 * @returns {Promise<{ id: string, tripId: string, record: import('../types').TravelRecord }>}
 */
export async function quickCheckIn({ mode, timestamp = Date.now(), endTripId = null } = {}) {
  const chosenMode = /** @type {import('../types').TransportMode} */ (mode || (await getLastMode().catch(() => 'walk')) || 'walk');
  const id = makeRecordId();
  const record = { id, timestamp, locationName: UNNAMED, lat: null, lng: null, mode: chosenMode, tripId: null };
  const tripId = await saveRecord(record, { attachToCurrentTrip: true, endTripId });
  return { id, tripId, record: { ...record, tripId } };
}

// 桌面与自动补位只读缓存，不请求授权或启动实时定位。
async function fillAddress(id, lat, lng, name) {
  if (!isPlaceholderName(name)) return null;
  const address = await resolveAddress(lat, lng);
  if (address) {
    await saveCheckInAddress(id, lat, lng, name, address);
    return null;
  }
  // 地址反查期间可能已经手动命名或删除。
  const latest = await getRecordById(id);
  return latest && isPlaceholderName(latest.locationName) ? 'no-address' : null;
}

export async function fillCheckInLocation(id, cacheOnly = false) {
  const { fix, reason } = await getPosition({ cacheOnly, requestPermission: false });
  if (!fix) return reason;
  const { latitude: lat, longitude: lng, provider } = fix;
  if (!await saveCheckInPosition(id, lat, lng, provider)) return null;
  const current = await getRecordById(id);
  return current ? fillAddress(id, lat, lng, current.locationName) : null;
}

export async function retryCheckInLocation(id) {
  const record = await getRecordById(id);
  if (!record?.tripId) return null;
  if (record.lat == null || record.lng == null) return fillCheckInLocation(id);
  // 历史坐标系不明确，不将其作为 WGS-84 发送给反查服务。
  if (!['google-wgs84', 'android-wgs84'].includes(record.locationSource)) return null;
  return fillAddress(id, record.lat, record.lng, record.locationName);
}

export async function checkInHeadless(options = {}) {
  try {
    const { id } = await quickCheckIn(options);
    await fillCheckInLocation(id, true).catch(() => {});
    return id;
  } catch {
    return null;
  }
}
