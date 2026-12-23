// @ts-check
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useBackupState } from './state';
import { readBackupOverview, runBackup } from './backup';

// 个人页和备份弹层共享同一份校验结果，异步扫描晚到不能覆盖新结果。
export function useBackupOverview(visible, nickname, languagePreference, theme) {
  const state = useBackupState();
  const starting = useRef(false);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState(/** @type {string | null} */ (null));
  const feedbackTimer = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));
  useEffect(() => () => { if (feedbackTimer.current) clearTimeout(feedbackTimer.current); }, []);
  const [overview, setOverview] = useState({
    versions: [], counts: null, uploading: false, versionAt: null, local: 'checking', cloud: 'pending',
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
  }, [refresh, visible, nickname, languagePreference, theme, state.lastSuccessAt, state.lastCloudAt, state.lastCloudError, state.lastFingerprint, state.cloudEnabled, state.pendingUpload, state.cloudRevision]));

  const start = useCallback(async () => {
    if (starting.current) return;
    starting.current = true;
    setRunning(true);
    setFeedback(null);
    try {
      const result = await runBackup();
      const nextFeedback = result.warning ? 'backup_stateFailed'
        : result.status === 'done' ? 'dataBackup.toastDone'
        : result.status === 'skipped' ? 'dataBackup.toastSame'
        : result.status === 'busy' ? 'restore.busy'
        : result.status === 'retry' ? null
        : result.code === 'NO_SPACE' ? 'dataBackup.errNoSpace' : 'dataBackup.errWriteFail';
      setFeedback(nextFeedback);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      if (nextFeedback) {
        feedbackTimer.current = setTimeout(() => setFeedback(null), 3000);
        feedbackTimer.current?.unref?.();
      }
      refresh();
      result.upload?.then(refresh);
    } finally {
      starting.current = false;
      setRunning(false);
    }
  }, [refresh]);

  const uiStatus = overview.local === 'checking' ? 'checking' : state.lastError ? 'failed'
    : overview.local === 'current' ? state.uiStatus : overview.local;
  const uploading = overview.uploading && !!state.pendingUpload && overview.local === 'current';
  const retryUpload = uiStatus === 'ok' && state.cloudEnabled && overview.cloud !== 'current' && !uploading;
  return { ...overview, state: { ...state, uiStatus, cloud: overview.cloud, uploading, retryUpload,
    running, feedback, versionAt: overview.versionAt }, refresh, start };
}
