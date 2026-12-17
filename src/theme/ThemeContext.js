// 主题与皮肤上下文：
// 1. 外观（跟随系统 / 浅色 / 深色）
// 2. 皮肤列表由 skins.js 提供
// 两者正交叠加：皮肤决定色系，外观决定浅色/深色版本。
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createThemeColors } from '../theme';
import { THEME_KEY, SKIN_KEY } from '../storage/preferenceKeys';
import { SKINS, SKIN_LIST, DEFAULT_SKIN } from './skins';

const ThemeContext = createContext(/** @type {ReturnType<typeof useThemeValue> | null} */ (null));

function useThemeValue() {
  const [immersive, setImmersive] = useState(false);
  const reduced = useReducedMotion();
  const systemScheme = useColorScheme(); // 'light' | 'dark' | null
  const [mode, setMode] = useState('system'); // 用户偏好：system / light / dark
  const [skin, setSkinState] = useState(DEFAULT_SKIN); // 用户皮肤偏好
  const [hydrated, setHydrated] = useState(false);

  // 水合：读回上次选择
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [savedMode, savedSkin] = await Promise.all([
          AsyncStorage.getItem(THEME_KEY),
          AsyncStorage.getItem(SKIN_KEY),
        ]);
        if (cancelled) return;
        if (savedMode === 'light' || savedMode === 'dark') {
          setMode(savedMode);
        } else {
          setMode('system');
        }
        if (savedSkin && SKINS[savedSkin]) {
          setSkinState(savedSkin);
        } else {
          setSkinState(DEFAULT_SKIN);
          if (savedSkin) {
            // 旧皮肤迁移为默认皮肤 并写回存储
            AsyncStorage.setItem(SKIN_KEY, DEFAULT_SKIN).catch(() => {});
          }
        }
      } catch (e) {
        // 兜底保持默认
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    const t = setTimeout(() => { if (!cancelled) setHydrated(true); }, 800);
    return () => { cancelled = true; clearTimeout(t); };
  }, []);

  // 切换外观：value: 'system' | 'light' | 'dark'
  const setTheme = useCallback(async (value) => {
    if (value === 'light' || value === 'dark') {
      setMode(value);
      try { await AsyncStorage.setItem(THEME_KEY, value); } catch (e) {}
    } else {
      setMode('system');
      try { await AsyncStorage.removeItem(THEME_KEY); } catch (e) {}
    }
  }, []);

  // 切换皮肤：skinId: string
  const setSkin = useCallback(async (skinId) => {
    if (SKINS[skinId]) {
      setSkinState(skinId);
      try { await AsyncStorage.setItem(SKIN_KEY, skinId); } catch (e) {}
    }
  }, []);

  const reloadTheme = useCallback(async () => {
    const [[, saved], [, savedSkin]] = await AsyncStorage.multiGet([THEME_KEY, SKIN_KEY]);
    setMode(saved === 'light' || saved === 'dark' ? saved : 'system');
    setSkinState(savedSkin && SKINS[savedSkin] ? savedSkin : DEFAULT_SKIN);
  }, []);

  const isSystem = mode === 'system';
  const darkStage = skin === 'apple' && immersive;
  const isDark = darkStage || (isSystem ? systemScheme === 'dark' : mode === 'dark');
  const theme = isDark ? 'dark' : 'light';

  // 动态生成包含统一核心 Token 与兼容别名的颜色对象
  const colors = useMemo(() => createThemeColors(skin, isDark, darkStage), [skin, isDark, darkStage]);

  const value = useMemo(
    () => ({
      reduced,
      setImmersive,
      theme,
      mode,
      skin,
      skins: SKIN_LIST,
      isSystem,
      isDark,
      reloadTheme,
      setTheme,
      setSkin,
      colors,
      hydrated,
    }),
    [reduced, theme, mode, skin, isSystem, isDark, setTheme, setSkin, reloadTheme, colors, hydrated]
  );

  return value;
}

export function ThemeProvider({ children }) {
  const value = useThemeValue();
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
