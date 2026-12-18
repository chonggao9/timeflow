// @ts-check
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';

/** @param {{ items: Array<[string, string | number, string, React.ComponentProps<typeof Ionicons>['name']]> }} props */
export default function Bento({ items }) {
  const { colors, layout } = useTheme();
  const gap = layout?.gap || 12;
  return (
    <View style={{ gap }}>
      {[0, 2].map(start => (
        <View key={start} style={{ flexDirection: 'row', gap }}>
          {items.slice(start, start + 2).map(([label, value, detail, icon]) => {
            const text = String(value ?? '');
            const compactValue = typeof value === 'string' && text.length > 10;
            return (
              <View key={label} accessible style={[colors.panel, { flex: 1, padding: 15, gap: 8, borderRadius: radius.lg, justifyContent: 'space-between' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '500', flex: 1 }}>{label}</Text>
                  <Ionicons name={icon} color={colors.primary} size={16} />
                </View>
                <Text
                  numberOfLines={compactValue ? 2 : 1}
                  adjustsFontSizeToFit={!compactValue}
                  style={{
                    color: colors.textPrimary,
                    fontSize: compactValue ? 15 : 22,
                    lineHeight: compactValue ? 20 : 27,
                    fontWeight: '600',
                    letterSpacing: compactValue ? -0.1 : -0.4,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {value}
                </Text>
                {!!detail && <Text numberOfLines={1} style={{ color: colors.primaryStrong, backgroundColor: colors.primaryTint, borderRadius: 8,
                  overflow: 'hidden', alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 8, fontSize: 11, fontWeight: '600' }}>{detail}</Text>}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
