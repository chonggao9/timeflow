import { Touch } from '../../components/Surface';
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';

export default function FirstUseTip({ task }) {
  const focused = useIsFocused();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!focused) {
      setVisible(false);
      return;
    }
    let active = true;
    let timer;
    const key = 'timeflow_tip_' + task;
    AsyncStorage.getItem(key).then(seen => {
      if (!active || seen) return;
      setVisible(true);
      timer = setTimeout(() => {
        if (active) setVisible(false);
      }, 3000);
      timer?.unref?.();
      return AsyncStorage.setItem(key, '1');
    }).catch(() => {});
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [focused, task]);

  if (!visible || !focused) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12,
      paddingVertical: 5, marginBottom: 6, borderRadius: 12, backgroundColor: colors.primaryTint }}>
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 12, lineHeight: 17 }}>{task === 'focus' ? t('guide_focus') : t('guide_travel')}</Text>
      <Touch accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} onPress={() => setVisible(false)}
        style={{ minHeight: 28, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: colors.primaryStrong, fontSize: 12, fontWeight: '600' }}>{t('guide_skip')}</Text>
      </Touch>
    </View>
  );
}
