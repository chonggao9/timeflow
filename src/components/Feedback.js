import { Touch } from './Surface';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';

export function UndoNotice({ message, onUndo, countdown = false }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View style={{
      backgroundColor: colors.feedback, borderRadius: 14, flexDirection: 'row',
      alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingVertical: 4,
    }}>
      <Text accessibilityLiveRegion={countdown ? 'none' : 'polite'}
        style={{ flex: 1, color: colors.onFeedback, fontSize: 14, fontWeight: '600' }}>
        {message}
      </Text>
      <Touch accessibilityRole="button" accessibilityLabel={t('common.undo')}
        onPress={onUndo} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }}>
        <Text style={{ color: colors.feedbackAction, fontSize: 15, fontWeight: '700' }}>{t('common.undo')}</Text>
      </Touch>
    </View>
  );
}

export function useToast(bottom = 90) {
  const { colors } = useTheme();
  const [msg, setMsg] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const show = useCallback((text) => {
    if (!text) return;
    setMsg(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2200);
  }, []);

  const node = msg ? (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, ...(colors.apple ? { top: 56 } : { bottom }), alignItems: 'center', zIndex: 999 }}>
      <View style={{
        maxWidth: '85%', backgroundColor: colors.feedback, borderRadius: colors.apple ? 28 : 12,
        paddingHorizontal: 16, paddingVertical: 10,
      }}>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.onFeedback, fontSize: 14, fontWeight: '500', lineHeight: 19 }}>{msg}</Text>
      </View>
    </View>
  ) : null;

  return { show, node };
}
