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

export async function getPosition({ cacheOnly = false, requestPermission = false } = {}) {
  try {
    if (!native) return { reason: 'unavailable' };
    if (!await hasPermission()) {
      if (cacheOnly || !requestPermission) return { reason: 'permission' };
      const result = await PermissionsAndroid.requestMultiple([coarse, fine]);
      if (result[coarse] !== 'granted' && result[fine] !== 'granted') return { reason: 'permission' };
    }
    const fix = await withTimeout(native.position(cacheOnly), cacheOnly ? 1500 : 11000);
    if (fix?.reason) return { reason: fix.reason };
    if (!fix || !Number.isFinite(fix.latitude) || Math.abs(fix.latitude) > 90 ||
        !Number.isFinite(fix.longitude) || Math.abs(fix.longitude) > 180 ||
        !['google', 'android'].includes(fix.provider)) return { reason: 'unavailable' };
    return { fix };
  } catch {
    return { reason: 'unavailable' };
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
    return t('home.locFailed');
  }
  const address = await resolveAddress(fix.latitude, fix.longitude);
  const source = fix.provider === 'google' ? 'Google' : 'Android';
  return [
    source + ' · ±' + Math.round(fix.accuracy) + ' m',
    fix.latitude.toFixed(5) + ', ' + fix.longitude.toFixed(5),
    address || t('profile.noAddress'),
  ].join('\n');
}
