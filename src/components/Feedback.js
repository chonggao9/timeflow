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
      alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingVertical: 0,
    }}>
      <Text accessibilityLiveRegion={countdown ? 'none' : 'polite'}
        style={{ flex: 1, color: colors.onFeedback, fontSize: 12.5, lineHeight: 17, fontWeight: '500' }}>
        {message}
      </Text>
      <Touch accessibilityRole="button" accessibilityLabel={t('common.undo')}
        onPress={onUndo} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }}>
        <Text style={{ color: colors.feedbackAction, fontSize: 12.5, fontWeight: '600' }}>{t('common.undo')}</Text>
      </Touch>
    </View>
  );
}

export function useToast() {
  const { colors } = useTheme();
  const [msg, setMsg] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const show = useCallback((text) => {
    if (!text) return;
    setMsg(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3000);
    timer.current?.unref?.();
  }, []);

  const node = msg ? (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 54, alignItems: 'center', zIndex: 999 }}>
      <View style={[colors.shadow?.float, {
        maxWidth: '86%', backgroundColor: colors.feedback, borderRadius: 99,
        paddingHorizontal: 16, paddingVertical: 8,
      }]}>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.onFeedback, fontSize: 12.5, fontWeight: '500', lineHeight: 17 }}>{msg}</Text>
      </View>
    </View>
  ) : null;

  return { show, node };
}
