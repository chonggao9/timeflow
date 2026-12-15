// @ts-check
import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeSnapshotForDay } from './snapshotNormalize';

const SNAPSHOT_KEY = 'timeflow_widget_snapshot_v1';
const LEGACY_FOCUS_WEEK_KEY = 'timeflow_widget_focus_week';

export async function loadWidgetSnapshot(now = Date.now()) {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    const snapshot = raw ? JSON.parse(raw) : null;
    return snapshot?.v === 1 ? normalizeSnapshotForDay(snapshot, now) : null;
  } catch (e) {
    return null;
  }
}

/** @param {object} snapshot */
export async function saveWidgetSnapshot(snapshot) {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

/**
 * @param {number} date
 * @param {number[]} values
 */
export async function saveLegacyFocusWeek(date, values) {
  await AsyncStorage.setItem(LEGACY_FOCUS_WEEK_KEY, JSON.stringify({ date, values }));
}
