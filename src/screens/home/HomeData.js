import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getCurrentTripId, readHomeSnapshot, syncWidgetSnapshot } from '../../storage/store';

const HomeData = createContext(null);

export function HomeDataProvider({ children, tipsEnabled }) {
  const [homeData, setHomeData] = useState({
    today: [], focus: [], trips: [], history: { records: [], focusSessions: [] }, loadedAt: 0,
  });
  const loadedRevision = useRef(/** @type {string | null} */ (null));
  const latestLoad = useRef(0);

  const loadToday = useCallback(async () => {
    const request = ++latestLoad.current;
    await getCurrentTripId();
    const loadedAt = Date.now();
    const { revision, today, focus, trips, history } = await readHomeSnapshot(loadedRevision.current, loadedAt);
    if (request === latestLoad.current) {
      loadedRevision.current = revision;
      setHomeData((current) => ({ today, focus, trips, history: history ?? current.history, loadedAt }));
      syncWidgetSnapshot().catch(() => {});
    }
    return { today, focus, trips };
  }, []);

  return <HomeData.Provider value={{ ...homeData, loadToday, tipsEnabled: tipsEnabled && !!homeData.loadedAt }}>{children}</HomeData.Provider>;
}

export function useHomeData() {
  const data = useContext(HomeData);
  const { loadToday } = data;
  useFocusEffect(useCallback(() => { loadToday(); }, [loadToday]));
  return data;
}
