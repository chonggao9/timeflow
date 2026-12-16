import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useBackupState } from './state';
import { readBackupOverview } from './backup';

// 个人页和备份弹层共享同一份校验结果，异步扫描晚到不能覆盖新结果。
export function useBackupOverview(visible, nickname, lang, theme, skin) {
  const state = useBackupState();
  const [overview, setOverview] = useState({
    versions: [], counts: { records: 0, focus: 0, trips: 0 }, local: 'checking', cloud: 'pending',
  });
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    setOverview(prev => ({ ...prev, local: 'checking', cloud: 'pending' }));
    try {
      const next = await readBackupOverview();
      if (request.current === id) setOverview(next);
    } catch {
      if (request.current === id) setOverview(prev => ({ ...prev, local: 'unknown' }));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    refresh();
    const sub = AppState.addEventListener('change', value => {
      if (value === 'active') refresh();
    });
    return () => { request.current++; sub.remove(); };
  }, [refresh, visible, nickname, lang, theme, skin, state.lastSuccessAt, state.lastCloudAt, state.lastCloudError, state.cloudRevision]));

  const uiStatus = state.lastError ? 'failed'
    : overview.local === 'current' ? state.uiStatus : overview.local;
  return { ...overview, state: { ...state, uiStatus }, refresh };
}
