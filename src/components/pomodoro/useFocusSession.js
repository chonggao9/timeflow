// @ts-check
import { useRef, useCallback, useEffect } from 'react';
import { saveState } from '../../pomodoro/stateStore';
import { reconcileEndNotification } from '../../pomodoro/settle';
import { schedulePauseReminder, cancelPauseReminder } from '../../pomodoro/notifications';

/**
 * @typedef {import('../../types').PomodoroState} State
 * @param {{current: State | null}} engineRef
 * @param {(mode: State['mode']) => {title:string, body:string}} endNotificationTexts
 */
export function useFocusSession(engineRef, endNotificationTexts) {
  const generation = useRef(0);
  const pauseNotifIdRef = useRef(/** @type {string | null} */ (null));

  const clearPauseReminder = useCallback(() => {
    generation.current++;
    if (pauseNotifIdRef.current) {
      cancelPauseReminder(pauseNotifIdRef.current);
      pauseNotifIdRef.current = null;
    }
  }, []);

  useEffect(() => clearPauseReminder, [clearPauseReminder]);

  const remindIfPaused = useCallback(async () => {
    clearPauseReminder();
    const request = generation.current;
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
    } catch (e) {}
    if (engineRef.current === next) engineRef.current = saved;
    return saved;
  }, [engineRef, endNotificationTexts]);

  return { persistEngine, clearPauseReminder, remindIfPaused };
}
