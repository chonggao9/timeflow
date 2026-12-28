import { Scene, Touch } from '../components/Surface';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Alert, Vibration } from 'react-native';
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
  const { colors, isDark, setTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { focus, history, revision, loadToday, tipsEnabled } = useHomeData();
  const scene = route.params?.scene;
  const switchingTheme = React.useRef(false);
  const toggleTheme = async () => {
    if (switchingTheme.current) return;
    switchingTheme.current = true;
    try {
      await setTheme(isDark ? 'light' : 'dark');
    } catch {
      Alert.alert(t('theme.appearanceSection'), t('backup_settingFailed'));
    } finally {
      switchingTheme.current = false;
    }
  };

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
        taskId:data.taskId, habitId:data.habitId, countUp:data.countUp, complete:data.complete,
        timestamp: sessionTs,
        goalName: data.goalName,
        duration: data.duration,
        category: data.category,
        note: data.note,
        partial: data.partial ? 1 : 0,
      });
    } catch {
      return false;
    }
    notifyDataChanged();
    Vibration.vibrate(40);
    await loadToday(true);
    return true;
  };

  const handleUpdateFocusSession = async (id, patch) => {
    await updateFocusSession(id, patch);
    notifyDataChanged();
    await loadToday(true);
  };

  const handleDeleteFocusSession = async (id) => {
    await deleteFocusSession(id);
    notifyDataChanged();
    await loadToday(true);
  };

  return (
    <Scene style={{ flex: 1, backgroundColor: colors.background }}>
      <PomodoroTimer
        navigation={navigation} requestedPlan={route.params?.plan}
        topInset={insets.top}
        dateLabel={formatDate(new Date())}
        themeAction={
          <Touch accessibilityRole="button" accessibilityLabel={t(isDark ? 'theme.light' : 'theme.dark')}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            onPress={toggleTheme}
            style={{ width: 36, minHeight: 36, borderRadius: 99, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={17} color={colors.textPrimary} />
          </Touch>
        }
        onSaveFocus={handleSaveFocus}
        todayFocusRecords={focus}
        onUpdateFocusSession={handleUpdateFocusSession}
        onDeleteFocusSession={handleDeleteFocusSession}
        historyRevision={revision}
        tip={tipsEnabled && !history.hasFocus && <FirstUseTip task="focus" />}
      />
    </Scene>
  );
}
