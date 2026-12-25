import { Ionicons } from '@expo/vector-icons';
import { FeedbackMotion } from './FeedbackMotion';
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
        style={{ flex: 1, color: colors.onFeedback, fontSize: 12.5, lineHeight: 17, fontWeight: '500', paddingVertical: 6 }}>
        {message}
      </Text>
      <Touch accessibilityRole="button" accessibilityLabel={t('common.undo')}
        onPress={onUndo} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }}>
        <Text style={{ color: colors.feedbackAction, fontSize: 12.5, fontWeight: '600' }}>{t('common.undo')}</Text>
      </Touch>
    </View>
  );
}

const icons = { info: 'information-circle-outline', success: 'checkmark-circle-outline', warning: 'alert-circle-outline', error: 'close-circle-outline' };

export function useToast() {
  const { colors } = useTheme();
  const [msg, setMsg] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const show = useCallback((text, tone = 'info') => {
    if (!text) return;
    setMsg({ text, tone });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3000);
    timer.current?.unref?.();
  }, []);

  const node = msg ? (
    <FeedbackMotion top pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 54, alignItems: 'center', zIndex: 999 }}>
      <View style={[colors.shadow?.float, {
        maxWidth: '86%', backgroundColor: colors.feedback, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 7,
        paddingHorizontal: 16, paddingVertical: 8,
      }]}>
        <Ionicons accessible={false} name={icons[msg.tone]} size={17} color={colors.onFeedback} />
        <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: colors.onFeedback, fontSize: 12.5, fontWeight: '500', lineHeight: 17 }}>{msg.text}</Text>
      </View>
    </FeedbackMotion>
  ) : null;

  return { show, node };
}
