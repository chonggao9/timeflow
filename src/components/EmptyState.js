import React from 'react';
import { Text, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { Btn } from './Controls';

const appear = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 6 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }] },
}).duration(200);

export default function EmptyState({ icon, title, hint, action, onPress, primary = false }) {
  const { colors, reduced } = useTheme();
  return <Animated.View entering={reduced ? undefined : appear}
    style={{ padding: 20, alignItems: 'center', gap: 10 }}>
    <Ionicons name={icon} size={36} color={primary ? colors.travel : colors.textSecondary} />
    <Text accessibilityLiveRegion="polite" style={{ textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.textPrimary }}>
      {title}
    </Text>
    {!!hint && <Text style={{ textAlign: 'center', fontSize: 14, color: colors.textSecondary }}>{hint}</Text>}
    {!!action && <View style={{ maxWidth: '100%' }}>
      <Btn variant={primary ? 'primary' : 'ghost'} label={action} onPress={onPress} />
    </View>}
  </Animated.View>;
}
