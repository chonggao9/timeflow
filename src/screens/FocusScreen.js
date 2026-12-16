import React, { useState } from 'react';
import { Alert, Text, View, Vibration } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveFocusSession, updateFocusSession, deleteFocusSession } from '../storage/store';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { refreshPomodoroWidgets } from '../utils/widgetRefresh';
import { notifyDataChanged } from '../backup/schedule';
import PomodoroTimer from '../components/PomodoroTimer';
import FirstUseTip from './home/FirstUseTip';
import { useHomeData } from './home/HomeData';

export default function FocusScreen({ navigation, route }) {
  const { t, formatDate } = useI18n();
  const { colors } = useTheme();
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
      refreshPomodoroWidgets();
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
    refreshPomodoroWidgets();
  };

  const handleDeleteFocusSession = async (id) => {
    await deleteFocusSession(id);
    await loadToday();
    refreshPomodoroWidgets();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!running && (
        <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20 }}>
          <Text style={{ color: colors.ink2, fontSize: 14 }}>{formatDate(new Date())}</Text>
        </View>
      )}
      <PomodoroTimer
        onStartFocus={refreshPomodoroWidgets}
        onSaveFocus={handleSaveFocus}
        todayFocusRecords={focus}
        onUpdateFocusSession={handleUpdateFocusSession}
        onDeleteFocusSession={handleDeleteFocusSession}
        focusHistory={history.focusSessions}
        tip={tipsEnabled && !history.focusSessions.length && <FirstUseTip task="focus" />}
        onRunningChange={setRunning}
      />
    </View>
  );
}
