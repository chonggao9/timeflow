// @ts-check
import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';

/** @param {{ travel?: boolean, items: Array<[string, string | number, string, React.ComponentProps<typeof Ionicons>['name']]> }} props */
export default function Bento({ items, travel = false }) {
  const { colors, layout } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const gap = layout?.gap || 12;
  return (
    <View style={{ gap }}>
      {[0, 2].map(start => (
        <View key={start} style={{ flexDirection: stack ? 'column' : 'row', gap }}>
          {items.slice(start, start + 2).map(([label, value, detail, icon], index) => {
            const lead = start === 0 && index === (travel ? 1 : 0);
            const text = String(value ?? '');
            const compactValue = typeof value === 'string' && text.length > 10;
            const isPositive = typeof detail === 'string' && detail.includes('+');
            return (
              <View key={label} accessible style={[colors.panel, lead && { backgroundColor: travel ? colors.travelTint : colors.primaryTint }, !stack && { flex: 1 }, { padding: 16, gap: 8, borderRadius: radius.lg, justifyContent: 'space-between' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12.5, fontWeight: '500', flex: 1 }}>{label}</Text>
                  <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: lead ? colors.card : colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={icon} color={travel ? colors.travel : colors.primary} size={14} />
                  </View>
                </View>
                <Text
                  numberOfLines={compactValue ? 2 : 1}
                  adjustsFontSizeToFit={!compactValue}
                  style={{
                    color: colors.textPrimary,
                    fontSize: compactValue ? 15 : lead ? 24 : 21,
                    lineHeight: compactValue ? 20 : 28,
                    fontWeight: '600',
                    letterSpacing: compactValue ? -0.1 : -0.4,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {value}
                </Text>
                {!!detail && (
                  <Text style={{ color: isPositive && !lead ? colors.success : colors.textSecondary, fontSize: 11.5, fontWeight: '500', lineHeight: 15 }}>
                    {detail}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
