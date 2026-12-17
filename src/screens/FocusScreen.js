import { Scene, Touch } from '../components/Surface';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, Text, View, Vibration } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveFocusSession, updateFocusSession, deleteFocusSession } from '../storage/store';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { notifyDataChanged } from '../backup/schedule';
import PomodoroTimer from '../components/PomodoroTimer';
import FirstUseTip from './home/FirstUseTip';
import { useHomeData } from './home/HomeData';

export default function FocusScreen({ navigation, route }) {
  const { t, formatDate } = useI18n();
  const { colors, isDark, setTheme, setSkin } = useTheme();
  const insets = useSafeAreaInsets();
  const { focus, history, loadToday, tipsEnabled } = useHomeData();
  const [running, setRunning] = useState(false);
  const scene = route.params?.scene;

  useFocusEffect(React.useCallback(() => {
    if (!scene) return;
    navigation.setParams({ scene: undefined });
    if (scene === 'travel') navigation.navigate('Travel');
  }, [navigation, scene]));


  const handleSaveFocus = async (data) => {
    const sessionTs = (data && data.timestamp) || Date.now();
    try {
      await saveFocusSession({
        id: data.sessionId,
        timestamp: sessionTs,
        goalName: data.goalName,
        duration: data.duration,
        category: data.category,
        note: data.note,
        partial: data.partial ? 1 : 0,
      });
      Vibration.vibrate(40);
      await loadToday();
      notifyDataChanged();
      return true;
    } catch (e) {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
      return false;
    }
  };

  const handleUpdateFocusSession = async (id, patch) => {
    await updateFocusSession(id, patch);
    await loadToday();
  };

  const handleDeleteFocusSession = async (id) => {
    await deleteFocusSession(id);
    await loadToday();
  };

  return (
    <Scene aura={colors.blue} style={{ flex: 1, backgroundColor: colors.bg }}>
      {!running && (
        <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.ink2, fontSize: 13, fontWeight: '600' }}>{formatDate(new Date())}</Text>
          <Touch accessibilityRole="button" onPress={() => setSkin(colors.apple ? 'coral' : 'apple')}
            style={[colors.panel, { paddingHorizontal: 12, minHeight: 48, justifyContent: 'center' }]}>
            <Text style={{ color: colors.ink, fontWeight: '600' }}>{t(colors.apple ? 'theme.skinCoral' : 'theme_skinApple')}</Text>
          </Touch>
          <Touch accessibilityRole="button" accessibilityLabel={t(isDark ? 'theme.light' : 'theme.dark')}
            onPress={() => setTheme(isDark ? 'light' : 'dark')}
            style={[colors.panel, { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={19} color={colors.ink} />
          </Touch>
        </View>
      )}
      <PomodoroTimer
        onSaveFocus={handleSaveFocus}
        todayFocusRecords={focus}
        onUpdateFocusSession={handleUpdateFocusSession}
        onDeleteFocusSession={handleDeleteFocusSession}
        focusHistory={history.focusSessions}
        tip={tipsEnabled && !history.focusSessions.length && <FirstUseTip task="focus" />}
        onRunningChange={setRunning}
      />
    </Scene>
  );
}
