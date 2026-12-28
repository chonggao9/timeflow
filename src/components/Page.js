import React, { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import TouchModal from './TouchModal';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeContext';
import usePresence, { exitTouchProps } from './usePresence';

// Only an explicit page dismissal waits for the exit. Nested back actions and business navigation stay immediate.
export function usePage(visible, onClose) {
  const { reduced } = useTheme();
  const [closing, setClosing] = useState(false);
  const { present, progress } = usePresence(visible && !closing, reduced, 260, 220);
  useEffect(() => {
    if (closing && (!visible || !present)) {
      setClosing(false);
      if (visible) onClose();
    }
  }, [closing, present, visible, onClose]);
  const close = () => {
    if (closing) return;
    if (reduced) onClose();
    else setClosing(true);
  };
  return { close, closing, progress, visible: visible && present };
}

export default function Page({ page, onRequestClose, children }) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const { progress } = page;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: width * (1 - progress.value) }] }));
  return (
    <TouchModal transparent visible={page.visible} statusBarTranslucent animationType="none" onRequestClose={onRequestClose}>
      <Animated.View pointerEvents={page.closing ? 'none' : 'auto'}
        importantForAccessibility={page.closing ? 'no-hide-descendants' : 'auto'}
        style={[{ flex: 1, backgroundColor: colors.background }, style]}>
        {children}
      </Animated.View>
      {page.closing && <View style={StyleSheet.absoluteFill} {...exitTouchProps} />}
    </TouchModal>
  );
}
