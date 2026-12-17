// @ts-check
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';

/** @param {{ items: Array<[string, string | number, string, React.ComponentProps<typeof Ionicons>['name']]> }} props */
export default function Bento({ items }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {[0, 2].map(start => (
        <View key={start} style={{ flexDirection: 'row', gap: 10 }}>
          {items.slice(start, start + 2).map(([label, value, detail, icon]) => (
            <View key={label} accessible style={[colors.panel, { flex: 1, padding: 14, gap: 8, borderRadius: radius.tile }]}>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                <Text style={{ color: colors.ink2, fontSize: 13, fontWeight: '600', flex: 1 }}>{label}</Text>
                <Ionicons name={icon} color={colors.primary} size={18} />
              </View>
              <Text style={{ color: colors.ink, fontSize: 23, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{value}</Text>
              {!!detail && <Text style={{ color: colors.primaryStrong, backgroundColor: colors.primaryTint, borderRadius: radius.sm,
                overflow: 'hidden', alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 7, fontSize: 12, fontWeight: '600' }}>{detail}</Text>}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
