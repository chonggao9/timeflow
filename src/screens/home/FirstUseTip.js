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
    const key = 'timeflow_tip_' + task;
    AsyncStorage.getItem(key).then(seen => {
      if (!active || seen) return;
      setVisible(true);
      return AsyncStorage.setItem(key, '1');
    }).catch(() => {});
    return () => { active = false; };
  }, [focused, task]);

  if (!visible || !focused) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
      paddingVertical: 8, marginBottom: 12, borderRadius: 16, backgroundColor: colors.primarySoft }}>
      <Text style={{ flex: 1, color: colors.ink, fontSize: 14 }}>{task === 'focus' ? t('guide_focus') : t('guide_travel')}</Text>
      <Touch accessibilityRole="button" onPress={() => setVisible(false)}
        style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: colors.primaryStrong, fontWeight: '700' }}>{t('guide_skip')}</Text>
      </Touch>
    </View>
  );
}
