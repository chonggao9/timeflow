import { Touch } from '../Surface';
import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Dialog } from '../Controls';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';

export const AMBIENT_OPTIONS = [
  { key: 'none', icon: 'volume-mute-outline', label: 'pomodoro.ambient_none' },
  { key: 'cafe', icon: 'cafe-outline', label: 'pomodoro.ambient_cafe' },
  { key: 'rain', icon: 'rainy-outline', label: 'pomodoro.ambient_rain' },
  { key: 'ocean', icon: 'boat-outline', label: 'pomodoro.ambient_ocean' },
  { key: 'forest', icon: 'leaf-outline', label: 'pomodoro.ambient_forest' },
  { key: 'fire', icon: 'bonfire-outline', label: 'pomodoro.ambient_fire' },
  { key: 'train', icon: 'train-outline', label: 'pomodoro.ambient_train' },
  { key: 'stream', icon: 'water-outline', label: 'pomodoro.ambient_stream' },
];

export default function AmbientPicker({ value, onSelect }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 360 || fontScale > 1.1 ? 2 : 4;
  const current = AMBIENT_OPTIONS.find(item => item.key === value) || AMBIENT_OPTIONS[0];
  const title = t('pomodoro.bgSound');
  const close = () => setOpen(false);

  return (
    <>
      <Touch style={colors.apple ? [colors.panel, { flex: 1, minHeight: 60, padding: 10, gap: 8, flexDirection: 'row', alignItems: 'center' }] : styles.button} accessibilityRole="button"
        accessibilityLabel={title + ' · ' + t(current.label)} onPress={() => setOpen(true)}>
        <Ionicons name={current.icon} size={22} color={value === 'none' ? colors.ink2 : colors.primary} />
        {colors.apple && <View style={{ flex: 1 }}>
          <Text style={{ color: colors.ink2, fontSize: 12 }}>{title}</Text>
          <Text style={{ color: colors.ink, fontSize: 14, fontWeight: '700' }}>{t(current.label)}</Text>
        </View>}
      </Touch>
      <Dialog sheet={colors.apple} visible={open} onClose={close}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Touch accessibilityRole="button" accessibilityLabel={t('common_close')}
            style={styles.button} onPress={close}>
            <Ionicons name="close" size={22} color={colors.ink2} />
          </Touch>
        </View>
        {AMBIENT_OPTIONS.map((first, index) => index % columns === 0 && (
          <View key={first.key} style={styles.row}>
            {AMBIENT_OPTIONS.slice(index, index + columns).map(item => {
              const selected = item.key === value;
              const color = selected ? colors.primaryStrong : colors.ink;
              const label = t(item.label);
              return (
                <Touch key={item.key} accessibilityRole="radio"
                  accessibilityState={{ checked: selected }} accessibilityLabel={label}
                  onPress={() => { close(); onSelect(item.key); }}
                  style={[styles.option, {
                    backgroundColor: selected ? colors.primaryTint : colors.chip,
                    borderColor: selected ? colors.primary : 'transparent',
                  }]}>
                  {selected && <Ionicons name="checkmark" size={14} color={color} style={styles.check} />}
                  <Ionicons name={item.icon} size={22} color={color} />
                  <Text style={[styles.label, { color, fontWeight: selected ? '700' : '400' }]}>{label}</Text>
                </Touch>
              );
            })}
          </View>
        ))}
      </Dialog>
    </>
  );
}

const styles = StyleSheet.create({
  button: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: -8, marginRight: -8, marginBottom: -8 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1, minHeight: 64, paddingVertical: 6, gap: 3, borderRadius: 12, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  check: { position: 'absolute', top: 3, right: 3 },
  label: { fontSize: 13, textAlign: 'center' },
});
