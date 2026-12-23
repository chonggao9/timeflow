import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import { UndoNotice } from '../Feedback';
import { useTheme } from '../../theme/ThemeContext';

export default function UndoBar({
  visible,
  message,
  onUndo,
  onDismiss,
  duration = 5000,
}) {
  const { colors } = useTheme();
  const progressAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      fadeAnim.setValue(0);
      progressAnim.setValue(1);

      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();

      Animated.timing(progressAnim, {
        toValue: 0,
        duration,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished && onDismiss) {
          onDismiss();
        }
      });
    } else {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
    return () => {
      progressAnim.stopAnimation();
      fadeAnim.stopAnimation();
    };
  }, [visible, duration, onDismiss, progressAnim, fadeAnim]);

  if (!visible) return null;

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          backgroundColor: colors.feedback,
        },
      ]}
    >
      <UndoNotice message={message} onUndo={onUndo} />
      {/* 底部进度条 */}
      <View style={[styles.track, { backgroundColor: colors.onFeedback + '26' }]}>
        <Animated.View
          style={[
            styles.progressBar,
            {
              width: progressWidth,
              backgroundColor: colors.feedbackAction,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  track: {
    height: 3,
    width: '100%',
  },
  progressBar: {
    height: 3,
  },
});
