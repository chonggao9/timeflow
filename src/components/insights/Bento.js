// @ts-check
import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import RollingValue from './RollingValue';
import Svg, { Circle, Path } from 'react-native-svg';
import { Gradient } from '../Surface';
import { useTheme } from '../../theme/ThemeContext';

/** @param {{ travel?: boolean, numbers?: React.MutableRefObject<import('./RollingValue').NumberHistory>, amounts?: (number | null)[], items: Array<[string, string | number, string, React.ComponentProps<typeof Ionicons>['name']]> }} props */
export default function Bento({ items, numbers, amounts = [], travel = false }) {
  const { colors, layout } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const ink = travel ? colors.travel : colors.primaryStrong;
  const tint = travel ? colors.travelTint : colors.primaryTint;

  /** @param {number} index */
  function metric(index) {
    const [label, value, detail, icon] = items[index];
    const lead = index === 0;
    const text = String(value);
    const message = lead && travel && amounts[index] == null && text !== '—';
    const large = lead && !message;
    return (
      <View key={label} accessible accessibilityLabel={[label, text, detail].filter(Boolean).join(', ')}
        style={[{ gap: 4 }, !lead && !stack && { flex: 1 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={icon} color={ink} size={lead ? 18 : 15} />
          <Text style={{ flexShrink: 1, color: ink, fontSize: lead ? 14 : 13, fontWeight: '600' }}>{label}</Text>
        </View>
        <RollingValue history={numbers} label={label} amount={amounts[index]}
          numberOfLines={message ? 0 : 1} adjustsFontSizeToFit={!message} unitSize={large && /\d/.test(text) ? 17 : undefined}
          style={{ color: colors.textPrimary, fontSize: large ? (stack ? 36 : 42) : 22,
            lineHeight: large ? 52 : 30, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
          {text}
        </RollingValue>
        {!!detail && <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{detail}</Text>}
      </View>
    );
  }

  return (
    <View style={{ borderRadius: 24, padding: 20, gap: 16, overflow: 'hidden' }}>
      <Gradient diagonal rounded={24} stops={[tint, colors.card]} />
      {metricArt(travel, ink)}
      {metric(0)}
      <View style={{ flexDirection: stack ? 'column' : 'row', gap: layout.gap,
        borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 14 }}>
        {[1, 2].map(metric)}
      </View>
    </View>
  );
}

/** @param {{rows: string[][], travel?: boolean}} props */
export function MetricRows({ rows, travel }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 12, paddingHorizontal: 4 }}>
      {rows.map(([label, value, note]) => (
        <View key={label} accessible style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' }}>
          <Text style={{ color: travel ? colors.travel : colors.primaryStrong, fontSize: 13 }}>{label}</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>{value}</Text>
          {!!note && <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{note}</Text>}
        </View>
      ))}
    </View>
  );
}

/** @param {boolean} travel @param {string} ink @param {boolean} [small] */
export function metricArt(travel, ink, small = false) {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', right: -8, top: 0, opacity: small ? 0.075 : 0.1 }}>
      <Svg width={small ? 100 : 144} height={small ? 70 : 100} viewBox="0 0 144 100">
        {travel ? <>
          <Path d="M8 88 H45 Q62 88 62 71 V58 Q62 40 80 40 H110 Q126 40 126 24 V0"
            stroke={ink} strokeWidth={3} fill="none" />
          <Circle cx={62} cy={66} r={6} fill={ink} />
          <Circle cx={104} cy={40} r={6} fill={ink} />
        </> : Array.from({ length: 8 }, (_, i) => (
          <Path key={i} d={'M0 ' + (78 + i * 3) + ' C58 80 60 ' + (4 + i * 7) + ' 150 ' + (18 + i * 6)}
            stroke={ink} strokeWidth={1.5} fill="none" />
        ))}
      </Svg>
    </View>
  );
}
