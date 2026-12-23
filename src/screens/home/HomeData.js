import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useI18n } from '../../i18n/LanguageContext';
import { useFocusEffect } from '@react-navigation/native';
import { getLastMode, getCurrentTripId, readHomeSnapshot } from '../../storage/store';

const HomeData = createContext(null);

export function HomeDataProvider({ children, tipsEnabled }) {
  const { t } = useI18n();
  const [loadStatus, setLoadStatus] = useState('loading');
  const [homeData, setHomeData] = useState({
    today: [], focus: [], trips: [], history: { records: [], hasRecords: false, hasFocus: false }, loadedAt: 0,
  });
  const [mode, applyMode] = useState('walk');
  const modeRequest = useRef(0);
  const setMode = useCallback(value => {
    modeRequest.current++;
    applyMode(value);
  }, []);
  const reloadMode = useCallback(async () => {
    const request = ++modeRequest.current;
    const value = await getLastMode(true);
    if (request === modeRequest.current) applyMode(value);
  }, []);
  React.useEffect(() => { reloadMode().catch(() => {}); }, [reloadMode]);

  const loadedRevision = useRef(/** @type {string | null} */ (null));
  const latestLoad = useRef(0);
  const restoring = useRef(false);

  const loadToday = useCallback(async (committed = false, { waitForAlert = false } = {}) => {
    // 恢复预览到撤销窗口关闭前，回前台不能自动归档行程或补位。
    if (restoring.current) return { today: [] };
    const request = ++latestLoad.current;
    setLoadStatus('loading');
    try {
      await getCurrentTripId();
      const loadedAt = Date.now();
      const result = await readHomeSnapshot(loadedRevision.current, loadedAt);
      if (request === latestLoad.current) {
        loadedRevision.current = result.revision;
        setHomeData(current => ({ ...result, history: result.history ?? current.history, loadedAt }));
        setLoadStatus('ready');
      }
      return result;
    } catch {
      if (request === latestLoad.current) {
        setLoadStatus('failed');
        const showFailure = resolve => Alert.alert(t(committed ? 'backup_refreshFailed' : 'home_loadFailed'), undefined, [
          { text: t('common.cancel'), style: 'cancel', onPress: () => resolve?.({ today: [], failed: true }) },
          { text: t('dataBackup.btnRetry'), onPress: () => resolve ? resolve(loadToday(committed, { waitForAlert })) : loadToday() },
        ]);
        if (waitForAlert) return new Promise(showFailure);
        showFailure();
      }
      return { today: [], failed: true };
    }
  }, [t]);

  return <HomeData.Provider value={{ ...homeData, mode, setMode, reloadMode, restoring, loadToday, loadStatus, tipsEnabled: tipsEnabled && loadStatus === 'ready' }}>{children}</HomeData.Provider>;
}

export function useHomeData() {
  const data = useContext(HomeData);
  const { loadToday } = data;
  useFocusEffect(useCallback(() => { loadToday(); }, [loadToday]));
  return data;
}

export function useRestoreRefresh(active) {
  const { restoring, reloadMode } = useContext(HomeData);
  React.useEffect(() => {
    restoring.current = active;
    return () => { restoring.current = false; };
  }, [active, restoring]);
  return reloadMode;
}
