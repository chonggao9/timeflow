// @ts-check
import { useRef, useCallback, useEffect } from 'react';
import { saveState } from '../../pomodoro/stateStore';
import { reconcileEndNotification } from '../../pomodoro/settle';
import { schedulePauseReminder, cancelPauseReminder, clearScheduledPauses, cancelEndNotification } from '../../pomodoro/notifications';

/**
 * @typedef {import('../../types').PomodoroState} State
 * @param {{current: State | null}} engineRef
 * @param {(mode: State['mode']) => {title:string, body:string}} endNotificationTexts
 * @param {() => void} [onWriteFailure]
 */
export function useFocusSession(engineRef, endNotificationTexts, onWriteFailure = () => {}) {
  const generation = useRef(0);
  const pauseNotifIdRef = useRef(/** @type {string | null} */ (null));

  const clearing = useRef(Promise.resolve());
  const clearPauseReminder = useCallback(() => {
    generation.current++;
    clearing.current = clearing.current.then(() => clearScheduledPauses());
    if (pauseNotifIdRef.current) {
      cancelPauseReminder(pauseNotifIdRef.current);
      pauseNotifIdRef.current = null;
    }
  }, []);

  useEffect(() => clearPauseReminder, [clearPauseReminder]);

  const remindIfPaused = useCallback(async () => {
    clearPauseReminder();
    const request = generation.current;
    await clearing.current;
    if (request !== generation.current) return;
    const id = await schedulePauseReminder(10);
    if (request === generation.current) pauseNotifIdRef.current = id;
    else if (id) await cancelPauseReminder(id);
  }, [clearPauseReminder]);

  const persistEngine = useCallback(/** @param {State} next @param {State | null} [prev] */ async (next, prev = null) => {
    engineRef.current = next;
    let saved = next;
    try {
      const committed = await saveState(next);
      saved = await reconcileEndNotification(committed, endNotificationTexts(committed.mode), prev);
    } catch {
      if (prev?.notifId && prev.notifId !== next.notifId) await cancelEndNotification(prev);
      if (engineRef.current === next) onWriteFailure();
      return null;
    }
    if (engineRef.current === next) engineRef.current = saved;
    return saved;
  }, [engineRef, endNotificationTexts, onWriteFailure]);

  return { persistEngine, clearPauseReminder, remindIfPaused };
}
