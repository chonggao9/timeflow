// @ts-check
import { parseProfile } from '../utils/profileData.js';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { PROFILE_KEY } from './preferenceKeys';

// 读取个人信息（昵称等）
export async function getProfile() {
  const raw = await AsyncStorage.getItem(PROFILE_KEY);
  return (raw && parseProfile(raw)) || { nickname: '' };
}

/** @param {{nickname: string}} profile 仅在用户主动保存时替换损坏的本地资料。 */
export async function saveProfile(profile) {
  const cur = await getProfile();
  const next = { ...cur, ...profile };
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  return next;
}
