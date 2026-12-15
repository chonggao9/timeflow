// @ts-check
import AsyncStorage from '@react-native-async-storage/async-storage';

const LAST_ERROR_KEY = 'widget_last_error';

/**
 * @param {string | null | undefined} widgetName
 * @param {{code?: string | number, name?: string, message?: string} | null | undefined} error
 */
export async function recordLastWidgetError(widgetName, error) {
  try {
    const code = !error ? 'ERR_UNKNOWN' : String(error.code || error.name || 'ERR_RENDER').slice(0, 16);
    const payload = {
      widgetName: widgetName || 'unknown',
      name: error?.name || 'Error',
      message: error?.message ? String(error.message).slice(0, 150) : 'Render failed',
      code,
      ts: Date.now(),
    };
    await AsyncStorage.setItem(LAST_ERROR_KEY, JSON.stringify(payload));
    return code;
  } catch (e) {
    return 'ERR_LOG';
  }
}

/** @returns {Promise<import('../src/types').WidgetDiagnostic | null>} */
export async function readLastWidgetError() {
  try {
    const raw = await AsyncStorage.getItem(LAST_ERROR_KEY);
    const entry = raw ? JSON.parse(raw) : null;
    return entry && typeof entry.widgetName === 'string' && typeof entry.code === 'string'
      && typeof entry.message === 'string' && Number.isFinite(entry.ts) ? entry : null;
  } catch (e) {
    return null;
  }
}

export async function clearLastWidgetError() {
  await AsyncStorage.removeItem(LAST_ERROR_KEY);
}
