// @ts-check
import { useState, useRef, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PRIVACY_KEY = 'timeflow_privacy_agreed';

export function usePrivacyConsent() {
  const [status, setStatus] = useState('loading');
  const busy = useRef(false);
  const reload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus('loading');
    try {
      setStatus(await AsyncStorage.getItem(PRIVACY_KEY) === '1' ? 'agreed' : 'required');
    } catch {
      setStatus('failed');
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const agree = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await AsyncStorage.setItem(PRIVACY_KEY, '1');
      setStatus('agreed');
    } catch {
      setStatus('writeFailed');
    } finally {
      busy.current = false;
    }
  };
  return { status, agree, reload };
}
