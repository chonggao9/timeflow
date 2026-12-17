import React, { useEffect, useState } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { Alert, Platform, View, Text, Modal, TouchableOpacity, StyleSheet, BackHandler, ScrollView, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as NavigationBar from 'expo-navigation-bar';
import FocusScreen from './src/screens/FocusScreen';
import TravelScreen from './src/screens/TravelScreen';
import { HomeDataProvider } from './src/screens/home/HomeData';
import { linking } from './src/linking';
import InsightsScreen from './src/screens/InsightsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import PrivacyAgreement from './src/screens/PrivacyAgreement';
import { translate } from './src/i18n/translations';
import { languages, systemLang } from './src/i18n/languages';
import { LANG_KEY } from './src/storage/preferenceKeys';
import { LanguageProvider, useI18n } from './src/i18n/LanguageContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { checkForUpdate, openUpdateUrl } from './src/utils/updater';
import { initBackupSchedule } from './src/backup/schedule';

import { Touch } from './src/components/Surface';
import { radius, motion } from './src/theme';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

function Dock({ state, descriptors, navigation }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const index = useSharedValue(state.index);
  React.useEffect(() => { index.value = withSpring(state.index, motion.spring); }, [index, state.index]);
  const [width, setWidth] = React.useState(0);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: width * index.value }] }));
  return (
    <View style={{ backgroundColor: colors.bg, paddingBottom: insets.bottom + 10, paddingHorizontal: 16, paddingTop: 6 }}>
      <View style={[colors.panel, colors.shadow.float, { padding: 5, borderRadius: radius.xl, backgroundColor: colors.glass, width: '100%', maxWidth: 640, alignSelf: 'center' }]}>
        <View style={{ flexDirection: 'row' }} onLayout={e => setWidth(e.nativeEvent.layout.width / state.routes.length)}>
          <Animated.View pointerEvents="none" style={[slide, { position: 'absolute', top: 0, bottom: 0, width, borderRadius: 23, backgroundColor: colors.primaryTint }]} />
          {state.routes.map((route, i) => {
            const { options } = descriptors[route.key];
            const focused = state.index === i;
            const color = focused ? colors.primaryStrong : colors.ink2;
            return (
              <Touch key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }}
                accessibilityLabel={options.tabBarAccessibilityLabel}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 50 }}
                onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                onPress={() => {
                  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
                }}>
                {options.tabBarIcon({ focused, color })}
                <Text style={{ color, fontWeight: '600', fontSize: 12, textAlign: 'center' }}>{options.tabBarLabel}</Text>
              </Touch>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const Tab = createBottomTabNavigator();

function TabNavigator() {
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <Tab.Navigator backBehavior="history" tabBar={colors.apple ? props => <Dock {...props} /> : undefined}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarActiveTintColor: colors.primaryStrong,
        tabBarInactiveTintColor: colors.ink2,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', marginTop: -3 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          height: 60 + Math.max(0, fontScale - 1) * 16 + insets.bottom,
          paddingTop: 0,
          paddingBottom: insets.bottom,
          elevation: 4,
          shadowColor: colors.ink,
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.04,
          shadowRadius: 6,
        },
        tabBarItemStyle: {
          justifyContent: 'center',
          alignItems: 'center',
          paddingVertical: 0,
        },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tab.Screen
        name="Home"
        component={FocusScreen}
        options={{
          lazy: false,
          tabBarLabel: t('tab_focus'),
          tabBarAccessibilityLabel: t('tab_focus'),
          tabBarIcon: ({ focused }) => (
            <Ionicons name={focused ? 'time' : 'time-outline'} size={25} color={focused ? colors.primaryStrong : colors.ink2} />
          ),
        }}
      />
      <Tab.Screen
        name="Travel"
        component={TravelScreen}
        options={{
          lazy: false,
          tabBarLabel: t('tab_travel'),
          tabBarAccessibilityLabel: t('tab_travel'),
          tabBarIcon: ({ focused, color }) => (
            <Ionicons name={focused ? 'car' : 'car-outline'} size={25} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Insights"
        component={InsightsScreen}
        options={{
          tabBarLabel: t('tab.insights'),
          tabBarAccessibilityLabel: t('tab.insights'),
          tabBarIcon: ({ focused }) => (
            <Ionicons name={focused ? 'stats-chart' : 'stats-chart-outline'} size={25} color={focused ? colors.primaryStrong : colors.ink2} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: t('tab.profile'),
          tabBarAccessibilityLabel: t('tab.profile'),
          tabBarIcon: ({ focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={25} color={focused ? colors.primaryStrong : colors.ink2} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

const PRIVACY_KEY = 'timeflow_privacy_agreed';

function PrivacyModal({ visible, onAgree }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [showDoc, setShowDoc] = useState(false);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={[privacyStyles.overlay, { backgroundColor: colors.scrim }]}>
        <ScrollView style={[privacyStyles.box, { backgroundColor: colors.surface }]} contentContainerStyle={privacyStyles.body}>
            <Text style={[privacyStyles.title, { color: colors.ink }]}>
              {t('privacy_noticeTitle')}
            </Text>
            <Text style={[privacyStyles.content, { color: colors.ink2 }]}>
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

            <View style={privacyStyles.btnRow}>
              <TouchableOpacity
                style={[privacyStyles.btn, { backgroundColor: colors.chip }]}
                onPress={() => {
                  if (Platform.OS === 'android') BackHandler.exitApp();
                }}
                activeOpacity={0.7}
              >
                <Text style={[privacyStyles.btnText, { color: colors.ink3 }]}>
                  {t('privacy_exit')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[privacyStyles.btn, { backgroundColor: colors.primary }]}
                onPress={onAgree}
                activeOpacity={0.8}
              >
                <Text style={[privacyStyles.btnText, { color: '#FFFFFF', fontWeight: '700' }]}>
                  {t('privacy_agree')}
                </Text>
              </TouchableOpacity>
            </View>
        </ScrollView>
      </View>

      <Modal visible={showDoc} animationType="slide" onRequestClose={() => setShowDoc(false)}>
        <PrivacyAgreement onClose={() => setShowDoc(false)} />
      </Modal>
    </Modal>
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
    borderRadius: 20,
    flexGrow: 0,
    maxHeight: '100%',
    maxWidth: 400,
  },
  body: {
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 14,
  },
  content: {
    fontSize: 13,
    lineHeight: 20,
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
  const [privacyAgreed, setPrivacyAgreed] = useState(null); // null=检查中, false=待同意, true=已同意
  const updateCheckedRef = React.useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(PRIVACY_KEY)
      .then((val) => setPrivacyAgreed(val === '1'))
      .catch(() => setPrivacyAgreed(true));
  }, []);

  const handleAgree = async () => {
    await AsyncStorage.setItem(PRIVACY_KEY, '1');
    setPrivacyAgreed(true);
  };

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

  const navTheme = React.useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: colors.bg,
        card: colors.surface,
        text: colors.ink,
        border: colors.line,
        primary: colors.primary,
      },
    };
  }, [isDark, colors]);

  return (
    <NavigationContainer theme={navTheme} linking={linking}>
      <HomeDataProvider tipsEnabled={privacyAgreed === true}><TabNavigator /></HomeDataProvider>
      <PrivacyModal visible={privacyAgreed === false} onAgree={handleAgree} />
    </NavigationContainer>
  );
}

// 主题根组件：状态栏 + Android 系统导航栏随主题切换；水合前不渲染避免闪色
function Root() {
  const { colors, isDark, hydrated } = useTheme();

  useEffect(() => {
    if (!hydrated) return; // 水合前不写系统导航栏，避免闪色
    if (Platform.OS === 'android') {
      try {
        NavigationBar.setBackgroundColorAsync(colors.bg);
        NavigationBar.setButtonStyleAsync(isDark ? 'light' : 'dark');
      } catch (e) { /* 忽略 */ }
    }
  }, [colors.bg, isDark, hydrated]);

  if (!hydrated) return null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.bg} />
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
        <View style={errStyles.container}>
          <Ionicons name="alert-circle" size={54} color="#FF6B6B" style={errStyles.icon} />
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
    backgroundColor: '#FAF7F4',
  },
  icon: {
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1C1917',
    marginBottom: 8,
  },
  msg: {
    fontSize: 14,
    color: '#D33A3A',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 12,
    fontWeight: '600',
  },
  stackBox: {
    maxHeight: 140,
    width: '100%',
    backgroundColor: '#F3EFEA',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E6E0D8',
    marginBottom: 20,
  },
  stackBoxContent: {
    padding: 10,
  },
  stackText: {
    fontSize: 11,
    color: '#78716C',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  btn: {
    backgroundColor: '#FF6B6B',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecondary: {
    backgroundColor: '#EBE5DE',
  },
  btnSecondaryText: {
    color: '#44403C',
    fontWeight: '600',
    fontSize: 14,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <ThemeProvider>
            <LanguageProvider>
              <Root />
            </LanguageProvider>
          </ThemeProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
