// @ts-check
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Animated, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

/** @typedef {{text: string, amount?: number | null}} Reading */
/** @typedef {{currentValues: Record<string, Reading>, from: Record<string, Reading> | null}} NumberHistory */

// Align digits from the right within each unit. Direction comes from seconds/counts, never localized strings.
/** @param {string} text */
function slots(text) {
  const keys = [];
  let unit = '', place = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (/\d/.test(text[i])) keys[i] = unit + place++;
    else if (text[i].trim()) { unit = text[i]; place = 0; }
  }
  return keys;
}

/** @param {Reading | undefined} from @param {Reading} to */
export function digitChange(from, to) {
  if (from?.amount == null || to.amount == null || from.amount === to.amount || from.text === to.text) return null;
  const old = slots(from.text);
  const keys = slots(to.text);
  if (!keys.length) return null;
  return {
    direction: to.amount > from.amount ? 1 : -1,
    previous: keys.map(key => from.text[old.indexOf(key)] || ''),
  };
}

/** @param {{ history?: React.MutableRefObject<NumberHistory>, label: string, amount?: number | null,
 * unitSize?: number, children: string, style: import('react-native').TextStyle, numberOfLines: number, adjustsFontSizeToFit: boolean }} props */
export default function RollingValue({ history, label, amount, children: text, style, unitSize, ...props }) {
  const { reduced } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Range changes remount the cards. Only an explicit range selection supplies a starting value.
  const [change, setChange] = useState(() => reduced || props.numberOfLines !== 1 ? null :
    digitChange(history?.current.from?.[label], { text, amount }));
  const [progress] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    if (history) history.current.currentValues[label] = { text, amount };
  }, [history, label, text, amount]);
  useEffect(() => {
    if (!change) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: 350, useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) setChange(null); });
    return () => animation.stop();
  }, [change, progress]);
  const unitStyle = unitSize ? { fontSize: unitSize } : undefined;
  const final = <Text {...props} style={style}>{unitSize
    ? text.split(/(\d+)/).map((part, i) => i % 2 ? part : <Text key={i} style={unitStyle}>{part}</Text>)
    : text}</Text>;
  if (!change || reduced) return final;
  const step = (style.lineHeight || 28) * fontScale * change.direction;
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [step, 0] });
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ overflow: 'hidden' }}>
      <View style={{ opacity: 0 }}>{final}</View>
      <View style={{ position: 'absolute', flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', width: '100%' }}
        onLayout={e => {
          // Preserve native text fitting on constrained cards.
          if (e.nativeEvent.layout.height > Math.abs(step) + 2) setChange(null);
        }}>
        {text.split('').map((char, i) => {
          const old = change.previous[i];
          if (old == null) return <Text key={i} style={[style, unitStyle]}>{char}</Text>;
          if (char === old) return <Text key={i} style={style}>{char}</Text>;
          return (
            <Animated.View key={i} style={{ transform: [{ translateY }] }}>
              {!!old && <Text style={[style, { position: 'absolute', top: -step }]}>{old}</Text>}
              <Text style={style}>{char}</Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}
