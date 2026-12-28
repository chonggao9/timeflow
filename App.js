import React, { useEffect, useState } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Alert, AppState, Platform, View, Text, TouchableOpacity, StyleSheet, BackHandler, ScrollView } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import * as NavigationBar from 'expo-navigation-bar';
import FocusScreen from './src/screens/FocusScreen';
import TravelScreen from './src/screens/TravelScreen';
import { HomeDataProvider } from './src/screens/home/HomeData';
import { syncHabitReminders } from './src/services/habitReminders';
import { linking } from './src/linking';
import TodayScreen from './src/screens/TodayScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import { usePrivacyConsent } from './src/usePrivacyConsent';
import PrivacyAgreement from './src/screens/PrivacyAgreement';
import { translate } from './src/i18n/translations';
import { languages, systemLang } from './src/i18n/languages';
import { LANG_KEY } from './src/storage/preferenceKeys';
import { LanguageProvider, useI18n } from './src/i18n/LanguageContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { checkForUpdate, openUpdateUrl } from './src/utils/updater';
import { initBackupSchedule } from './src/backup/schedule';

import { ReduceMotion, ReducedMotionConfig } from 'react-native-reanimated';
import { DockIcon, DockIndicator } from './src/components/DockMotion';
import { Touch } from './src/components/Surface';
import TouchModal from './src/components/TouchModal';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Dock({ state, descriptors, navigation }) {
  const { colors, reduced } = useTheme();
  const [width, setWidth] = useState(0);
  const insets = useSafeAreaInsets();
  return (
    <View style={{
      backgroundColor: colors.glass,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.hairline,
      paddingBottom: Math.max(insets.bottom, 6) + 2,
      paddingHorizontal: 10,
      paddingTop: 5,
    }}>
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <DockIndicator index={state.index} cell={width / state.routes.length} color={colors.primaryTint} reduced={reduced} />
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key];
          const focused = state.index === i;
          const color = focused ? colors.primaryStrong : colors.textSecondary;
          return (
            <Touch key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }}
              accessibilityLabel={options.tabBarLabel}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-start', minHeight: 46, paddingVertical: 2, gap: 2 }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
              }}>
              <DockIcon focused={focused} name={route.name} reduced={reduced}>
                {options.tabBarIcon({ focused, color })}
              </DockIcon>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color, fontWeight: focused ? '700' : '500', fontSize: 11, textAlign: 'center' }}>{options.tabBarLabel}</Text>
            </Touch>
          );
        })}
      </View>
    </View>
  );
}

const Tab = createBottomTabNavigator();

function TabNavigator() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <Tab.Navigator initialRouteName="Today" sceneContainerStyle={{ backgroundColor: colors.background }} backBehavior="history" tabBar={props => <Dock {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen name="Today" component={TodayScreen} options={{
        tabBarLabel: t('today_title'),
        tabBarIcon: ({focused,color}) => <Ionicons name={focused ? 'calendar' : 'calendar-outline'} size={22} color={color} />,
      }} />
      <Tab.Screen
        name="Home"
        component={FocusScreen}
        options={{
          lazy: false,
          tabBarLabel: t('tab_focus'),
          tabBarIcon: ({ focused, color }) => (
            <Ionicons name={focused ? 'time' : 'time-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Travel"
        component={TravelScreen}
        options={{
          lazy: false,
          tabBarLabel: t('tab_travel'),
          tabBarIcon: ({ focused, color }) => (
            <Ionicons name={focused ? 'car' : 'car-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: t('tab.profile'),
          tabBarIcon: ({ focused, color }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function PrivacyModal({ status, onAgree }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [showDoc, setShowDoc] = useState(false);

  const failed = status === 'failed';

  return (
    <TouchModal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => showDoc ? setShowDoc(false) : BackHandler.exitApp()}>
      <View style={[privacyStyles.overlay, { backgroundColor: colors.scrim }]}>
        <ScrollView style={[privacyStyles.box, { backgroundColor: colors.card }]} contentContainerStyle={privacyStyles.body}>
            <Text style={[privacyStyles.title, { color: colors.textPrimary }]}>
              {t('privacy_noticeTitle')}
            </Text>
            <Text style={[privacyStyles.content, { color: colors.textSecondary }]}>
              {t('privacy_notice')}
            </Text>

            <TouchableOpacity
              style={privacyStyles.linkWrap}
              onPress={() => setShowDoc(true)}
              activeOpacity={0.7}
            >
              <Text style={[privacyStyles.link, { color: colors.primary }]}>
                {t('privacy_view')}
              </Text>
            </TouchableOpacity>

            {(failed || status === 'writeFailed') && (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.warn }}>
                {t(failed ? 'privacy_readFailed' : 'home.failBody')}
              </Text>
            )}
            <View style={privacyStyles.btnRow}>
              <TouchableOpacity
                style={[privacyStyles.btn, { backgroundColor: colors.surfaceSecondary }]}
                onPress={() => {
                  if (Platform.OS === 'android') BackHandler.exitApp();
                }}
                activeOpacity={0.7}
              >
                <Text style={[privacyStyles.btnText, { color: colors.textSecondary }]}>
                  {t('privacy_exit')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[privacyStyles.btn, { backgroundColor: colors.primary }]}
                onPress={onAgree}
                activeOpacity={0.8}
              >
                <Text style={[privacyStyles.btnText, { color: colors.onPrimary, fontWeight: '600' }]}>
                  {t(failed ? 'error_reload' : 'privacy_agree')}
                </Text>
              </TouchableOpacity>
            </View>
        </ScrollView>
      </View>

      <TouchModal visible={showDoc} statusBarTranslucent animationType="slide" onRequestClose={() => setShowDoc(false)}>
        <PrivacyAgreement onClose={() => setShowDoc(false)} />
      </TouchModal>
    </TouchModal>
  );
}

const privacyStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  box: {
    width: '100%',
    borderRadius: 24,
    flexGrow: 0,
    maxHeight: '85%',
    maxWidth: 400,
  },
  body: {
    padding: 22,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
  },
  content: {
    fontSize: 13.5,
    lineHeight: 21,
    marginBottom: 12,
  },
  linkWrap: {
    minHeight: 48, justifyContent: 'center',
    alignSelf: 'center',
    paddingVertical: 6,
    marginBottom: 18,
  },
  link: {
    fontSize: 13,
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  btn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    textAlign: 'center',
    fontSize: 14,
  },
});

function AppInner() {
  const { t } = useI18n();
  const { isDark, colors } = useTheme();
  const { status, agree, reload } = usePrivacyConsent();
  const privacyAgreed = status === 'agreed';
  const updateCheckedRef = React.useRef(false);

  // 启动时检查新版本与触发自动备份（仅在用户同意隐私政策后执行一次，防止语言切换重弹）
  useEffect(() => {
    if (!privacyAgreed) return;

    if (!updateCheckedRef.current) {
      updateCheckedRef.current = true;
      (async () => {
        try {
          const dismissed = await AsyncStorage.getItem('timeflow_dismissed_update');
          const u = await checkForUpdate();
          if (!u || u.latestVersion === dismissed) return;
          Alert.alert(
            t('update.title'),
            `${t('update.current', { c: u.currentVersion })}\n${t('update.latest', { l: u.latestVersion })}\n${t('update.body')}`,
            [
              {
                text: t('update.later'),
                style: 'cancel',
                onPress: () => {
                  AsyncStorage.setItem('timeflow_dismissed_update', u.latestVersion).catch(() => {});
                },
              },
              { text: t('update.go'), onPress: () => openUpdateUrl(u) },
            ],
          );
        } catch (e) {}
      })();
    }

    initBackupSchedule();
  }, [privacyAgreed]);

  useEffect(() => {
    if (!privacyAgreed) return;
    syncHabitReminders(t);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') syncHabitReminders(t);
    });
    return () => subscription.remove();
  }, [privacyAgreed, t]);

  const navTheme = React.useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: colors.background,
        card: colors.card,
        text: colors.textPrimary,
        border: colors.hairline,
        primary: colors.primary,
      },
    };
  }, [isDark, colors]);

  if (status === 'loading') return <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />;
  if (!privacyAgreed) return <PrivacyModal status={status} onAgree={status === 'failed' ? reload : agree} />;

  return (
    <NavigationContainer theme={navTheme} linking={linking}>
      <HomeDataProvider tipsEnabled={privacyAgreed === true}><TabNavigator /></HomeDataProvider>
    </NavigationContainer>
  );
}

// 主题根组件：状态栏 + Android 系统导航栏随主题切换；水合前不渲染避免闪色
function Root() {
  const { colors, isDark, hydrated, reduced } = useTheme();

  useEffect(() => {
    if (!hydrated) return; // 水合前不写系统导航栏，避免闪色
    if (Platform.OS === 'android') {
      try {
        NavigationBar.setBackgroundColorAsync(colors.background);
        NavigationBar.setButtonStyleAsync(isDark ? 'light' : 'dark');
      } catch (e) { /* 忽略 */ }
    }
  }, [colors.background, isDark, hydrated]);

  const shown = React.useRef(false);
  const onReady = React.useCallback(() => {
    if (shown.current) return;
    shown.current = true;
    SplashScreen.setOptions({ fade: !reduced, duration: reduced ? 0 : 180 });
    SplashScreen.hide();
  }, [reduced]);

  if (!hydrated) return null;

  return (
    <View onLayout={onReady} style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.background} />
      <ReducedMotionConfig mode={reduced ? ReduceMotion.Always : ReduceMotion.Never} />
      <AppInner />
    </View>
  );
}

// 错误边界组件：拦截未捕获的渲染异常，杜绝全屏空白
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary caught error]', error, errorInfo);
    this.setState({ errorInfo });
    AsyncStorage.getItem(LANG_KEY).then(lang => {
      if (languages.includes(lang)) this.setState({ lang });
    }).catch(() => {});
  }

  errorText = key => translate(this.state.lang || systemLang(), key);

  handleCopy = async () => {
    try {
      const err = this.state.error;
      const text = `Error: ${err?.name || 'Error'}: ${err?.message || 'unknown'}\n\nStack:\n${err?.stack || 'no stack'}\n\nComponentStack:\n${this.state.errorInfo?.componentStack || 'none'}`;
      await Clipboard.setStringAsync(text);
      Alert.alert(this.errorText('error_copied'), this.errorText('error_clipboard'));
    } catch (e) {}
  };

  render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || this.errorText('error_unknown');
      const stack = this.state.error?.stack || '';
      return (
        <View onLayout={SplashScreen.hide} style={errStyles.container}>
          <Ionicons name="alert-circle" size={52} color="#B02D32" style={errStyles.icon} />
          <Text style={errStyles.title}>{this.errorText('error_screen')}</Text>
          <Text style={errStyles.msg}>{errorMsg}</Text>
          {!!stack && (
            <ScrollView style={errStyles.stackBox} contentContainerStyle={errStyles.stackBoxContent}>
              <Text style={errStyles.stackText}>{stack}</Text>
            </ScrollView>
          )}
          <View style={errStyles.btnRow}>
            <TouchableOpacity
              style={[errStyles.btn, errStyles.btnSecondary]}
              onPress={this.handleCopy}
              activeOpacity={0.8}
            >
              <Text style={errStyles.btnSecondaryText}>{this.errorText('error_copy')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={errStyles.btn}
              onPress={() => this.setState({ hasError: false, error: null, errorInfo: null })}
              activeOpacity={0.8}
            >
              <Text style={errStyles.btnText}>{this.errorText('error_reload')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const errStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F5F6FA',
  },
  icon: {
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 8,
  },
  msg: {
    fontSize: 14,
    color: '#B02D32',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 14,
    fontWeight: '600',
  },
  stackBox: {
    maxHeight: 140,
    width: '100%',
    backgroundColor: '#EEF1F7',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DFE4EF',
    marginBottom: 20,
  },
  stackBoxContent: {
    padding: 12,
  },
  stackText: {
    fontSize: 11,
    color: '#526077',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  btn: {
    minHeight: 48,
    backgroundColor: '#294ACA',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecondary: {
    backgroundColor: '#EEF1F7',
  },
  btnSecondaryText: {
    color: '#0F172A',
    fontWeight: '600',
    fontSize: 14,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
});

export default function App() {
  const [viewport, setViewport] = useState(null);
  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={({ nativeEvent: { layout } }) => {
      if (layout.width > 0 && layout.height > 0) setViewport(layout);
    }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <ThemeProvider viewport={viewport}>
            <LanguageProvider>
              <Root />
            </LanguageProvider>
          </ThemeProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
