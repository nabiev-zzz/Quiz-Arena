import { LocalizedText, LocalizedTextInput, translateText } from './src/i18n/LocalizedText';

import { useEffect, useRef, useState } from 'react';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  withSpring,
  FadeInDown,
  FadeInUp,
  FadeOutDown,
} from 'react-native-reanimated';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Image,
  Modal,
  StyleSheet,
  Text as NativeText,
  View,
  Pressable,
  Platform,
  TextInput as NativeTextInput,
} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { subjects as learningSubjects } from './src/data/subjects';
import { getDailyTasks, claimDailyTask, type DailyTask } from './src/services/dailyTasksService';
import { syncPushNotifications } from './src/services/pushNotificationsService';
import { getNotifications } from './src/services/notificationsService';
import { getBattleLeaderboard } from './src/services/battleService';
import { getLearningStats } from './src/services/learningService';

import LearnScreen from './src/screens/LearnScreen';
import DailyTasksScreen from './src/screens/DailyTasksScreen';
import DocumentQuizScreen from './src/screens/DocumentQuizScreen';
import SmartPracticeScreen from './src/screens/SmartPracticeScreen';
import QuizScreen from './src/screens/QuizScreen';
import AiTutorScreen from './src/screens/AiTutorScreen';
import SupportHomeScreen from './src/screens/SupportHomeScreen';
import SupportChatScreen from './src/screens/SupportChatScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import ZcTransactionsScreen from './src/screens/ZcTransactionsScreen';
import ShopScreen from './src/screens/ShopScreen';
import CosmeticCollectionScreen from './src/screens/CosmeticCollectionScreen';
import ProfileEditScreen from './src/screens/ProfileEditScreen';
import PublicProfileScreen from './src/screens/PublicProfileScreen';
import DiscoverUsersScreen from './src/screens/DiscoverUsersScreen';
import CommunityScreen from './src/screens/CommunityScreen';
import DirectMessagesScreen from './src/screens/DirectMessagesScreen';
import NotificationCenterScreen from './src/screens/NotificationCenterScreen';
import BattleScreen from './src/screens/BattleScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import PremiumScreen from './src/screens/PremiumScreen';
import QaAdminScreen from './src/screens/QaAdminScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import TelegramRegistrationScreen from './src/screens/auth/TelegramRegistrationScreen';

import { AuthProvider, useAuth } from './src/context/AuthContext';
import {
  AppSettingsProvider,
  useAppSettings,
} from './src/context/AppSettingsContext';

import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import LiquidDock, { type LiquidDockItem } from './src/components/LiquidDock';
import { AppBackground, GlassCard, GlassIconButton, IconTile, Pill, ProgressBar, SectionHeader, ListRow, Skeleton } from './src/components/ui';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);


import type { Subject, Topic } from './src/types';

type Tab = 'home' | 'learn' | 'battle' | 'ranking' | 'profile' | 'tutor';

type GlassAlertButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
type GlassAlertState = { title: string; message?: string; buttons: GlassAlertButton[] };

const navigation: LiquidDockItem[] = [
  { id: 'home', icon: 'home-outline', activeIcon: 'home', label: 'Bosh' },
  { id: 'learn', icon: 'book-outline', activeIcon: 'book', label: 'Darslar' },
  { id: 'battle', icon: 'flash-outline', activeIcon: 'flash', label: 'Battle' },
  { id: 'ranking', icon: 'trophy-outline', activeIcon: 'trophy', label: 'Reyting' },
  { id: 'profile', icon: 'person-outline', activeIcon: 'person', label: 'Profil' },
];

function AppContent() {
  const {
    user,
    loading,
    refreshUser,
    login,
    register,
    requestEmailVerification,
    verifyEmail,
    requestEmailPasswordReset,
    resetEmailPassword,
    startGoogleLogin,
    createTelegramRegistration,
    verifyTelegramRegistration,
    completeTelegramRegistration,
  } = useAuth();
  const { theme, language, ready, notifications } = useAppSettings();
  const insets = useSafeAreaInsets();
  const { tokens, isLiquidGlass } = useTheme();
  const otaCheckStarted = useRef(false);
  const homeEntrancePlayed = useRef(false);
  const [glassAlert, setGlassAlert] = useState<GlassAlertState | null>(null);

  useEffect(() => {
    const nativeAlert = Alert.alert.bind(Alert);
    Alert.alert = ((title: string, message?: string, buttons?: GlassAlertButton[]) => {
      setGlassAlert({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
    }) as typeof Alert.alert;
    return () => { Alert.alert = nativeAlert; };
  }, []);

  useEffect(() => {
    if (!user || !pendingProtectedAction.current) return;
    const action = pendingProtectedAction.current;
    pendingProtectedAction.current = null;
    setShowAuthGate(false);
    action();
  }, [user?.id]);

  useEffect(() => {
    if (loading || !user) return;
    let active = true;
    void syncPushNotifications(notifications).catch((error) => {
      if (active && __DEV__) console.warn('Push notification setup failed:', error);
    });
    return () => { active = false; };
  }, [user?.id, loading, notifications]);

  useEffect(() => {
    if (!ready || otaCheckStarted.current || !Updates.isEnabled) return;
    let active = true;

    const checkAndInstallUpdate = async () => {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (!active || !update.isAvailable) return;

        const downloaded = await Updates.fetchUpdateAsync();
        if (!active || !downloaded.isNew) return;

        // Apply the downloaded bundle immediately so users do not remain on an old UI.
        await Updates.reloadAsync();
      } catch (error) {
        // OTA is best-effort: never block app startup when offline or the update service is unavailable.
        if (__DEV__) console.warn('ZukkoLab OTA update check failed:', error);
      }
    };

    const timer = setTimeout(() => {
      if (!active || otaCheckStarted.current) return;
      otaCheckStarted.current = true;
      void checkAndInstallUpdate();
    }, 1200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [ready]);

  const dockStretch = useSharedValue(0);
  const lastDockScrollY = useSharedValue(0);
  const dockScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const nextY = event.contentOffset.y;
      const delta = nextY - lastDockScrollY.value;
      lastDockScrollY.value = nextY;
      dockStretch.value = withSpring(
        Math.max(-1, Math.min(1, delta / 30)),
        { damping: 11, stiffness: 160, mass: 0.7 },
      );
    },
    onEndDrag: () => {
      dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 });
    },
    onMomentumEnd: () => {
      dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 });
    },
  });

  const isDark = theme === 'dark';
  const [homeDailyTasks, setHomeDailyTasks] = useState<DailyTask[]>([]);
  const homeDailyDateRef = useRef('');
  const [homeDailyLoading, setHomeDailyLoading] = useState(false);
  const [homeRankPosition, setHomeRankPosition] = useState<number | null>(null);
  const [homeSubjectProgress, setHomeSubjectProgress] = useState<Record<string, number>>({});

  const loadHomeDailyTasks = async () => {
    if (!user) return;
    setHomeDailyLoading(true);
    try {
      const result = await getDailyTasks();
      setHomeDailyTasks(result.tasks);
      homeDailyDateRef.current = result.date;
    } catch {
      // Keep the home screen usable if the daily-task service is temporarily unavailable.
    } finally {
      setHomeDailyLoading(false);
    }
  };

  const [tab, setTab] = useState<Tab>('home');
  const isTutorRoute = tab === 'tutor';
  const [battleMatchActive, setBattleMatchActive] = useState(false);
  const [showNotificationCenter, setShowNotificationCenter] = useState(false);
  const [notificationUnread, setNotificationUnread] = useState(0);
  const [authScreen, setAuthScreen] = useState<'login' | 'register' | 'telegram'>('login');
  const [showAuthGate, setShowAuthGate] = useState(false);
  const pendingProtectedAction = useRef<(() => void) | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [learningLessonMode, setLearningLessonMode] = useState(false);
  const [completedLessonDurationSeconds, setCompletedLessonDurationSeconds] = useState(0);
  const lessonStartedAt = useRef<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showCosmeticCollection, setShowCosmeticCollection] = useState(false);
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [showZcTransactions, setShowZcTransactions] = useState(false);
  const [showNavigationDrawer, setShowNavigationDrawer] = useState(false);
  const [showDailyTasks, setShowDailyTasks] = useState(false);
  const [supportScreen, setSupportScreen] = useState<'home' | 'chat' | null>(null);
  const [supportInitialPrompt, setSupportInitialPrompt] = useState('');
  const [showPremium, setShowPremium] = useState(false);
  const [showDocumentQuiz, setShowDocumentQuiz] = useState(false);
  const [showSmartPractice, setShowSmartPractice] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showQaAdmin, setShowQaAdmin] = useState(false);
  const [selectedPublicUsername, setSelectedPublicUsername] = useState<string | null>(null);
  const [directMessageTargetId, setDirectMessageTargetId] = useState<string | null>(null);
  const [directMessageReturnTo, setDirectMessageReturnTo] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showTelegramWelcome, setShowTelegramWelcome] = useState(false);

  useEffect(() => {
    if (loading || user) return;
    setTab('home');
    setShowNotificationCenter(false);
    setShowDailyTasks(false);
    setSupportScreen(null);
    setShowSettings(false);
    setShowPremium(false);
    setShowDocumentQuiz(false);
    setShowSmartPractice(false);
    setShowShop(false);
    setSelectedPublicUsername(null);
    setSelectedTopic(null);
    setSelectedSubject(null);
    setLearningLessonMode(false);
  }, [user?.id, loading]);

  useEffect(() => {
    if (!ready || loading || !user) return;
    let active = true;
    void (async () => {
      try {
        const alreadyShown = await SecureStore.getItemAsync('zelqen_telegram_welcome_seen_v1');
        if (!active || alreadyShown === '1') return;
        await SecureStore.setItemAsync('zelqen_telegram_welcome_seen_v1', '1');
        if (active) setShowTelegramWelcome(true);
      } catch {
        if (active) setShowTelegramWelcome(true);
      }
    })();
    return () => { active = false; };
  }, [ready, loading, user?.id]);

  const openTelegramChannel = () => {
    setShowTelegramWelcome(false);
    void Linking.openURL('https://t.me/zelqencore').catch(() => {
      Alert.alert(
        language === 'ru' ? 'Telegram' : language === 'en' ? 'Telegram' : 'Telegram',
        language === 'ru' ? 'Не удалось открыть Telegram. Найдите канал @zelqencore.' : language === 'en' ? 'Could not open Telegram. Search for @zelqencore.' : 'Telegram ochilmadi. @zelqencore kanalini qidiring.',
      );
    });
  };

  const openInstagramChannel = () => {
    void Linking.openURL('https://www.instagram.com/zukko_lab?hvrq=N3RtODliYzRhYzNh').catch(() => {
      Alert.alert(
        'Instagram',
        language === 'ru' ? 'Не удалось открыть Instagram.' : language === 'en' ? 'Could not open Instagram.' : 'Instagram ochilmadi. Qayta urinib ko‘ring.',
      );
    });
  };

  const dismissTelegramWelcome = () => setShowTelegramWelcome(false);

  useEffect(() => {
    let active = true;
    let subscription: { remove: () => void } | undefined;
    void import('expo-notifications').then(async (Notifications) => {
      if (!active) return;
      Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }) });
      const openFromNotification = (response: import('expo-notifications').NotificationResponse) => {
        const data = response.notification.request.content.data as { screen?: string; senderId?: string; conversationId?: string; matchId?: string; attemptId?: string };
        if (data.screen === 'battle') {
          setSelectedPublicUsername(null);
          setTab('battle');
        } else if (data.screen === 'daily-tasks') {
          setTab('home');
          setShowDailyTasks(true);
        } else if (data.screen === 'chat') {
          setDirectMessageTargetId(typeof data.senderId === 'string' ? data.senderId : null);
          setDirectMessageReturnTo('__community__');
          setSelectedPublicUsername('__community_messages__');
          setTab('profile');
        } else if (data.screen === 'community') {
          setSelectedPublicUsername('__community__');
          setTab('profile');
        } else if (data.screen === 'profile' || data.screen === 'wallet') {
          setSelectedPublicUsername(null);
          setTab('profile');
        } else if (data.screen === 'learning-stats' || data.screen === 'learning-plan') {
          setTab('learn');
        }
      };
      subscription = Notifications.addNotificationResponseReceivedListener(openFromNotification);
      const initialResponse = await Notifications.getLastNotificationResponseAsync();
      if (active && initialResponse) {
        openFromNotification(initialResponse);
        await Notifications.clearLastNotificationResponseAsync();
      }
    }).catch(() => undefined);
    return () => { active = false; subscription?.remove(); };
  }, []);

  useEffect(() => {
    if (!user || loading) { setNotificationUnread(0); return; }
    let active = true;
    const refreshUnread = async () => {
      try { const result = await getNotifications(); if (active) setNotificationUnread(result.unread); } catch { /* Notification badge is non-blocking. */ }
    };
    void refreshUnread();
    const timer = setInterval(() => void refreshUnread(), 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [user?.id, loading]);

  useEffect(() => {
    if (tab !== 'home' || !user) return;
    void loadHomeDailyTasks();
    let active = true;
    void getLearningStats().then((stats) => {
      if (!active) return;
      setHomeSubjectProgress(Object.fromEntries(stats.subjectBreakdown.map((item) => [item.subjectId, Math.round(item.accuracy)])));
    }).catch(() => { if (active) setHomeSubjectProgress({}); });
    void getBattleLeaderboard(100).then((entries) => {
      if (!active) return;
      const ordered = [...entries].sort((a, b) => (b.rankPoints ?? 0) - (a.rankPoints ?? 0));
      const index = ordered.findIndex((entry) => entry.userId === user.id);
      setHomeRankPosition(index >= 0 ? (ordered[index].rank ?? index + 1) : null);
    }).catch(() => { if (active) setHomeRankPosition(null); });
    const refreshAtDayChange = setInterval(() => {
      const tashkentDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      if (homeDailyDateRef.current && tashkentDate !== homeDailyDateRef.current) void loadHomeDailyTasks();
    }, 60_000);
    return () => { active = false; clearInterval(refreshAtDayChange); };
  }, [tab, user?.id]);


  const backgroundColor = tokens.colors.background;
  const textColor = tokens.colors.text;
  const mutedColor = tokens.colors.textMuted;
  const borderColor = tokens.colors.glassBorder;

  // Keep the web document and its scroll-overscroll area on the app theme.
  // Without a full-height document, mobile browsers can expose a white body
  // below the React Native root when the user pulls past the page boundary.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const previous = {
      htmlMinHeight: html.style.minHeight,
      htmlBackground: html.style.backgroundColor,
      bodyMinHeight: body.style.minHeight,
      bodyHeight: body.style.height,
      bodyMargin: body.style.margin,
      bodyBackground: body.style.backgroundColor,
      bodyOverscroll: body.style.overscrollBehaviorY,
      rootMinHeight: root?.style.minHeight ?? '',
      rootHeight: root?.style.height ?? '',
      rootBackground: root?.style.backgroundColor ?? '',
    };

    html.style.minHeight = '100%';
    html.style.backgroundColor = backgroundColor;
    body.style.minHeight = '100dvh';
    body.style.height = '100%';
    body.style.margin = '0';
    body.style.backgroundColor = backgroundColor;
    body.style.overscrollBehaviorY = 'none';
    if (root) {
      root.style.minHeight = '100dvh';
      root.style.height = '100%';
      root.style.backgroundColor = backgroundColor;
    }

    return () => {
      html.style.minHeight = previous.htmlMinHeight;
      html.style.backgroundColor = previous.htmlBackground;
      body.style.minHeight = previous.bodyMinHeight;
      body.style.height = previous.bodyHeight;
      body.style.margin = previous.bodyMargin;
      body.style.backgroundColor = previous.bodyBackground;
      body.style.overscrollBehaviorY = previous.bodyOverscroll;
      if (root) {
        root.style.minHeight = previous.rootMinHeight;
        root.style.height = previous.rootHeight;
        root.style.backgroundColor = previous.rootBackground;
      }
    };
  }, [backgroundColor]);

  const requireAuth = (action: () => void) => {
    if (user) {
      action();
      return true;
    }
    pendingProtectedAction.current = action;
    setAuthScreen('login');
    setShowAuthGate(true);
    return false;
  };

  const openTab = (nextTab: Tab, afterOpen?: () => void) => {
    if (!user && (nextTab === 'battle' || nextTab === 'ranking' || nextTab === 'profile' || nextTab === 'tutor')) {
      requireAuth(() => performOpenTab(nextTab, afterOpen));
      return;
    }
    performOpenTab(nextTab, afterOpen);
  };

  const performOpenTab = (nextTab: Tab, afterOpen?: () => void) => {
    setShowNavigationDrawer(false);
    setShowDailyTasks(false);
    // A tab selection must dismiss every modal/secondary screen, including Support.
    // Otherwise the Support screen remains mounted above the selected tab.
    setSupportScreen(null);
    setSupportInitialPrompt('');
    setTab(nextTab);
    setShowSettings(false);
    setShowCosmeticCollection(false);
    setShowProfileEdit(false);
    setShowZcTransactions(false);
    setShowPremium(false);
    setShowDocumentQuiz(false);
    setShowSmartPractice(false);
    setShowShop(false);
    setSelectedPublicUsername(null);
    setSelectedTopic(null);
    setSelectedSubject(null);
    setLearningLessonMode(false);
    setCompletedLessonDurationSeconds(0);
    lessonStartedAt.current = null;
    afterOpen?.();
  };

  const renderHome = () => {
    const shouldAnimateHome = !homeEntrancePlayed.current;
    // The shared shell and notification reference use a dark blue gradient in both appearance modes.
    const homeTextColor = '#F5F7FA';
    const homeMutedColor = 'rgba(245,247,250,0.72)';
    const homeBorderColor = 'rgba(205,228,250,0.16)';
    const homeAccentColor = '#8BCBFF';
    homeEntrancePlayed.current = true;
    const normalizedQuery = searchQuery.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
    const features = [
      { key: 'learn', title: translateText('Fanlar va testlar', language), detail: translateText('Fanlarni tanlang va bilimingizni sinang', language), icon: 'book-outline' as const },
      { key: 'battle', title: 'Battle', detail: translateText('Eng kuchlisi bo‘l', language), icon: 'flash-outline' as const },
      { key: 'ranking', title: translateText('Reyting', language), detail: translateText('Kimligingni ko‘rsat', language), icon: 'trophy-outline' as const },
      { key: 'tutor', title: 'AI Ustoz', detail: translateText('Bilmaganlaringni o‘rgan', language), icon: 'sparkles-outline' as const },
      { key: 'friends', title: translateText('Hamjamiyat', language), detail: translateText('Do‘stlar orttir', language), icon: 'people-outline' as const },
      { key: 'premium', title: 'Premium', detail: translateText('Bilimingga investitsiya kirit', language), icon: 'diamond-outline' as const },
    ];
    const featureMatches = normalizedQuery ? features.filter((item) => (item.title + ' ' + item.detail).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().includes(normalizedQuery)) : [];
    const subjectMatches = normalizedQuery ? learningSubjects.filter((subject) => (subject.name + ' ' + translateText(subject.name, language) + ' ' + subject.description + ' ' + translateText(subject.description, language)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().includes(normalizedQuery)).slice(0, 8) : [];
    const topicMatches = normalizedQuery ? learningSubjects.flatMap((subject) => subject.topics.filter((topic) => (subject.name + ' ' + topic.name + ' ' + topic.description).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().includes(normalizedQuery)).map((topic) => ({ subject, topic }))).slice(0, 20) : [];
    const openFeature = (key: string) => {
      if (key === 'friends') { openTab('profile', () => setSelectedPublicUsername('__community__')); return; }
      if (key === 'premium') { openTab('profile', () => setShowPremium(true)); return; }
      if (key === 'settings') { openTab('profile', () => setShowSettings(true)); return; }
      if (key === 'tutor') {
        openTab('tutor'); setShowSettings(false); setShowPremium(false);
        setSelectedPublicUsername(null); setSelectedSubject(null); setSelectedTopic(null); return;
      }
      openTab(key as Tab);
    };
    const xp = user?.xp ?? 0;
    const xpMilestoneProgress = Math.min(100, (xp % 1000) / 10);
    const completedTasks = homeDailyTasks.filter((task) => task.completed).length;
    const taskCount = homeDailyTasks.length;
    const visibleTasks = homeDailyTasks.slice(0, 3);

    return (
      <>
        <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(0).duration(280) : undefined}>
        <View style={styles.homeHeader}>
          <GlassIconButton icon="menu" onPress={() => setShowNavigationDrawer(true)} accessibilityLabel="Yon menyuni ochish" iconColor={homeTextColor} />
          <View style={styles.homeBrand}>
            <View style={styles.homeBrandText}>
              <LocalizedText style={[styles.homeAppName, { color: homeTextColor }]}>ZukkoLab</LocalizedText>
              <LocalizedText style={[styles.homeHeaderCaption, { color: homeMutedColor }]}>Bilim sari har kuni</LocalizedText>
            </View>
          </View>
          <View>
            <GlassIconButton icon="notifications-outline" onPress={() => requireAuth(() => setShowNotificationCenter(true))} accessibilityLabel="Bildirishnomalarni ochish" testID="home-notifications-button" iconColor={homeTextColor} />
            {notificationUnread > 0 ? <View style={styles.homeNotificationDot}><LocalizedText style={styles.homeNotificationDotText}>{notificationUnread > 9 ? '9+' : notificationUnread}</LocalizedText></View> : null}
          </View>
        </View>
        </Animated.View>
        <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(45).duration(280) : undefined}>
        <View style={styles.homeSearchWrap}>
          <View style={[styles.homeSearch, { borderColor: searchFocused ? tokens.colors.primary : borderColor, backgroundColor: 'rgba(22,48,76,0.72)' }, searchFocused && styles.homeSearchFocused]}>
            <Ionicons name="search-outline" size={19} color={homeMutedColor} />
            <LocalizedTextInput value={searchQuery} onChangeText={setSearchQuery} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} placeholder="Funksiya, fan yoki mavzuni qidiring" placeholderTextColor={homeMutedColor} style={[styles.homeSearchInput, { color: homeTextColor }]} returnKeyType="search" autoCorrect={false} accessibilityLabel="Ilova bo‘ylab qidirish" />
            {searchQuery.length > 0 && <Pressable onPress={() => setSearchQuery('')} hitSlop={10} style={styles.homeClearSearch}><Ionicons name="close-circle" size={19} color={homeMutedColor} /></Pressable>}
          </View>
        </View>
        </Animated.View>

        {normalizedQuery.length === 0 ? (
          <>
            <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(90).duration(280) : undefined}>
            <GlassCard style={styles.homeOverviewCard}>
              <View style={styles.homeOverviewTop}>
                <IconTile icon="trophy" color="#F0B45D" size="L" />
                <View style={styles.homeOverviewLevel}>
                  <LocalizedText style={[styles.homeOverviewEyebrow, { color: homeMutedColor }]} numberOfLines={1}>SIZNING DARAJANGIZ</LocalizedText>
                  <LocalizedText style={[styles.homeLevelTitle, { color: homeTextColor }]} numberOfLines={1}>Daraja {user?.level ?? 1}</LocalizedText>
                </View>
                <View style={styles.homeLevelBalance}>
                  <LocalizedText style={styles.homeLevelBalanceLabel} numberOfLines={1}>ZC BALANS</LocalizedText>
                  <View style={styles.homeLevelBalanceValueRow}>
                    <LocalizedText style={[styles.homeLevelBalanceValue, { color: homeTextColor }]} adjustsFontSizeToFit minimumFontScale={0.72} numberOfLines={1}>{(user?.zcBalance ?? 0).toLocaleString('uz-UZ')}</LocalizedText>
                    <Ionicons name="wallet-outline" size={20} color={homeTextColor} />
                  </View>
                </View>
              </View>
              <View style={styles.homeXpRow}>
                <View style={styles.homeXpLabelRow}>
                  <LocalizedText style={[styles.homeXpCaption, { color: homeMutedColor }]}>KEYINGI 1 000 XP</LocalizedText>
                  <LocalizedText style={[styles.homeXpValue, { color: homeTextColor }]}>{xp.toLocaleString('uz-UZ')} XP</LocalizedText>
                </View>
                <ProgressBar progress={xpMilestoneProgress} color="#8BCBFF" height={8} />
              </View>
              <View style={[styles.homeOverviewFooter, { borderTopColor: homeBorderColor }]}>
                <View style={styles.homeRankPill}>
                  <Ionicons name="trophy" size={14} color="#F0B45D" />
                  <LocalizedText style={styles.homeRankPillText}>REYTING #{homeRankPosition ?? '—'}</LocalizedText>
                </View>
                <LocalizedText style={[styles.homeOverviewFooterHint, { color: homeMutedColor }]}>Har kuni rivojlaning</LocalizedText>
              </View>
            </GlassCard>
            </Animated.View>

            <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(135).duration(280) : undefined}>
            <GlassCard onPress={() => requireAuth(() => setShowDailyTasks(true))} accessibilityLabel="Barcha kunlik vazifalarni ochish" style={styles.dailyHomeCard}>
              <View style={styles.dailyHomeTop}>
                <View style={styles.dailyHomeHeading}>
                  <IconTile icon="calendar-outline" color="#8BCBFF" size="M" />
                  <View style={styles.homeFeatureCopy}>
                    <LocalizedText style={[styles.dailyHomeTitle, { color: homeTextColor }]}>Kunlik vazifalar</LocalizedText>
                    <LocalizedText style={[styles.dailyHomeSubtitle, { color: homeMutedColor }]} numberOfLines={2}>Har kuni vazifalarni qiling va mukofot oling</LocalizedText>
                  </View>
                </View>
                <Pill label={homeDailyLoading ? '...' : completedTasks + '/' + (taskCount || 3)} tone="accent" />
              </View>
              {homeDailyLoading ? (
                <View style={styles.homeTaskSkeleton}><Skeleton width="72%" height={12} /><Skeleton width="48%" height={12} /></View>
              ) : visibleTasks.length > 0 ? (
                <View style={styles.dailyTaskList}>
                  {visibleTasks.map((task) => {
                    const progress = task.target > 0 ? Math.min(1, task.progress / task.target) : 0;
                    return (
                      <View key={task.id} style={styles.homeTaskRow}>
                        <View style={styles.homeTaskMain}>
                          <LocalizedText style={[styles.homeTaskTitle, { color: homeTextColor }]} numberOfLines={1}>{task.title}</LocalizedText>
                          <View style={styles.homeRewardSlot}>{task.completed ? <Ionicons name="checkmark-circle" size={16} color="#42C99A" /> : null}<Pill label={'+' + task.reward + ' ZC'} tone="green" /></View>
                        </View>
                        <View style={styles.homeTaskProgressRow}>
                          <LocalizedText style={[styles.homeTaskMeta, { color: homeMutedColor }]}>{task.progress}/{task.target}</LocalizedText>
                          <View style={styles.homeTaskProgressWrap}><ProgressBar progress={progress * 100} color="#8BCBFF" height={7} /></View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : <LocalizedText style={[styles.dailyHomeSubtitle, { color: homeMutedColor }]}>Vazifalar hozircha mavjud emas. Batafsil ko‘rish uchun bosing.</LocalizedText>}
              <View style={[styles.homeDailyFooter, { borderTopColor: homeBorderColor }]}>
                <LocalizedText style={[styles.homeDailyFooterText, { color: homeMutedColor }]}>{taskCount > 0 ? completedTasks + '/' + taskCount + ' vazifa bajarildi' : 'Bugungi vazifalarni ko‘ring'}</LocalizedText>
                <LocalizedText style={styles.homeViewAll}>Barchasi</LocalizedText>
                <Ionicons name="chevron-forward" size={14} color={homeAccentColor} />
              </View>
            </GlassCard>
            </Animated.View>

            <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(180).duration(280) : undefined}>
            <SectionHeader title="FANLARINGIZ" actionLabel="Barchasi" onAction={() => openTab('learn')} titleColor={homeMutedColor} actionColor={homeAccentColor} style={styles.homeSectionHeaderSpacing} />
            <View style={styles.homeSubjectGrid}>
              {learningSubjects.map((subject, index) => {
                const wide = learningSubjects.length % 2 === 1 && index === learningSubjects.length - 1;
                const percent = homeSubjectProgress[subject.id] ?? 0;
                const subjectLabelColor = subject.color === '#8B7CFF' ? '#B6AEFF' : subject.color === '#818CF8' ? '#B1B8FF' : subject.color;
                return (
                  <GlassCard key={subject.id} onPress={() => openTab('learn', () => setSelectedSubject(subject))} accessibilityLabel={subject.name + ', ' + subject.topics.length + ' ta mavzu'} radius={22} padding={12} style={[styles.homeSubjectCard, wide && styles.homeSubjectCardWide]}>
                    <View style={[styles.homeSubjectIcon, wide && styles.homeSubjectIconWide, { backgroundColor: subject.color + '22' }]}><LocalizedText style={[styles.homeSubjectGlyph, { color: subject.color }]}>{subject.icon}</LocalizedText></View>
                    <View style={wide ? styles.homeSubjectContentWide : styles.homeSubjectContent}>
                      <LocalizedText style={[styles.homeSubjectTitle, { color: homeTextColor }]} numberOfLines={1}>{subject.name}</LocalizedText>
                      <View style={styles.homeSubjectMetaRow}>
                        <LocalizedText style={[styles.homeSubjectMeta, { color: homeMutedColor }]}>{subject.topics.length} ta mavzu</LocalizedText>
                        <LocalizedText style={[styles.homeSubjectPercent, { color: subjectLabelColor }]}>{percent}%</LocalizedText>
                      </View>
                      <ProgressBar progress={percent} color={subject.color} height={6} />
                    </View>
                  </GlassCard>
                );
              })}
            </View>
            </Animated.View>

            <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(225).duration(280) : undefined}>
            <SectionHeader title="BOSHQA IMKONIYATLAR" titleColor={homeMutedColor} style={styles.homeSectionHeaderSpacing} />
            <GlassCard style={styles.homeFeaturesPanel}>
              {features.filter((item) => ['tutor', 'friends', 'premium'].includes(item.key)).map((item, index) => (
                <View key={item.key} style={index < 2 && styles.homeFeatureDivider}>
                  <ListRow
                    icon={item.icon}
                    title={item.title}
                    subtitle={item.detail}
                    tone={item.key === 'tutor' ? 'purple' : item.key === 'premium' ? 'orange' : 'accent'}
                    onPress={() => openFeature(item.key)}
                    textColor={homeTextColor}
                    subtitleColor={homeMutedColor}
                  />
                </View>
              ))}
            </GlassCard>
            </Animated.View>

            <Animated.View entering={shouldAnimateHome ? FadeInDown.delay(270).duration(280) : undefined}>
            <View style={styles.homeSocialSection}>
              <SectionHeader title="BIZNI KUZATING" titleColor={homeMutedColor} style={styles.homeSectionHeaderSpacing} />
              <View style={styles.homeSocialLinks}>
                <Pressable style={({ pressed }) => [styles.telegramHomeButton, { backgroundColor: 'rgba(45,145,220,0.12)', borderColor: 'rgba(85,170,235,0.28)' }, pressed && styles.homeFeaturePressed]} onPress={openTelegramChannel} accessibilityRole="button" accessibilityLabel={language === 'ru' ? 'Открыть Telegram канал' : language === 'en' ? 'Open Telegram channel' : 'Telegram kanalini ochish'}>
                  <Ionicons name="paper-plane" size={18} color="#55B7F0" />
                  <LocalizedText style={styles.telegramHomeButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>{language === 'ru' ? 'Наш Telegram' : language === 'en' ? 'Our Telegram' : 'Telegram kanalimiz'}</LocalizedText>
                  <Ionicons name="open-outline" size={14} color="#55B7F0" />
                </Pressable>
                <Pressable style={({ pressed }) => [styles.instagramHomeButton, { backgroundColor: 'rgba(225,48,108,0.12)', borderColor: 'rgba(225,48,108,0.28)' }, pressed && styles.homeFeaturePressed]} onPress={openInstagramChannel} accessibilityRole="button" accessibilityLabel={language === 'ru' ? 'Открыть Instagram' : language === 'en' ? 'Open Instagram' : 'Instagram sahifasini ochish'}>
                  <Ionicons name="logo-instagram" size={18} color="#FF8AB5" />
                  <LocalizedText style={styles.instagramHomeButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>{language === 'ru' ? 'Наш Instagram' : language === 'en' ? 'Our Instagram' : 'Instagram kanalimiz'}</LocalizedText>
                  <Ionicons name="open-outline" size={14} color="#FF8AB5" />
                </Pressable>
              </View>
            </View>
            <LocalizedText style={[styles.homeFooterText, { color: homeMutedColor }]}>Bilimingni oshir. Bellash. Natijangni ko‘rsat.</LocalizedText>
            </Animated.View>
          </>
        ) : (
          <View style={styles.homeSearchResults}>
            {featureMatches.length > 0 && <LocalizedText style={[styles.homeSectionTitle, { color: homeMutedColor }]}>FUNKSIYALAR</LocalizedText>}
            {featureMatches.map((item) => (
              <Pressable key={item.key} style={({ pressed }) => [styles.homeSearchRow, { backgroundColor: 'rgba(22,48,76,0.76)', borderColor: homeBorderColor }, pressed && styles.homeFeaturePressed]} onPress={() => openFeature(item.key)}>
                <View style={[styles.homeSearchIcon, { backgroundColor: 'rgba(36,125,184,0.10)' }]}><Ionicons name={item.icon} size={19} color={tokens.colors.primaryLight} /></View>
                <View style={styles.homeFeatureCopy}><LocalizedText style={[styles.homeFeatureTitle, { color: homeTextColor }]}>{item.title}</LocalizedText><LocalizedText style={[styles.homeFeatureDescription, { color: homeMutedColor }]}>{item.detail}</LocalizedText></View>
                <Ionicons name="chevron-forward" size={17} color={homeMutedColor} />
              </Pressable>
            ))}
            {subjectMatches.length > 0 && <LocalizedText style={[styles.homeSectionTitle, { color: homeMutedColor }]}>FANLAR</LocalizedText>}
            {subjectMatches.map((subject) => (
              <Pressable key={subject.id} style={({ pressed }) => [styles.homeSearchRow, { backgroundColor: tokens.colors.surface, borderColor }, pressed && styles.homeFeaturePressed]} onPress={() => { openTab('learn'); setSelectedSubject(subject); }}>
                <View style={[styles.homeSearchIcon, { backgroundColor: 'rgba(88,101,242,0.14)' }]}><LocalizedText style={styles.homeSearchGlyph}>{subject.icon}</LocalizedText></View>
                <View style={styles.homeFeatureCopy}><LocalizedText style={[styles.homeFeatureTitle, { color: homeTextColor }]}>{subject.name}</LocalizedText><LocalizedText style={[styles.homeFeatureDescription, { color: homeMutedColor }]}>{subject.description}</LocalizedText></View>
                <Ionicons name="chevron-forward" size={17} color={homeMutedColor} />
              </Pressable>
            ))}
            {topicMatches.length > 0 && <LocalizedText style={[styles.homeSectionTitle, { color: homeMutedColor }]}>MAVZULAR</LocalizedText>}
            {topicMatches.map(({ subject, topic }) => (
              <Pressable key={subject.id + ':' + topic.id} style={({ pressed }) => [styles.homeSearchRow, { backgroundColor: tokens.colors.surface, borderColor }, pressed && styles.homeFeaturePressed]} onPress={() => { setSelectedSubject(subject); setSelectedTopic(topic); setLearningLessonMode(true); setCompletedLessonDurationSeconds(0); lessonStartedAt.current = Date.now(); setTab('learn'); }}>
                <View style={[styles.homeSearchIcon, { backgroundColor: 'rgba(88,101,242,0.14)' }]}><Ionicons name="book-outline" size={18} color={tokens.colors.primaryLight} /></View>
                <View style={styles.homeFeatureCopy}><LocalizedText style={[styles.homeFeatureTitle, { color: homeTextColor }]}>{topic.name}</LocalizedText><LocalizedText style={[styles.homeFeatureDescription, { color: homeMutedColor }]}>{subject.name} · {topic.description}</LocalizedText></View>
                <Ionicons name="chevron-forward" size={17} color={homeMutedColor} />
              </Pressable>
            ))}
            {featureMatches.length + subjectMatches.length + topicMatches.length === 0 && <LocalizedText style={[styles.homeEmpty, { color: homeMutedColor }]}>“{searchQuery}” bo‘yicha natija topilmadi.</LocalizedText>}
          </View>
        )}
      </>
    );
  };

    const renderOtherTab = () => {
    if (tab === 'learn') {
      return (
        <LearnScreen
          dockStretch={dockStretch}
          onAuthRequired={requireAuth}
          initialSubject={selectedSubject}
          onTopicSelect={(subject, topic) => requireAuth(() => {
            setSelectedSubject(subject);
            setSelectedTopic(topic);
            setLearningLessonMode(true);
            setCompletedLessonDurationSeconds(0);
            lessonStartedAt.current = Date.now();
          })}
          onTopicResume={(subjectId, topicId) => requireAuth(() => {
            const subject = learningSubjects.find((item) => item.id === subjectId);
            const topic = subject?.topics.find((item) => item.id === topicId);
            if (!subject || !topic) {
              Alert.alert('Dars topilmadi', 'Bu mavzu katalogda topilmadi. Fanlar bo‘limidan mavzuni qayta ochib ko‘ring.');
              return;
            }
            setSelectedSubject(subject);
            setSelectedTopic(topic);
            setLearningLessonMode(true);
            setCompletedLessonDurationSeconds(0);
            lessonStartedAt.current = Date.now();
          })}
        />
      );
    }

    if (tab === 'profile') {
      if (selectedPublicUsername === '__community_messages__') {
        return (
          <DirectMessagesScreen
            initialUserId={directMessageTargetId}
            onBack={() => {
              if (directMessageReturnTo === '__notification_center__') {
                setSelectedPublicUsername(null);
                setTab('home');
                setShowNotificationCenter(true);
              } else {
                setSelectedPublicUsername(directMessageReturnTo);
              }
              setDirectMessageTargetId(null);
              setDirectMessageReturnTo(null);
            }}
          />
        );
      }

      if (selectedPublicUsername === '__community__') {
        return (
          <CommunityScreen
            onBack={() => openTab('home')}
            onDiscoverUsers={() => setSelectedPublicUsername('__community_discover__')}
            onMessages={() => {
              setDirectMessageTargetId(null);
              setDirectMessageReturnTo('__community__');
              setSelectedPublicUsername('__community_messages__');
            }}
            onChallenges={() => { setSelectedPublicUsername(null); openTab('battle'); }}
            onDailyTasks={() => requireAuth(() => { openTab('home'); setShowDailyTasks(true); })}
            onTutor={() => { setSelectedPublicUsername(null); openTab('tutor'); }}
            onUserPress={(username) => setSelectedPublicUsername(username)}
          />
        );
      }

      if (selectedPublicUsername === '__community_discover__') {
        return (
          <DiscoverUsersScreen
            onBack={() => setSelectedPublicUsername('__community__')}
            onUserPress={(username) => setSelectedPublicUsername(username)}
          />
        );
      }

      if (selectedPublicUsername === '__discover__') {
        return (
          <DiscoverUsersScreen
            onBack={() => setSelectedPublicUsername(null)}
            onUserPress={(username) => setSelectedPublicUsername(username)}
          />
        );
      }

      if (selectedPublicUsername) {
        return (
          <PublicProfileScreen
            username={selectedPublicUsername}
            onBack={() => setSelectedPublicUsername(null)}
            onMessagePress={(userId) => {
              setDirectMessageTargetId(userId);
              setDirectMessageReturnTo(selectedPublicUsername);
              setSelectedPublicUsername('__community_messages__');
            }}
          />
        );
      }

      if (showZcTransactions) {
        return <ZcTransactionsScreen onBack={() => setShowZcTransactions(false)} />;
      }

      if (showShop) {
        return <ShopScreen onBack={() => setShowShop(false)} />;
      }

      if (showPremium) {
        return <PremiumScreen onBack={() => setShowPremium(false)} />;
      }

      return (
        <ProfileScreen
          onClosePress={() => openTab('home')}
          onSettingsPress={() => setShowSettings(true)}
          onEditPress={() => setShowProfileEdit(true)}
          onPremiumPress={() => setShowPremium(true)}
          onShopPress={() => setShowShop(true)}
          onTransactionsPress={() => setShowZcTransactions(true)}
          onUserPress={(username) => setSelectedPublicUsername(username === 'discover' ? '__discover__' : username)}
          dockStretch={dockStretch}
        />
      );
    }

    const pages = {
      battle: {
        title: 'Battle maydoni',
        description: "Do'stlaring yoki AI raqiblar bilan bilim bellashuvi.",
        icon: 'flash-outline' as const,
      },
      ranking: {
        title: 'Reyting',
        description: "Eng kuchli bilimdonlar safidan joy egalla.",
        icon: 'trophy-outline' as const,
      },
    };

    if (tab !== 'battle' && tab !== 'ranking') {
      return null;
    }

    const page = pages[tab];

    return (
      <View style={styles.emptyPage}>
        <Ionicons name={page.icon} size={65} color={tokens.colors.primary} />
        <LocalizedText style={[styles.pageTitle, { color: textColor }]}>
          {page.title}
        </LocalizedText>
        <LocalizedText style={[styles.pageDescription, { color: mutedColor }]}>
          {page.description}
        </LocalizedText>
        <LocalizedText style={styles.comingSoon}>
          Bu bo&apos;lim keyingi bosqichda ishlab chiqiladi.
        </LocalizedText>
      </View>
    );
  };

  if (!ready || loading) {
    return (
      <SafeAreaView
        style={[styles.loadingScreen, { backgroundColor }]}
        edges={['top', 'bottom']}
      >
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#A88FFF" />
        <LocalizedText style={[styles.loadingText, { color: mutedColor }]}>
          ZukkoLab yuklanmoqda...
        </LocalizedText>
      </SafeAreaView>
    );
  }

  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: 'transparent' }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style="light" />
      {tab !== 'battle' && tab !== 'ranking' && tab !== 'profile' ? (
        <>
        </>
      ) : null}

      <Modal visible={!!glassAlert} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setGlassAlert(null)}>
        <View style={styles.glassAlertOverlay}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={[styles.glassAlertCard, { backgroundColor: isDark ? 'rgba(17,25,42,0.96)' : 'rgba(247,250,255,0.97)', borderColor: isDark ? 'rgba(190,210,245,0.24)' : 'rgba(115,139,180,0.22)' }]}>
            {isLiquidGlass && Platform.OS !== 'android' ? <BlurView pointerEvents="none" intensity={48} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
            <View style={[styles.glassAlertIcon, { backgroundColor: glassAlert?.buttons.some(button => button.style === 'destructive') ? 'rgba(255,91,112,0.15)' : 'rgba(145,116,255,0.17)' }]}>
              <Ionicons name={glassAlert?.buttons.some(button => button.style === 'destructive') ? 'alert-circle-outline' : 'sparkles-outline'} size={27} color={glassAlert?.buttons.some(button => button.style === 'destructive') ? '#FF7185' : '#B9A4FF'} />
            </View>
            <NativeText style={[styles.glassAlertTitle, { color: textColor }]}>{glassAlert?.title}</NativeText>
            {glassAlert?.message ? <NativeText style={[styles.glassAlertMessage, { color: mutedColor }]}>{glassAlert.message}</NativeText> : null}
            <View style={styles.glassAlertActions}>
              {(glassAlert?.buttons || []).map((button, index) => {
                const destructive = button.style === 'destructive';
                const cancel = button.style === 'cancel';
                const primary = !cancel && !destructive && index === (glassAlert?.buttons.length || 1) - 1;
                return <Pressable key={index} style={[styles.glassAlertButton, primary && styles.glassAlertPrimary, destructive && styles.glassAlertDestructive, cancel && styles.glassAlertCancel]} onPress={() => { setGlassAlert(null); requestAnimationFrame(() => button.onPress?.()); }} accessibilityRole="button">
                  <NativeText style={[styles.glassAlertButtonText, primary && styles.glassAlertPrimaryText, destructive && styles.glassAlertDestructiveText, cancel && { color: mutedColor }]}>{button.text || 'OK'}</NativeText>
                </Pressable>;
              })}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showAuthGate}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => { pendingProtectedAction.current = null; setShowAuthGate(false); }}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor }]} edges={['top', 'bottom']}>
          <StatusBar style="light" />
          <Pressable
            onPress={() => { pendingProtectedAction.current = null; setShowAuthGate(false); }}
            style={{ alignSelf: 'flex-end', marginHorizontal: 18, marginTop: 8, width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colors.surfaceElevated }}
            accessibilityRole="button"
            accessibilityLabel="Yopish"
          >
            <Ionicons name="close" size={23} color={textColor} />
          </Pressable>
          <LocalizedText style={{ color: mutedColor, fontSize: 13, fontWeight: '700', textAlign: 'center', paddingHorizontal: 24, paddingTop: 8 }}>
            Avval tizimga kiring — shundan so‘ng tanlagan imkoniyatingiz ochiladi.
          </LocalizedText>
          {authScreen === 'login' ? (
            <LoginScreen
              onLogin={login}
              onRegisterPress={() => setAuthScreen('register')}
              onGoogleLogin={startGoogleLogin}
              onTelegramLogin={async () => { setAuthScreen('telegram'); }}
              onPasswordResetRequest={requestEmailPasswordReset}
              onPasswordReset={resetEmailPassword}
            />
          ) : authScreen === 'register' ? (
            <RegisterScreen
              onRegister={register}
              onLoginPress={() => setAuthScreen('login')}
              onTelegramRegisterPress={() => setAuthScreen('telegram')}
            />
          ) : (
            <TelegramRegistrationScreen
              onCreateSession={createTelegramRegistration}
              onVerify={verifyTelegramRegistration}
              onContinue={completeTelegramRegistration}
              onBack={() => setAuthScreen('register')}
            />
          )}
        </SafeAreaView>
      </Modal>

      <Modal
        visible={showTelegramWelcome}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={dismissTelegramWelcome}
      >
        <View style={styles.telegramWelcomeOverlay}>
          <Pressable style={styles.telegramWelcomeBackdrop} onPress={dismissTelegramWelcome} accessibilityRole="button" accessibilityLabel={language === 'ru' ? 'Закрыть' : language === 'en' ? 'Close' : 'Yopish'} />
          <View style={[styles.telegramWelcomeCard, { backgroundColor: isDark ? '#17243A' : '#FFFFFF', borderColor: isDark ? 'rgba(190,210,245,0.22)' : 'rgba(125,145,190,0.18)' }]}>
            <View style={styles.telegramWelcomeIcon}><Ionicons name="paper-plane" size={27} color="#FFFFFF" /></View>
            <LocalizedText style={[styles.telegramWelcomeTitle, { color: textColor }]}>
              {language === 'ru' ? 'Присоединяйтесь к Telegram!' : language === 'en' ? 'Join us on Telegram!' : 'Telegram kanalimizga qo‘shiling!'}
            </LocalizedText>
            <LocalizedText style={[styles.telegramWelcomeBody, { color: mutedColor }]}>
              {language === 'ru' ? 'Получайте полезные советы, новости и важные обновления ZukkoLab.' : language === 'en' ? 'Get useful tips, news and important ZukkoLab updates.' : 'Foydali maslahatlar, yangiliklar va ZukkoLab yangilanishlarini birinchilardan bo‘lib oling.'}
            </LocalizedText>
            <Pressable style={styles.telegramWelcomeButton} onPress={openTelegramChannel} accessibilityRole="button">
              <Ionicons name="paper-plane" size={17} color="#FFFFFF" />
              <LocalizedText style={styles.telegramWelcomeButtonText}>{language === 'ru' ? 'Подписаться в Telegram' : language === 'en' ? 'Join Telegram' : 'Telegramga qo‘shilish'}</LocalizedText>
            </Pressable>
            <Pressable style={styles.telegramWelcomeLater} onPress={dismissTelegramWelcome} accessibilityRole="button">
              <LocalizedText style={[styles.telegramWelcomeLaterText, { color: mutedColor }]}>{language === 'ru' ? 'Позже' : language === 'en' ? 'Maybe later' : 'Keyinroq'}</LocalizedText>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showNavigationDrawer}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowNavigationDrawer(false)}
      >
        <View style={styles.drawerOverlay}>
          <Pressable
            style={styles.drawerBackdrop}
            onPress={() => setShowNavigationDrawer(false)}
            accessibilityRole="button"
            accessibilityLabel="Menyani yopish"
          />
          <SafeAreaView
            edges={['top', 'bottom']}
            style={[styles.drawerPanel, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(9,17,31,0.78)' : 'rgba(235,244,252,0.68)') : tokens.colors.background, borderColor: isLiquidGlass ? (isDark ? 'rgba(210,230,248,0.24)' : 'rgba(255,255,255,0.9)') : borderColor }]}
          >
            {isLiquidGlass && Platform.OS !== 'android' ? <BlurView pointerEvents="none" intensity={60} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
            <View style={styles.drawerTopRow}>
              <LocalizedText style={[styles.drawerBrand, { color: textColor }]}>ZukkoLab</LocalizedText>
              <Pressable onPress={() => setShowNavigationDrawer(false)} style={styles.drawerClose} accessibilityRole="button" accessibilityLabel="Yopish">
                <Ionicons name="close" size={22} color={mutedColor} />
              </Pressable>
            </View>
            {user ? (
              <Pressable
                style={[styles.drawerProfile, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.78)' : 'rgba(255,255,255,0.76)') : tokens.colors.surface, borderColor: isLiquidGlass ? (isDark ? 'rgba(210,230,248,0.28)' : 'rgba(255,255,255,0.94)') : borderColor }]}
                onPress={() => openTab('profile')}
                accessibilityRole="button"
                accessibilityLabel="Profilni ochish"
              >
                {user.avatarUrl ? (
                  <Image source={{ uri: user.avatarUrl }} style={styles.drawerAvatar} />
                ) : (
                  <View style={[styles.drawerAvatar, styles.drawerAvatarFallback]}>
                    <LocalizedText style={styles.drawerAvatarInitials}>{user.displayName.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</LocalizedText>
                  </View>
                )}
                <View style={styles.drawerProfileCopy}>
                  <LocalizedText style={[styles.drawerUserName, { color: textColor }]} numberOfLines={1}>{user.displayName}</LocalizedText>
                  <LocalizedText style={[styles.drawerUsername, { color: mutedColor }]} numberOfLines={1}>@{user.username}</LocalizedText>
                  <View style={styles.drawerStats}>
                    <LocalizedText style={styles.drawerStatText}>LVL {user.level}</LocalizedText>
                    <LocalizedText style={styles.drawerStatDivider}>·</LocalizedText>
                    <LocalizedText style={styles.drawerStatText}>{user.zcBalance ?? 0} ZC</LocalizedText>
                    <LocalizedText style={styles.drawerStatDivider}>·</LocalizedText>
                    <LocalizedText style={styles.drawerStatText}>{user.xp ?? 0} XP</LocalizedText>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={mutedColor} />
              </Pressable>
            ) : (
              <Pressable
                style={[styles.drawerProfile, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.78)' : 'rgba(255,255,255,0.76)') : tokens.colors.surface, borderColor: isLiquidGlass ? (isDark ? 'rgba(210,230,248,0.28)' : 'rgba(255,255,255,0.94)') : borderColor }]}
                onPress={() => requireAuth(() => performOpenTab('profile'))}
                accessibilityRole="button"
                accessibilityLabel="Tizimga kirish"
              >
                <View style={[styles.drawerAvatar, styles.drawerAvatarFallback]}>
                  <Ionicons name="person-outline" size={22} color={tokens.colors.primary} />
                </View>
                <View style={styles.drawerProfileCopy}>
                  <LocalizedText style={[styles.drawerUserName, { color: textColor }]}>Mehmon foydalanuvchi</LocalizedText>
                  <LocalizedText style={[styles.drawerUsername, { color: mutedColor }]}>Imkoniyatlardan foydalanish uchun tizimga kiring</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={mutedColor} />
              </Pressable>
            )}

            <Animated.ScrollView style={styles.drawerScroll} contentContainerStyle={styles.drawerScrollContent} showsVerticalScrollIndicator={false}>
              <LocalizedText style={[styles.drawerSectionLabel, { color: mutedColor }]}>BUGUNGI FAOLLIK</LocalizedText>
              <Pressable
                style={[styles.drawerItem, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.56)' : 'rgba(255,255,255,0.50)') : tokens.colors.surface }]}
                onPress={() => requireAuth(() => { setShowNavigationDrawer(false); setShowDailyTasks(true); })}
                accessibilityRole="button"
                accessibilityLabel="Kunlik vazifalarni ochish"
              >
                <View style={[styles.drawerItemIcon, { backgroundColor: 'rgba(39,185,138,0.16)' }]}>
                  <Ionicons name="flash" size={19} color="#27B98A" />
                </View>
                <View style={styles.drawerItemCopy}>
                  <LocalizedText style={[styles.drawerItemTitle, { color: textColor }]}>Kunlik vazifalar</LocalizedText>
                  <LocalizedText style={[styles.drawerItemDetail, { color: mutedColor }]}>Bugungi maqsadlar va ZC mukofotlari</LocalizedText>
                </View>
                <View style={styles.dailyRewardPill}>
                  <LocalizedText style={styles.dailyRewardText}>{homeDailyTasks.filter((task) => task.completed).length}/{homeDailyTasks.length}</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={17} color={mutedColor} />
              </Pressable>

              <LocalizedText style={[styles.drawerSectionLabel, { color: mutedColor }]}>FANLAR</LocalizedText>
              <Pressable style={[styles.drawerItem, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.78)' : 'rgba(255,255,255,0.74)') : tokens.colors.surface }]} onPress={() => openTab('learn')}>
                <View style={[styles.drawerItemIcon, { backgroundColor: 'rgba(139,115,230,0.16)' }]}><Ionicons name="book-outline" size={19} color={tokens.colors.primary} /></View>
                <View style={styles.drawerItemCopy}>
                  <LocalizedText style={[styles.drawerItemTitle, { color: textColor }]}>Barcha fanlar</LocalizedText>
                  <LocalizedText style={[styles.drawerItemDetail, { color: mutedColor }]}>Fan va mavzularni tanlang</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={17} color={mutedColor} />
              </Pressable>
              <Pressable style={[styles.drawerItem, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.78)' : 'rgba(255,255,255,0.74)') : tokens.colors.surface }]} onPress={() => requireAuth(() => { setShowNavigationDrawer(false); openTab('learn'); setShowSmartPractice(true); })}>
                <View style={[styles.drawerItemIcon, { backgroundColor: 'rgba(39,185,138,0.16)' }]}><Ionicons name="bulb-outline" size={19} color="#27B98A" /></View>
                <View style={styles.drawerItemCopy}>
                  <LocalizedText style={[styles.drawerItemTitle, { color: textColor }]}>Smart Practice</LocalizedText>
                  <LocalizedText style={[styles.drawerItemDetail, { color: mutedColor }]}>Xatolaringiz asosida shaxsiy mashq</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={17} color={mutedColor} />
              </Pressable>
              <Pressable style={[styles.drawerItem, { backgroundColor: isLiquidGlass ? (isDark ? 'rgba(25,40,61,0.78)' : 'rgba(255,255,255,0.74)') : tokens.colors.surface }]} onPress={() => requireAuth(() => { setShowNavigationDrawer(false); openTab('learn'); setShowDocumentQuiz(true); })}>
                <View style={[styles.drawerItemIcon, { backgroundColor: 'rgba(121,88,201,0.16)' }]}><Ionicons name="document-text-outline" size={19} color="#A78BFA" /></View>
                <View style={styles.drawerItemCopy}>
                  <LocalizedText style={[styles.drawerItemTitle, { color: textColor }]}>Hujjatdan test yaratish</LocalizedText>
                  <LocalizedText style={[styles.drawerItemDetail, { color: mutedColor }]}>PDF yoki Word fayldan AI test</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={17} color={mutedColor} />
              </Pressable>

              <LocalizedText style={[styles.drawerSectionLabel, { color: mutedColor }]}>ASOSIY BO‘LIMLAR</LocalizedText>
              {[
                { key: 'home', title: 'Bosh sahifa', detail: 'Asosiy panel', icon: 'home-outline' as const },
                { key: 'battle', title: 'Battle', detail: 'Bilim bellashuvlari', icon: 'flash-outline' as const },
                { key: 'ranking', title: 'Reyting', detail: 'Yetakchi bilimdonlar', icon: 'trophy-outline' as const },
                { key: 'tutor', title: 'Asosiy AI Ustoz', detail: 'Erkin savol-javob va shaxsiy yordam', icon: 'sparkles-outline' as const },
                { key: 'profile', title: 'Profil', detail: 'Hisob va yutuqlar', icon: 'person-outline' as const },
              ].map((item) => (
                <Pressable key={item.key} style={[styles.drawerCompactItem, { borderBottomColor: borderColor }]} onPress={() => openTab(item.key as Tab)}>
                  <Ionicons name={item.icon} size={19} color={tokens.colors.primary} />
                  <LocalizedText style={[styles.drawerCompactTitle, { color: textColor }]}>{item.title}</LocalizedText>
                  <Ionicons name="chevron-forward" size={16} color={mutedColor} />
                </Pressable>
              ))}
              {user?.role === 'admin' && (
                <Pressable style={[styles.drawerCompactItem, { borderBottomColor: borderColor }]} onPress={() => { setShowNavigationDrawer(false); setShowQaAdmin(true); }}>
                  <Ionicons name="shield-checkmark-outline" size={19} color="#A78BFA" />
                  <LocalizedText style={[styles.drawerCompactTitle, { color: textColor }]}>QA boshqaruvi</LocalizedText>
                  <Ionicons name="chevron-forward" size={16} color={mutedColor} />
                </Pressable>
              )}
              <Pressable style={[styles.drawerCompactItem, { borderBottomColor: borderColor }]} onPress={() => { setShowNavigationDrawer(false); openTab('profile', () => setShowSettings(true)); }}>
                <Ionicons name="settings-outline" size={19} color={tokens.colors.primary} />
                <LocalizedText style={[styles.drawerCompactTitle, { color: textColor }]}>Sozlamalar</LocalizedText>
                <Ionicons name="chevron-forward" size={16} color={mutedColor} />
              </Pressable>
            </Animated.ScrollView>
            <LocalizedText style={[styles.drawerFooter, { color: mutedColor }]}>Bilimingni oshir. Bellash. Rivojlan.</LocalizedText>
          </SafeAreaView>
        </View>
      </Modal>

      <AppBackground style={styles.ambientBackground}><View /></AppBackground>

      {showNotificationCenter ? (
        <NotificationCenterScreen
          onBack={() => { setShowNotificationCenter(false); void getNotifications().then((result) => setNotificationUnread(result.unread)).catch(() => undefined); }}
          onOpenChat={(senderId) => {
            setShowNotificationCenter(false);
            setDirectMessageTargetId(senderId);
            setDirectMessageReturnTo('__notification_center__');
            setSelectedPublicUsername('__community_messages__');
            setTab('profile');
          }}
        />
      ) : showQaAdmin && user?.role === 'admin' ? (
        <QaAdminScreen onBack={() => setShowQaAdmin(false)} />
      ) : showDailyTasks ? (
        <DailyTasksScreen onBack={() => setShowDailyTasks(false)} />
      ) : supportScreen === 'chat' ? (
        <SupportChatScreen
          onBack={() => setSupportScreen('home')}
          dockStretch={dockStretch}
          language={language}
          initialPrompt={supportInitialPrompt}
        />
      ) : supportScreen === 'home' ? (
        <SupportHomeScreen
          onBack={() => { setSupportScreen(null); setShowSettings(true); }}
          onOpenChat={(prompt) => {
            setSupportInitialPrompt(prompt ?? '');
            setSupportScreen('chat');
          }}
        />
      ) : showCosmeticCollection ? (
        <CosmeticCollectionScreen onBack={() => { setShowCosmeticCollection(false); setShowProfileEdit(true); }} />
      ) : showProfileEdit ? (
        <ProfileEditScreen onBack={() => setShowProfileEdit(false)} onCollectionPress={() => { setShowProfileEdit(false); setShowCosmeticCollection(true); }} />
      ) : showSettings ? (
        <SettingsScreen
          onBack={() => setShowSettings(false)}
          onHelp={() => { setShowSettings(false); setSupportScreen('home'); }}
          dockStretch={dockStretch}
        />
      ) : showSmartPractice ? (
        <SmartPracticeScreen
          onBack={() => setShowSmartPractice(false)}
          language={language}
        />
      ) : showDocumentQuiz ? (
        <DocumentQuizScreen
          onBack={() => setShowDocumentQuiz(false)}
          language={language}
        />
      ) : selectedTopic && selectedSubject && learningLessonMode ? (
        <AiTutorScreen
          key={`lesson-${selectedSubject.id}-${selectedTopic.id}`}
          lessonContext={{ subjectId: selectedSubject.id, subjectName: selectedSubject.name, topicId: selectedTopic.id, topicName: selectedTopic.name, topicDescription: selectedTopic.description }}
          language={language}
          onBack={() => { setLearningLessonMode(false); setSelectedTopic(null); setCompletedLessonDurationSeconds(0); lessonStartedAt.current = null; }}
          onLessonComplete={() => {
            const elapsed = lessonStartedAt.current ? Math.max(60, Math.round((Date.now() - lessonStartedAt.current) / 1000)) : 0;
            setCompletedLessonDurationSeconds(elapsed);
            setLearningLessonMode(false);
          }}
        />
      ) : selectedTopic && selectedSubject ? (
        <QuizScreen
          subject={selectedSubject}
          topic={selectedTopic}
          lessonDurationSeconds={completedLessonDurationSeconds}
          autoStart
          onLessonDurationSaved={() => { setCompletedLessonDurationSeconds(0); lessonStartedAt.current = null; }}
          onBattlePromo={() => openTab('battle')}
          onBack={() => { setSelectedTopic(null); setCompletedLessonDurationSeconds(0); lessonStartedAt.current = null; }}
          dockStretch={dockStretch}
        />
      ) : tab === 'tutor' ? (
        <AiTutorScreen
          onBack={() => openTab('home')}
          dockStretch={dockStretch}
        />
      ) : tab === 'battle' || tab === 'ranking' ? (
        <BattleScreen
          isDark={isDark}
          initialSection={tab === 'ranking' ? 'leaderboard' : 'battle'}
          dockStretch={dockStretch}
          onMatchActiveChange={setBattleMatchActive}
        />
      ) : tab === 'profile' && selectedPublicUsername === null ? (
        // The signed-in profile owns the full viewport; nesting it in the
        // home ScrollView adds an unwanted inset frame and constrains its width.
        renderOtherTab()
      ) : tab === 'profile' && (selectedPublicUsername === '__community__' || selectedPublicUsername === '__community_messages__') ? (
        // Community, Reels, and direct messages must own the full viewport.
        // Nesting chat in the home Animated.ScrollView constrains its height and
        // leaves a large blank area below the conversation on mobile web.
        renderOtherTab()
      ) : (
      <Animated.ScrollView
        onScroll={dockScrollHandler}
        scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: (tab === 'profile' && selectedPublicUsername !== null ? 24 : 92) + bottomInset },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View
          key={`screen-${tab}-${selectedSubject?.id ?? 'none'}-${selectedTopic?.id ?? 'none'}-${selectedPublicUsername ?? 'self'}`}
          entering={tab === 'home' ? undefined : FadeInDown.duration(300)}
          style={{ flex: 1 }}
        >
          {tab === 'home' ? renderHome() : renderOtherTab()}
        </Animated.View>
      </Animated.ScrollView>
      )}
      {/* Full-screen AI Tutor route owns the viewport; the dock returns on back navigation. */}
      {!battleMatchActive && !showNotificationCenter && !isTutorRoute && !(tab === 'profile' && selectedPublicUsername !== null) && !(selectedTopic && selectedSubject && learningLessonMode) && (
        <Animated.View
          pointerEvents="box-none"
          entering={FadeInUp.duration(200)}
          exiting={FadeOutDown.duration(200)}
          style={StyleSheet.absoluteFill}
        >
          <LiquidDock
            items={navigation}
            activeKey={isTutorRoute ? 'home' : tab}
            onSelect={(key) => openTab(key as Tab)}
            bottomInset={bottomInset}
          />
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  const nativeSplashHidden = useRef(false);

  const handleRootLayout = () => {
    if (nativeSplashHidden.current) return;
    nativeSplashHidden.current = true;
    void SplashScreen.hideAsync().catch(() => undefined);
  };

  return (
    <View style={{ flex: 1 }} onLayout={handleRootLayout}>
      <SafeAreaProvider>
        <AppSettingsProvider>
          <ThemeProvider>
            <AuthProvider>
              <AppContent />
            </AuthProvider>
          </ThemeProvider>
        </AppSettingsProvider>
      </SafeAreaProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  glassAlertOverlay: { flex: 1, backgroundColor: 'rgba(3,7,16,0.68)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  glassAlertCard: { width: '88%', maxWidth: 360, borderRadius: 22, borderWidth: 1, padding: 18, overflow: 'hidden', shadowColor: '#000000', shadowOpacity: 0.24, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 14 },
  glassAlertIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  glassAlertTitle: { fontSize: 18, lineHeight: 23, fontWeight: '800' },
  glassAlertMessage: { fontSize: 13, lineHeight: 19, marginTop: 7 },
  glassAlertActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 7, marginTop: 16 },
  glassAlertButton: { minHeight: 38, borderRadius: 12, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(145,116,255,0.13)', borderWidth: 1, borderColor: 'rgba(169,143,255,0.2)' },
  glassAlertPrimary: { backgroundColor: '#8B68F5', borderColor: '#8B68F5' },
  glassAlertDestructive: { backgroundColor: 'rgba(255,91,112,0.13)', borderColor: 'rgba(255,91,112,0.28)' },
  glassAlertCancel: { backgroundColor: 'transparent', borderColor: 'transparent' },
  glassAlertButtonText: { color: '#C9BAFF', fontSize: 12, fontWeight: '800' },
  glassAlertPrimaryText: { color: '#FFFFFF' },
  glassAlertDestructiveText: { color: '#FF8191' },




  homeHeaderCaption: { color: '#A8B3CB', fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 2, letterSpacing: 0.2 },
  homeNotificationDot: { position: 'absolute', top: -4, right: -4, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: '#E54868', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#07111F' },
  homeNotificationDotText: { color: '#FFFFFF', fontSize: 12, lineHeight: 14, fontWeight: '900' },
  homeRankPill: { minHeight: 32, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(240,180,93,0.14)', borderWidth: 1, borderColor: 'rgba(240,180,93,0.24)' },
  homeRankPillText: { color: '#F0B45D', fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 0.3 },
  homeLevelBalanceValueRow: { flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'flex-end' },
  homeSearchFocused: { borderColor: '#8BCBFF', shadowColor: '#8BCBFF', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 2 },
    homeSubjectCardWide: { width: '100%', minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: 14 },
  homeSubjectIconWide: { marginBottom: 0 },
  homeSubjectContent: { width: '100%', minWidth: 0, flex: 1 },
  homeSubjectContentWide: { flex: 1, minWidth: 0 },
  homeSubjectMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  homeSubjectPercent: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  homeFeatureDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(205,228,250,0.14)' },
  homeClearSearch: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  homeOverviewCard: { width: '100%', borderRadius: 24, padding: 15, marginBottom: 14 },
  homeOverviewTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  homeOverviewLevel: { flex: 1, minWidth: 0, gap: 3 },
  homeOverviewEyebrow: { fontSize: 11, lineHeight: 14, fontWeight: '800', letterSpacing: 0.6, flexShrink: 1 },
  homeXpRow: { marginTop: 14, gap: 7 },
  homeXpLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  homeXpCaption: { fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 0.7 },
  homeXpValue: { fontSize: 12, lineHeight: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  homeXpTrack: { height: 6, borderRadius: 99, overflow: 'hidden' },
  homeXpFill: { height: 6, borderRadius: 99, backgroundColor: '#8B73E6' },
  homeOverviewFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 10 },
  homeOverviewFooterItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  homeOverviewFooterLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  homeOverviewFooterValue: { fontSize: 12, fontWeight: '900' },
  homeOverviewFooterHint: { fontSize: 12, lineHeight: 16 },
  homeTaskSkeleton: { gap: 9, paddingVertical: 9 },
  homeSkeletonLine: { height: 9, borderRadius: 8, backgroundColor: 'rgba(145,157,180,0.24)' },
  homeTaskRow: { gap: 6, paddingVertical: 3 },
  homeTaskMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  homeTaskCopy: { flex: 1, minWidth: 0 },
  homeTaskTitle: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  homeTaskMeta: { width: 34, fontSize: 12, lineHeight: 15, fontWeight: '600' },
  homeTaskProgressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  homeTaskProgressWrap: { flex: 1, minWidth: 0 },
  homeRewardSlot: { width: 92, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  homeDailyFooter: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 11, paddingTop: 10 },
  homeDailyFooterText: { flex: 1, fontSize: 12, lineHeight: 16 },
  homeViewAllHit: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 6 },
  homeSubjectProgressTrack: { height: 6, borderRadius: 99, overflow: 'hidden', marginTop: 8 },
  homeSubjectProgressFill: { height: 6, borderRadius: 99 },
  homeSocialSection: { marginTop: 16, marginBottom: 4, gap: 0 },
  homeSectionHeaderSpacing: { marginTop: 8, marginBottom: 12 },

  homeMenuButton: { width: 48, height: 48, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  drawerOverlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(8,7,18,0.56)' },
  drawerBackdrop: StyleSheet.absoluteFill,
  drawerPanel: { width: '86%', maxWidth: 380, height: '100%', borderRightWidth: 1, paddingHorizontal: 17, paddingTop: 8, paddingBottom: 8, overflow: 'hidden' },
  drawerTopRow: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  drawerBrand: { fontSize: 12, fontWeight: '900', letterSpacing: 1.8 },
  drawerClose: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(140,130,170,0.12)' },
  drawerProfile: { minHeight: 98, borderWidth: 1, borderRadius: 21, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 20 },
  drawerAvatar: { width: 54, height: 54, borderRadius: 17, backgroundColor: '#7657E8' },
  drawerAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  drawerAvatarInitials: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  drawerProfileCopy: { flex: 1, minWidth: 0, gap: 3 },
  drawerUserName: { fontSize: 14, fontWeight: '900' },
  drawerUsername: { fontSize: 12, fontWeight: '600' },
  drawerStats: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  drawerStatText: { color: '#55A8E8', fontSize: 12, fontWeight: '900' },
  drawerStatDivider: { color: '#8A839C', fontSize: 10 },
  drawerScroll: { flex: 1 },
  drawerScrollContent: { paddingBottom: 16, gap: 8 },
  drawerSectionLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 1.5, marginTop: 7, marginBottom: 3 },
  drawerItem: { minHeight: 72, borderRadius: 17, paddingHorizontal: 10, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerItemIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  drawerItemCopy: { flex: 1, minWidth: 0, gap: 3 },
  drawerItemTitle: { fontSize: 12, fontWeight: '900' },
  drawerItemDetail: { fontSize: 12, lineHeight: 13 },
  drawerCompactItem: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 4 },
  drawerCompactTitle: { flex: 1, fontSize: 12, fontWeight: '700' },
  drawerFooter: { fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  telegramWelcomeOverlay: { flex: 1, backgroundColor: 'rgba(4,10,22,0.62)', alignItems: 'center', justifyContent: 'center', padding: 26 },
  telegramWelcomeBackdrop: { ...StyleSheet.absoluteFill },
  telegramWelcomeCard: { width: '100%', maxWidth: 360, borderRadius: 28, borderWidth: 1, paddingHorizontal: 24, paddingTop: 27, paddingBottom: 18, alignItems: 'center', shadowColor: '#000000', shadowOpacity: 0.22, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 14 },
  telegramWelcomeIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: '#2996D6', alignItems: 'center', justifyContent: 'center', marginBottom: 17 },
  telegramWelcomeTitle: { fontSize: 20, lineHeight: 27, fontWeight: '900', textAlign: 'center' },
  telegramWelcomeBody: { fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 9, marginBottom: 21 },
  telegramWelcomeButton: { minHeight: 48, width: '100%', borderRadius: 15, backgroundColor: '#229ED9', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  telegramWelcomeButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  telegramWelcomeLater: { paddingHorizontal: 18, paddingVertical: 12, marginTop: 3 },
  telegramWelcomeLaterText: { fontSize: 12, fontWeight: '700' },
  homeSocialLinks: { flexDirection: 'row', alignItems: 'stretch', flexWrap: 'nowrap', gap: 12, marginTop: 0, marginBottom: 16 },
  instagramHomeButton: { flex: 1, minWidth: 0, minHeight: 48, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 8 }, 
  instagramHomeButtonText: { color: '#FF8AB5', fontSize: 12, lineHeight: 16, fontWeight: '800', flexShrink: 1, textAlign: 'center' }, 
  telegramHomeButton: { flex: 1, minWidth: 0, minHeight: 48, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 8 }, 
  telegramHomeButtonText: { color: '#55B7F0', fontSize: 12, lineHeight: 16, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  homeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 12, position: 'relative', zIndex: 5 },
  homeBrand: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 },
  homeBrandText: { flex: 1, minWidth: 0, justifyContent: 'center' },
  homeAppName: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: 0.15 },
  homeProfileButton: { width: 48, height: 48, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  homeSearchWrap: { marginTop: 2, marginBottom: 18 },
  homeSearch: { minHeight: 52, borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 0 },
  homeSearchInput: { flex: 1, minWidth: 0, paddingVertical: 12, fontSize: 14 },
  dailyHomeCard: { width: '100%', alignSelf: 'stretch', borderRadius: 24, paddingHorizontal: 15, paddingVertical: 15, marginBottom: 20, overflow: 'hidden' },
  dailyHomeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  dailyHomeHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  dailyHomeIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#247DB8', alignItems: 'center', justifyContent: 'center' },
  dailyHomeTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  dailyHomeSubtitle: { fontSize: 13, lineHeight: 19, marginTop: 4, flexShrink: 1 },
  dailyTodayPill: { borderRadius: 7, backgroundColor: 'rgba(36,125,184,0.10)', paddingHorizontal: 8, paddingVertical: 5 },
  dailyTodayText: { color: '#A995FF', fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  dailyLoading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 12 },
  dailyTaskList: { gap: 13 },
  dailyTaskRow: { paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(140,130,170,0.2)' },
  dailyTaskMain: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dailyTaskCheck: { width: 25, height: 25, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(160,150,190,0.45)', alignItems: 'center', justifyContent: 'center' },
  dailyTaskCheckDone: { backgroundColor: '#27B98A', borderColor: '#27B98A' },
  dailyTaskCopy: { flex: 1, minWidth: 0 },
  dailyTaskName: { fontSize: 12, fontWeight: '800' },
  dailyTaskDescription: { fontSize: 12, lineHeight: 13, marginTop: 3 },
  dailyRewardPill: { backgroundColor: 'rgba(39,185,138,0.13)', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 5 },
  dailyRewardText: { color: '#27B98A', fontSize: 12, fontWeight: '900' },
  dailyProgressLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 33, marginTop: 8 },
  dailyProgressTrack: { flex: 1, height: 5, borderRadius: 9, overflow: 'hidden' },
  dailyProgressFill: { height: 5, borderRadius: 9, backgroundColor: '#8B73E6' },
  dailyProgressText: { fontSize: 12, fontWeight: '800', minWidth: 27, textAlign: 'right' },
  dailyClaimButton: { alignSelf: 'flex-start', marginLeft: 33, marginTop: 8, minHeight: 29, borderRadius: 8, backgroundColor: '#7862D8', paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyClaimText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  dailyClaimedText: { color: '#27B98A', fontSize: 12, fontWeight: '800', marginLeft: 33, marginTop: 7 },
  dailyHomeFooter: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 13, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(140,130,170,0.2)' },
  dailyHomeFooterText: { fontSize: 12, flex: 1 },
  homeLevelCard: { width: '100%', minHeight: 82, borderRadius: 23, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 1, marginBottom: 14, overflow: 'hidden' },
  homeLevelBadge: { width: 49, height: 49, borderRadius: 17, backgroundColor: 'rgba(245,196,81,0.13)', alignItems: 'center', justifyContent: 'center' },
  homeLevelCopy: { flex: 1, minWidth: 0, gap: 4 },
  homeLevelTitle: { fontSize: 23, lineHeight: 28, fontWeight: '800' },
  homeLevelSubtitle: { fontSize: 12, lineHeight: 14 },
  homeLevelBalance: { alignItems: 'flex-end', gap: 4, width: 124, minWidth: 118, maxWidth: 124, flexShrink: 0 },
  homeLevelBalanceLabel: { color: '#8BCBFF', fontSize: 12, lineHeight: 15, fontWeight: '800', letterSpacing: 0.7 },
  homeLevelBalanceValue: { flexShrink: 1, fontSize: 22, lineHeight: 27, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'right' },
  homeStatsGrid: { flexDirection: 'row', gap: 11, marginTop: 0, marginBottom: 16 },
  homeStatCard: { flex: 1, minWidth: 0, minHeight: 94, borderRadius: 20, borderWidth: 1, padding: 13, justifyContent: 'space-between' },
  homeStatCardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  homeStatIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  homeStatCardLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  homeStatCardValue: { fontSize: 23, fontWeight: '900', letterSpacing: -0.5 },
  homeViewAll: { color: '#8BCBFF', fontSize: 13, lineHeight: 16, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(139,203,255,0.12)', borderWidth: 1, borderColor: 'rgba(139,203,255,0.22)' },
  homeSubjectGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, marginBottom: 22 },
  homeSubjectCard: { width: '48.5%', minHeight: 116, borderRadius: 22, padding: 14, position: 'relative', overflow: 'hidden' },
  homeSubjectIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }, 
  homeSubjectGlyph: { fontSize: 20, fontWeight: '900' },
  homeSubjectTitle: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  homeSubjectMeta: { fontSize: 12, lineHeight: 16, marginTop: 0 },
  homeSubjectArrow: { position: 'absolute', right: 10, top: 10, width: 25, height: 25, borderRadius: 9, backgroundColor: 'rgba(169,139,255,0.10)', alignItems: 'center', justifyContent: 'center' },

  homeStatCell: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  homeStatDivider: { width: StyleSheet.hairlineWidth, height: 27 },
  homeStatValue: { fontSize: 13, fontWeight: '800', letterSpacing: -0.2 },
  homeStatLabel: { fontSize: 12, fontWeight: '700', marginTop: 0, textAlign: 'center' },
  homeSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  homeSectionTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  homeXpChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(245,196,81,0.12)', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5 },
  homeXpText: { color: '#F5C451', fontSize: 12, fontWeight: '900' },
  homeFeaturesPanel: { width: '100%', alignSelf: 'stretch', borderRadius: 24, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 4 },
  homeFeatureRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 3 },
  homeFeaturePressed: { opacity: 0.82, transform: [{ scale: 0.97 }] },
  homeFeatureIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  homeFeatureTitle: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  homeFeatureDescription: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  homeFeatureCopy: { flex: 1, minWidth: 0 },
  homeSearchResults: { gap: 8, marginBottom: 20 },
  homeSearchRow: { minHeight: 68, borderRadius: 17, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  homeSearchIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  homeSearchGlyph: { color: '#AAB7FF', fontSize: 19, fontWeight: '700' },
  homeEmpty: { fontSize: 12, paddingVertical: 20, textAlign: 'center' },
  homeFooterText: { textAlign: 'center', fontSize: 13, lineHeight: 18, marginTop: 22, marginBottom: 20 },
  discordHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 20 },
  discordBrandIcon: { width: 43, height: 43, borderRadius: 14, backgroundColor: '#5865F2', alignItems: 'center', justifyContent: 'center' },
  discordBrandLetter: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  discordBrandCopy: { flex: 1, minWidth: 0 },
  discordEyebrow: { color: '#AAB0BC', fontSize: 12, fontWeight: '900', letterSpacing: 1.8 },
  discordBrandTitle: { color: '#F2F3F5', fontSize: 17, fontWeight: '800', marginTop: 3 },
  discordHeaderAction: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#2B2D31', alignItems: 'center', justifyContent: 'center' },
  discordAvatar: { width: 39, height: 39, borderRadius: 14, backgroundColor: '#5865F2', alignItems: 'center', justifyContent: 'center' },
  discordAvatarText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  discordOnlineDot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#23A559', borderWidth: 2, borderColor: '#313338' },
  discordWelcome: { marginBottom: 17 },
  discordWelcomeTitle: { color: '#F2F3F5', fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  discordWelcomeSubtitle: { color: '#B5BAC1', fontSize: 13, marginTop: 5 },
  discordSearch: { minHeight: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 23 },
  discordSearchInput: { flex: 1, minWidth: 0, paddingVertical: 11, fontSize: 13 },
  discordSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, marginTop: 2 },
  discordSectionTitle: { color: '#AAB0BC', fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
  discordSectionMeta: { color: '#727987', fontSize: 12, fontWeight: '800', letterSpacing: 0.7 },
  discordChannelPanel: { backgroundColor: '#2B2D31', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 3, marginBottom: 23, borderWidth: 1, borderColor: 'rgba(255,255,255,0.045)' },
  discordChannelRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, position: 'relative' },
  discordPressed: { opacity: 0.76 },
  discordChannelIcon: { width: 37, height: 37, borderRadius: 11, backgroundColor: 'rgba(88,101,242,0.15)', alignItems: 'center', justifyContent: 'center' },
  discordChannelCopy: { flex: 1, minWidth: 0 },
  discordChannelName: { color: '#F2F3F5', fontSize: 13, fontWeight: '800' },
  discordChannelDetail: { color: '#949BA4', fontSize: 12, marginTop: 4 },
  discordChannelDivider: { position: 'absolute', bottom: 0, left: 48, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.07)' },
  discordStatsPanel: { minHeight: 78, backgroundColor: '#2B2D31', borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.045)', marginBottom: 17 },
  discordStat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  discordStatIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  discordStatValue: { color: '#F2F3F5', fontSize: 14, fontWeight: '900' },
  discordStatLabel: { color: '#949BA4', fontSize: 12, marginTop: 3 },
  discordStatDivider: { width: 1, height: 34, backgroundColor: 'rgba(255,255,255,0.09)', marginHorizontal: 10 },
  discordChallenge: { backgroundColor: '#232428', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(88,101,242,0.32)', padding: 16, marginBottom: 12 },
  discordChallengeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  discordChallengeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#5865F2', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5 },
  discordChallengeBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 0.6 },
  discordChallengeTitle: { color: '#F2F3F5', fontSize: 17, fontWeight: '900' },
  discordChallengeText: { color: '#B5BAC1', fontSize: 12, lineHeight: 18, marginTop: 6 },
  discordChallengeAction: { alignSelf: 'flex-start', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#5865F2', borderRadius: 9, paddingHorizontal: 12, marginTop: 14 },
  discordChallengeActionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  discordTutorRow: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#2B2D31', borderRadius: 13, paddingHorizontal: 12, marginBottom: 22 },
  discordTutorIcon: { width: 37, height: 37, borderRadius: 11, backgroundColor: 'rgba(181,166,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  discordTutorTitle: { color: '#F2F3F5', fontSize: 12, fontWeight: '800' },
  safe: {
    flex: 1,
    backgroundColor: '#080D1D',
  },
  ambientBackground: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  ambientGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },

  loadingScreen: {
    flex: 1,
    backgroundColor: '#0B1020',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#8993AA',
    marginTop: 15,
    fontSize: 13,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 15,
    paddingTop: 14,
  },
  searchBox: {
    minHeight: 52,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 18,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 13,
    fontSize: 14,
  },
  searchResults: {
    marginBottom: 20,
    gap: 8,
  },
  searchSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 3,
  },
  searchResultRow: {
    minHeight: 66,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchResultIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(166, 141, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchResultGlyph: { color: '#B9A7FF', fontSize: 20, fontWeight: '700' },
  searchResultCopy: { flex: 1, minWidth: 0 },
  searchResultTitle: { fontSize: 13, fontWeight: '800' },
  searchResultDetail: { fontSize: 12, lineHeight: 15, marginTop: 3 },
  searchEmpty: { fontSize: 13, paddingVertical: 18, textAlign: 'center' },
  searchHint: { fontSize: 12, textAlign: 'center', paddingVertical: 5 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    gap: 12,
  },
  greetingContainer: {
    flex: 1,
    minWidth: 0,
  },
  muted: {
    color: '#8993AA',
    fontSize: 12,
  },
  heading: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 5,
    flexShrink: 1,
    letterSpacing: -0.3,
  },
  avatar: {
    width: 46,
    height: 46,
    flexShrink: 0,
    borderRadius: 16,
    backgroundColor: '#7657E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: 'bold',
  },
  hero: {
    borderRadius: 28,
    padding: 21,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(190, 174, 255, 0.20)',
    overflow: 'hidden',
  },
  heroTag: {
    color: '#C5B8FF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 2,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    lineHeight: 31,
    fontWeight: 'bold',
    marginTop: 12,
    maxWidth: 240,
    letterSpacing: -0.5,
  },
  heroDescription: {
    color: '#D1C9F0',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 7,
  },
  primaryButton: {
    minHeight: 48,
    backgroundColor: '#8065ED',
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignSelf: 'flex-start',
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  secondaryHeroButton: {
    minHeight: 42,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    marginTop: 7,
  },
  secondaryHeroButtonText: {
    color: '#D7C9FF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroDecoration: {
    position: 'absolute',
    right: 22,
    top: 48,
    opacity: 0.35,
  },
  stats: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 92,
    borderRadius: 19,
    padding: 11,
    justifyContent: 'center',
  },
  statNumber: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
    marginTop: 8,
    marginBottom: 4,
  },
  tutorCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(190, 174, 255, 0.16)',
    padding: 0,
    marginBottom: 24,
    overflow: 'hidden',
  },
  tutorPressable: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  tutorIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: '#33446B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tutorTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  tutorTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  link: {
    color: '#A68DFF',
    fontSize: 13,
  },
  subjectGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  subjectCard: {
    width: '47.5%',
    minHeight: 136,
    borderRadius: 19,
    overflow: 'hidden',
  },
  subjectPressable: {
    flex: 1,
    minHeight: 136,
    padding: 14,
    justifyContent: 'center',
  },
  subjectIcon: {
    marginBottom: 12,
  },
  subjectName: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  subjectTopics: {
    color: '#D0D2E0',
    fontSize: 12,
    marginTop: 5,
  },
  bottomNavGlass: {
    marginHorizontal: 12,
    marginBottom: 6,
    borderRadius: 23,
    overflow: 'hidden',
  },
  bottomNav: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  navItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  navIconWrap: {
    width: 36,
    height: 31,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeNavIconWrap: { backgroundColor: 'rgba(168, 143, 255, 0.15)' },
  navLabel: {
    color: '#758098',
    fontSize: 12,
    lineHeight: 13,
    textAlign: 'center',
  },
  activeNavLabel: {
    fontWeight: 'bold',
  },
  emptyPage: {
    flex: 1,
    minHeight: 550,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 25,
  },
  pageTitle: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 20,
  },
  pageDescription: {
    color: '#A5AEC2',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 23,
    marginTop: 12,
  },
  comingSoon: {
    color: '#A88FFF',
    fontSize: 13,
    marginTop: 25,
    textAlign: 'center',
  },
});
