import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChoiceLabel } from './InsightsMotion';
import { Touch } from '../Surface';
import { useTheme } from '../../theme/ThemeContext';

export default function RangeChip({ label, accessibilityLabel = label, selected, onPress, onLayout, sliding, dense = false }) {
  const { colors } = useTheme();
  const Label = sliding ? ChoiceLabel : Text;
  return (
    <Touch accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }}
      onLayout={onLayout} onPress={onPress} activeOpacity={0.7} style={s.target}>
      <View style={[s.pill, dense && { paddingHorizontal: 8 }, !sliding && selected && { backgroundColor: colors.primaryTint }]}>
        <Label {...(sliding && { selected })} style={[s.label, { color: selected ? colors.primaryStrong : colors.textSecondary },
          selected && { fontWeight: '600' }]}>{label}</Label>
      </View>
    </Touch>
  );
}

const s = StyleSheet.create({
  target: { maxWidth: '100%', minHeight: 48, minWidth: 48, justifyContent: 'center' },
  pill: { minHeight: 32, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 99, justifyContent: 'center' },
  label: { textAlign: 'center', fontSize: 12.5, fontWeight: '500' },
});
