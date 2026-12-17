import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useBackupState } from './state';
import { readBackupOverview, runBackup } from './backup';

// 个人页和备份弹层共享同一份校验结果，异步扫描晚到不能覆盖新结果。
export function useBackupOverview(visible, nickname, lang, theme, skin) {
  const state = useBackupState();
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [overview, setOverview] = useState({
    versions: [], counts: null, local: 'checking', cloud: 'pending',
  });
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    setOverview(prev => ({ ...prev, local: 'checking', cloud: 'pending', counts: null }));
    try {
      const next = await readBackupOverview();
      if (request.current === id) setOverview(next);
    } catch {
      if (request.current === id) setOverview(prev => ({ ...prev, local: 'unknown', counts: null }));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    refresh();
    const sub = AppState.addEventListener('change', value => {
      if (value === 'active') refresh();
    });
    return () => { request.current++; sub.remove(); };
  }, [refresh, visible, nickname, lang, theme, skin, state.lastSuccessAt, state.lastCloudAt, state.lastCloudError, state.lastFingerprint, state.cloudEnabled, state.pendingUpload, state.cloudRevision]));

  const start = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setFeedback(null);
    try {
      const result = await runBackup();
      setFeedback(result.warning ? 'backup_stateFailed'
        : result.status === 'done' ? 'dataBackup.toastDone'
        : result.status === 'skipped' ? 'dataBackup.toastSame'
        : result.status === 'busy' ? 'restore.busy'
        : result.status === 'retry' ? null
        : result.code === 'NO_SPACE' ? 'dataBackup.errNoSpace' : 'dataBackup.errWriteFail');
      refresh();
      result.upload?.then(refresh);
    } finally {
      setRunning(false);
    }
  }, [running, refresh]);

  const uiStatus = overview.local === 'checking' ? 'checking' : state.lastError ? 'failed'
    : overview.local === 'current' ? state.uiStatus : overview.local;
  const uploading = overview.uploading && !!state.pendingUpload && overview.local === 'current';
  const retryUpload = uiStatus === 'ok' && state.cloudEnabled && overview.cloud !== 'current' && !uploading;
  return { ...overview, state: { ...state, uiStatus, cloud: overview.cloud, uploading, retryUpload,
    running, feedback, versionAt: overview.versionAt }, refresh, start };
}
