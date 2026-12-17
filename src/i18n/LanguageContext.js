import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { languages, systemLang } from './languages';
import { translate } from './translations';
import { LANG_KEY } from '../storage/preferenceKeys';
import { refreshAllWidgets } from '../utils/widgetRefresh';

const LangContext = createContext(null);

export function LanguageProvider({ children }) {
  // 首次安装/启动时，首帧同步跟随系统语言，杜绝冷启动闪现默认语言
  const [lang, setLangState] = useState(() => systemLang());
  const [isSystem, setIsSystem] = useState(true);            // 是否跟随系统

  useEffect(() => {
    let isMounted = true;
    (async () => {
      let saved = null;
      try { saved = await AsyncStorage.getItem(LANG_KEY); } catch (e) {}
      if (!isMounted) return;
      if (languages.includes(saved)) {
        setLangState(saved);
        setIsSystem(false);
      } else {
        setLangState(systemLang());
        setIsSystem(true);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  // 当处于跟随系统模式时，切回前台自动与系统语言同步
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isSystem) {
        setLangState(systemLang());
      }
    });
    return () => sub?.remove?.();
  }, [isSystem]);

  const reloadLanguage = useCallback(async () => {
    const saved = await AsyncStorage.getItem(LANG_KEY);
    setLangState(languages.includes(saved) ? saved : systemLang());
    setIsSystem(!languages.includes(saved));
  }, []);

  const setLang = useCallback(async (value) => {
    if (value === 'system') {
      setIsSystem(true);
      setLangState(systemLang());
      try { await AsyncStorage.removeItem(LANG_KEY); } catch (e) {}
    } else {
      setIsSystem(false);
      setLangState(value);
      try { await AsyncStorage.setItem(LANG_KEY, value); } catch (e) {}
    }
    refreshAllWidgets().catch(() => {});
  }, []);

  const t = useCallback((key, params) => translate(lang, key, params), [lang]);

  const formatDate = useCallback((d) => {
    const date = d.toLocaleDateString(lang, { month: 'short', day: 'numeric' });
    const weekday = d.toLocaleDateString(lang, { weekday: 'short' });
    return `${date} · ${weekday}`;
  }, [lang]);

  return (
    <LangContext.Provider value={{ lang, isSystem, setLang, reloadLanguage, t, formatDate }}>
      {children}
    </LangContext.Provider>
  );
}

export function useI18n() {
  return useContext(LangContext);
}
