// @ts-check
import { PermissionsAndroid } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { withTimeout } from './withTimeout';

const native = requireOptionalNativeModule('TimeFlowLocation');
const { ACCESS_FINE_LOCATION: fine, ACCESS_COARSE_LOCATION: coarse } = PermissionsAndroid.PERMISSIONS;

export async function hasPermission() {
  return await PermissionsAndroid.check(coarse) || await PermissionsAndroid.check(fine);
}

export function servicesEnabled() {
  return native?.enabled() ?? false;
}

// 前台打卡在系统弹窗关闭后再展示限时操作，位置查询本身仍异步执行。
export async function requestForegroundPermission() {
  if (!native) return false;
  if (await hasPermission()) return true;
  const result = await PermissionsAndroid.requestMultiple([coarse, fine]);
  return result[coarse] === 'granted' || result[fine] === 'granted';
}

export async function getPosition({ cacheOnly = false, requestPermission = false } = {}) {
  try {
    if (!native) return { reason: 'unavailable' };
    const allowed = !cacheOnly && requestPermission ? await requestForegroundPermission() : await hasPermission();
    if (!allowed) return { reason: 'permission' };
    const fix = await withTimeout(native.position(cacheOnly), cacheOnly ? 1500 : 11000);
    if (fix?.reason) return { reason: fix.reason };
    if (!fix || !Number.isFinite(fix.latitude) || Math.abs(fix.latitude) > 90 ||
        !Number.isFinite(fix.longitude) || Math.abs(fix.longitude) > 180 ||
        !['google', 'android'].includes(fix.provider)) return { reason: 'unavailable' };
    return { fix };
  } catch (error) {
    return { reason: error?.message === 'timeout' ? 'timeout' : 'unavailable' };
  }
}

export async function resolveAddress(lat, lng) {
  try {
    if (!native) return null;
    const address = await withTimeout(native.address(lat, lng), 3500);
    return address?.trim() || null;
  } catch {
    return null;
  }
}

export async function diagnoseLocation(t) {
  const { fix, reason } = await getPosition({ requestPermission: true });
  if (!fix) {
    if (reason === 'permission') return t('home.locDenied');
    if (reason === 'services-off') return t('home.locServices');
    return t(reason === 'timeout' ? 'home.locFailed' : 'travel_unavailable');
  }
  const address = await resolveAddress(fix.latitude, fix.longitude);
  const source = fix.provider === 'google' ? 'Google' : 'Android';
  return [
    source + ' · ±' + Math.round(fix.accuracy) + ' m',
    fix.latitude.toFixed(5) + ', ' + fix.longitude.toFixed(5),
    address || t('profile.noAddress'),
  ].join('\n');
}
