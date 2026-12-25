import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { UndoNotice } from '../Feedback';
import { FeedbackMotion, UndoTrack } from '../FeedbackMotion';
import { useTheme } from '../../theme/ThemeContext';

export default function UndoBar({ visible, message, onUndo, onDismiss, expiresAt }) {
  const { colors } = useTheme();
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(onDismiss, Math.max(0, expiresAt - Date.now()));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= expiresAt) {
        clearTimeout(timer);
        onDismiss();
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [visible, expiresAt, onDismiss]);

  if (!visible || Date.now() >= expiresAt) return null;
  return (
    <FeedbackMotion key={expiresAt} style={[colors.shadow.float, {
      marginHorizontal: 16, marginVertical: 4, borderRadius: 14, backgroundColor: colors.feedback,
    }]}>
      <UndoNotice message={message} onUndo={onUndo} />
      <UndoTrack expiresAt={expiresAt} />
    </FeedbackMotion>
  );
}
