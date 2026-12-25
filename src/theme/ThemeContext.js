import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { AccessibilityInfo, AppState, useColorScheme, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createThemeColors, layoutForWidth } from '../theme';
import { THEME_KEY } from '../storage/preferenceKeys';

const ThemeContext = createContext(/** @type {ReturnType<typeof useThemeValue> | null} */ (null));

async function readMode() {
  const saved = await AsyncStorage.getItem(THEME_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function observeMotion(update) {
  let version = 0;
  const refresh = () => {
    const request = ++version;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (request === version) update(value);
    }).catch(() => {}); // 读取失败时保留最近一次系统值
  };
  const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
    version++;
    update(value);
  });
  const state = AppState.addEventListener('change', value => {
    if (value === 'active') refresh();
  });
  refresh();
  return () => {
    version++;
    motion.remove();
    state.remove();
  };
}

function useThemeValue(viewport) {
  const [immersive, setImmersive] = useState(false);
  const { width } = useWindowDimensions();
  const layout = layoutForWidth(viewport?.width ?? width);
  // Android 运行中调整显示密度时，Modal 和 Dimensions 可能仍用旧密度换算窗口。
  const modalBounds = useMemo(() => viewport && viewport.width < width
    ? { maxWidth: viewport.width, maxHeight: viewport.height } : undefined, [viewport, width]);
  const [reduced, setReduced] = useState(useReducedMotion());
  useEffect(() => observeMotion(setReduced), []);
  const systemScheme = useColorScheme(); // 'light' | 'dark' | null
  const [mode, setMode] = useState('system'); // 用户偏好：system / light / dark
  const [hydrated, setHydrated] = useState(false);

  // 水合：读回上次选择
  useEffect(() => {
    let cancelled = false;
    readMode().then(saved => {
      if (!cancelled) setMode(saved);
    }).catch(() => {}).finally(() => {
      if (!cancelled) setHydrated(true);
    });
    const t = setTimeout(() => { if (!cancelled) setHydrated(true); }, 800);
    return () => { cancelled = true; clearTimeout(t); };
  }, []);

  // 切换外观：value: 'system' | 'light' | 'dark'
  const setTheme = useCallback(async (value) => {
    const manual = value === 'light' || value === 'dark';
    if (manual) await AsyncStorage.setItem(THEME_KEY, value);
    else await AsyncStorage.removeItem(THEME_KEY);
    setMode(manual ? value : 'system');
  }, []);

  const reloadTheme = useCallback(async () => {
    setMode(await readMode());
  }, []);

  const isSystem = mode === 'system';
  const isDark = isSystem ? systemScheme === 'dark' : mode === 'dark';

  const colors = useMemo(() => createThemeColors(isDark, immersive), [isDark, immersive]);

  return useMemo(
    () => ({
      layout,
      modalBounds,
      reduced,
      setImmersive,
      mode,
      isDark,
      reloadTheme,
      setTheme,
      colors,
      hydrated,
    }),
    [layout, modalBounds, reduced, mode, isDark, setTheme, reloadTheme, colors, hydrated]
  );
}

export function ThemeProvider({ children, viewport }) {
  const value = useThemeValue(viewport);
  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within <ThemeProvider>');
  return ctx;
}
