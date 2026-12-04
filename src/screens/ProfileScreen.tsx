import { LocalizedText, LocalizedTextInput, showLocalizedAlert } from '../i18n/LocalizedText';
import React, { useEffect, useRef, useState } from 'react';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, Image, Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import BookWingsAvatar from '../components/BookWingsAvatar';
import LaurelWreathAvatar from '../components/LaurelWreathAvatar';
import ProfileEffect from '../components/ProfileEffect';
import ProfileAtmosphere from '../components/ProfileAtmosphere';

import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { followUser, getPublicUserProfile, getUserSuggestions, type PublicUser, type UserSuggestion } from '../services/userService';
import { getProfileAchievements } from '../utils/profileAchievements';
import { getLearningHistory, getLearningHistoryItem, type LearningHistoryItem, type LearningHistorySummary } from '../services/learningService';
import { getDailyTasks, claimDailyTask, type DailyTask } from '../services/dailyTasksService';
import { getCommunityUserPosts, type CommunityPost } from '../services/communityService';
import { deleteZcStoreInventoryItem, getZcStoreCatalog, getZcStoreInventory, type ZcStoreInventoryItem } from '../services/zcStoreService';

interface ProfileScreenProps {
  onClosePress?: () => void;
  onSettingsPress?: () => void;
  onEditPress?: () => void;
  onPremiumPress?: () => void;
  onShopPress?: () => void;
  onTransactionsPress?: () => void;
  onUserPress?: (username: string) => void;
  dockStretch?: SharedValue<number>;
}

type ProfileTab = 'main' | 'board' | 'activity' | 'missions' | 'wallet';

const AVATAR_CATEGORIES = [
  { id: 'anime', label: 'Anime', style: 'lorelei', seeds: ['Aiko', 'Hana', 'Akira', 'Yuki', 'Ren', 'Sora', 'Mika', 'Kai'] },
  { id: 'gaming', label: 'Gaming', style: 'pixel-art', seeds: ['PlayerOne', 'NightWolf', 'Shadow', 'Blaze', 'Nova', 'Vortex', 'Ranger', 'Phantom'] },
  { id: 'robots', label: 'Robotlar', style: 'bottts', seeds: ['Atlas', 'RoboX', 'Circuit', 'Byte', 'Mecha', 'Neon', 'Orbit', 'Titan'] },
  { id: 'fantasy', label: 'Fantasy', style: 'adventurer', seeds: ['Arwen', 'Draco', 'Luna', 'Orion', 'Elara', 'Phoenix', 'Merlin', 'Raven'] },
  { id: 'animals', label: 'Hayvonlar', style: 'fun-emoji', seeds: ['Fox', 'Panda', 'Tiger', 'Koala', 'Wolf', 'Cat', 'Lion', 'Bear'] },
  { id: 'minimal', label: 'Minimal', style: 'notionists', seeds: ['Calm', 'Pure', 'Mono', 'Soft', 'Cloud', 'Muse', 'Echo', 'Zen'] },
  { id: 'cartoon', label: 'Cartoon', style: 'avataaars', seeds: ['Sunny', 'Milo', 'Coco', 'Leo', 'Ruby', 'Max', 'Bella', 'Theo'] },
  { id: 'emoji', label: 'Emoji', style: 'thumbs', seeds: ['Happy', 'Cool', 'Smart', 'Brave', 'Lucky', 'Chill', 'Star', 'Hero'] },
] as const;

type AvatarCategoryId = typeof AVATAR_CATEGORIES[number]['id'];

function getAvatarUrl(style: string, seed: string) {
  return `https://api.dicebear.com/9.x/${style}/png?seed=${encodeURIComponent(seed)}&size=160`;
}

export default function ProfileScreen({ onClosePress, onSettingsPress, onEditPress, onPremiumPress, onShopPress, onTransactionsPress, onUserPress, dockStretch }: ProfileScreenProps) {
  const { user, updateProfile, refreshUser, logout } = useAuth();
  const { tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const C = {
    background: tokens.colors.background,
    surface: tokens.colors.surface,
    surfaceRaised: tokens.colors.surfaceElevated,
    border: tokens.colors.border,
    purple: isDark ? tokens.colors.primary : '#1E6798',
    purpleSoft: isDark ? '#24183D' : '#EEE9FF',
    tabActive: '#245D8A',
    gold: isDark ? '#D9B65B' : '#805A00',
    text: tokens.colors.text,
    muted: isDark ? tokens.colors.textSecondary : '#626D7B',
    subtle: isDark ? tokens.colors.textSecondary : '#626D7B',
  };
  const styles = makeStyles(C);
  const lastDockScrollY = useSharedValue(0);
  const [effectsVisible, setEffectsVisible] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduceMotion(enabled); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useAnimatedReaction(
    () => lastDockScrollY.value < 145,
    (visible, previous) => { if (visible !== previous) runOnJS(setEffectsVisible)(visible); },
  );
  const dockScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (!dockStretch) return;
      const nextY = event.contentOffset.y;
      const delta = nextY - lastDockScrollY.value;
      lastDockScrollY.value = nextY;
      dockStretch.value = withSpring(Math.max(-1, Math.min(1, delta / 30)), { damping: 11, stiffness: 160, mass: 0.7 });
    },
    onEndDrag: () => { if (dockStretch) dockStretch.value = withSpring(0); },
    onMomentumEnd: () => { if (dockStretch) dockStretch.value = withSpring(0); },
  });

  const [activeTab, setActiveTab] = useState<ProfileTab>('main');
  const tabScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [avatarPickerVisible, setAvatarPickerVisible] = useState(false);
  const [avatarCategory, setAvatarCategory] = useState<AvatarCategoryId>('anime');
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [socialProfile, setSocialProfile] = useState<PublicUser | null>(null);
  const [myCommunityPosts, setMyCommunityPosts] = useState<CommunityPost[]>([]);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  const [learningHistory, setLearningHistory] = useState<LearningHistorySummary[]>([]);
  const [historyDetails, setHistoryDetails] = useState<Record<string, LearningHistoryItem>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loadingHistoryDetailId, setLoadingHistoryDetailId] = useState<string | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);
  const [dailyTasksLoading, setDailyTasksLoading] = useState(false);
  const [claimingTaskId, setClaimingTaskId] = useState<string | null>(null);
  const [shopInventory, setShopInventory] = useState<ZcStoreInventoryItem[]>([]);
  const [shopProductNames, setShopProductNames] = useState<Record<string, string>>({});
  const [shopInventoryLoading, setShopInventoryLoading] = useState(false);
  const [deletingShopItemId, setDeletingShopItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setAvatarUri(user.avatarUrl);
  }, [user]);

  useEffect(() => {
    if (!avatarUri || avatarUri.startsWith('data:')) return;
    Image.prefetch(avatarUri).catch(() => undefined);
  }, [avatarUri]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    getCommunityUserPosts(user.id).then((rows) => { if (active) setMyCommunityPosts(rows); })
      .catch(() => { if (active) setMyCommunityPosts([]); });
    return () => { active = false; };
  }, [user?.id]);


  useEffect(() => {
    if (activeTab !== 'wallet') return;
    let active = true;
    setShopInventoryLoading(true);
    Promise.all([getZcStoreInventory(), getZcStoreCatalog()])
      .then(([inventory, catalog]) => {
        if (!active) return;
        setShopInventory(inventory);
        setShopProductNames(Object.fromEntries(catalog.items.map((item) => [item.id, item.name])));
      })
      .catch((error) => {
        if (active) showLocalizedAlert('Shop inventari', error instanceof Error ? error.message : 'Inventarni yuklab bo‘lmadi');
      })
      .finally(() => { if (active) setShopInventoryLoading(false); });
    return () => { active = false; };
  }, [activeTab]);

  const confirmDeleteShopItem = (item: ZcStoreInventoryItem) => {
    Alert.alert(
      'Mahsulotni o‘chirish',
      'Bu mahsulot inventaringizdan butunlay o‘chadi. ZC qaytarilmaydi. Davom etasizmi?',
      [
        { text: 'Bekor qilish', style: 'cancel' },
        { text: 'O‘chirish', style: 'destructive', onPress: () => {
          setDeletingShopItemId(item.itemId);
          deleteZcStoreInventoryItem(item.itemId)
            .then(() => {
              setShopInventory((current) => current.filter((entry) => entry.itemId !== item.itemId));
              showLocalizedAlert('O‘chirildi', 'Mahsulot inventardan olib tashlandi.');
              void refreshUser();
            })
            .catch((error) => showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Mahsulotni o‘chirib bo‘lmadi'))
            .finally(() => setDeletingShopItemId(null));
        } },
      ],
    );
  };

  useEffect(() => {
    if (activeTab !== 'activity') return;
    let active = true;
    setHistoryLoading(true);
    getLearningHistory()
      .then((items) => { if (active) setLearningHistory(items); })
      .catch(() => { if (active) setLearningHistory([]); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [activeTab]);



  useEffect(() => {
    if (activeTab !== 'missions' || !user) return;
    let active = true;
    let firstLoad = true;
    const refreshDailyTasks = () => {
      if (firstLoad) setDailyTasksLoading(true);
      getDailyTasks()
        .then((result) => { if (active) setDailyTasks(result.tasks); })
        .catch((error) => {
          if (active && firstLoad) showLocalizedAlert('Vazifalar xatosi', error instanceof Error ? error.message : 'Vazifalar yuklanmadi');
        })
        .finally(() => {
          if (active && firstLoad) setDailyTasksLoading(false);
          firstLoad = false;
        });
    };
    refreshDailyTasks();
    // Refresh while this screen stays open across midnight, and whenever the app resumes.
    const interval = setInterval(refreshDailyTasks, 60_000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshDailyTasks();
    });
    return () => {
      active = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [activeTab, user?.id]);



  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([getUserSuggestions(), getPublicUserProfile(user.username)])
      .then(([people, ownProfile]) => {
        if (!active) return;
        setSuggestions(people);
        setSocialProfile(ownProfile);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [user?.id, user?.username]);

  if (!user) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={C.purple} /></View>;
  }

  const rankPoints = Math.max(0, Number(user.rankPoints ?? 0));
  const rankTiers = [
    { name: 'Bronze', min: 0, color: '#CD7F32' },
    { name: 'Silver', min: 200, color: '#A8B0BD' },
    { name: 'Gold', min: 400, color: '#F5C542' },
    { name: 'Platinum', min: 600, color: '#67DCC5' },
    { name: 'Diamond', min: 800, color: '#60A5FA' },
    { name: 'Master', min: 1100, color: '#A78BFA' },
    { name: 'Grandmaster', min: 1400, color: '#F59E0B' },
  ];
  const rankIndex = Math.max(0, rankTiers.findIndex((tier, index) => rankPoints >= tier.min && (index === rankTiers.length - 1 || rankPoints < rankTiers[index + 1].min)));
  const rankInfo = rankTiers[rankIndex];
  const nextRank = rankTiers[rankIndex + 1];
  const rankProgress = nextRank ? Math.min(100, ((rankPoints - rankInfo.min) / (nextRank.min - rankInfo.min)) * 100) : 100;
  const initials = user.displayName.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  const profileBadges = getProfileAchievements(user.xp ?? 0, user.level ?? 1, rankPoints).filter((achievement) => achievement.unlocked);

  const applyAvatar = async (uri: string | null) => {
    if (avatarSaving) return;
    setAvatarSaving(true);
    try {
      await updateProfile({ avatarUrl: uri });
      setAvatarUri(uri);
      setAvatarPickerVisible(false);
      showLocalizedAlert('Saqlandi', 'Avatar profilingizga saqlandi.');
    } catch (error) {
      showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Avatarni saqlab bo‘lmadi.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const chooseAvatar = () => setAvatarPickerVisible(true);

  const chooseFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showLocalizedAlert('Ruxsat kerak', 'Avatar tanlash uchun galereyaga ruxsat bering.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.45,
        base64: true,
      });
      if (result.canceled || result.assets.length === 0) return;
      const asset = result.assets[0];
      if (!asset.base64) {
        showLocalizedAlert('Xatolik', 'Rasmni tayyorlab bo‘lmadi. Boshqa rasm tanlang.');
        return;
      }
      if (asset.base64.length > 850_000) {
        showLocalizedAlert('Rasm juda katta', 'Rasm hajmi katta. Uni kichraytirib, qayta tanlang.');
        return;
      }
      const mime = asset.mimeType === 'image/png' ? 'image/png' : asset.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
      await applyAvatar(`data:${mime};base64,${asset.base64}`);
    } catch (error) {
      showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Rasm tanlashda xatolik yuz berdi.');
    }
  };

  const claimTaskReward = async (task: DailyTask) => {
    if (!task.completed || task.claimed || claimingTaskId) return;
    setClaimingTaskId(task.id);
    try {
      const result = await claimDailyTask(task.id);
      setDailyTasks((current) => current.map((item) => item.id === task.id ? { ...item, claimed: true } : item));
      await refreshUser();
      showLocalizedAlert('Mukofot olindi', `+${result.reward} ZC balansingizga qo‘shildi.`);
    } catch (error) {
      showLocalizedAlert('Mukofot olinmadi', error instanceof Error ? error.message : 'Qayta urinib ko‘ring.');
    } finally {
      setClaimingTaskId(null);
    }
  };

  const toggleHistoryAttempt = async (attemptId: string) => {
    if (expandedAttemptId === attemptId) {
      setExpandedAttemptId(null);
      return;
    }
    setExpandedAttemptId(attemptId);
    if (historyDetails[attemptId]) return;
    setLoadingHistoryDetailId(attemptId);
    try {
      const detail = await getLearningHistoryItem(attemptId);
      setHistoryDetails((current) => ({ ...current, [attemptId]: detail }));
    } catch (error) {
      showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Test tahlilini yuklab bo‘lmadi.');
    } finally {
      setLoadingHistoryDetailId(null);
    }
  };

  const copyUsername = async () => {
    try {
      await Clipboard.setStringAsync('@' + user.username);
      showLocalizedAlert('Nusxalandi', 'Username buferga nusxalandi.');
    } catch { showLocalizedAlert('Xatolik', 'Username nusxalanmadi.'); }
  };

  const tabs: { key: ProfileTab; label: string }[] = [
    { key: 'main', label: 'Asosiy' },
    { key: 'board', label: 'Natijalar' },
    { key: 'activity', label: 'Faollik' },
    { key: 'missions', label: 'Vazifalar' },
    { key: 'wallet', label: 'Hamyon' },
  ];

  const renderCard = (children: React.ReactNode, extraStyle?: object, key?: string) => (
    <View key={key} style={[styles.card, extraStyle]}>{children}</View>
  );

  return (
    <View style={styles.screen}>
      <LinearGradient
        pointerEvents="none"
        colors={isDark ? ['#080D1A', '#10172A', '#0A1020'] : ['#F0F6FF', '#FFFFFF', '#EDF4FF']}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.atmosphereClip}>
        <ProfileAtmosphere value={user.profileFrame} active={effectsVisible} reducedMotion={reduceMotion} />
      </View>
      <Animated.ScrollView
        onScroll={dockScrollHandler}
        scrollEventThrottle={16}
        stickyHeaderIndices={[3]}
        removeClippedSubviews
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: 104 + Math.max(insets.bottom, 8) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable style={styles.headerButton} onPress={onClosePress} accessibilityRole="button" accessibilityLabel="Profilni yopish">
            <Ionicons name="close" size={22} color={C.text} />
          </Pressable>
          <LocalizedText style={styles.headerTitle}>PROFIL</LocalizedText>
          <Pressable style={styles.headerButton} onPress={onSettingsPress} accessibilityRole="button" accessibilityLabel="Sozlamalar">
            <Ionicons name="settings-outline" size={21} color={C.text} />
          </Pressable>
        </View>


        <View style={styles.identity}>
          <View style={styles.avatarColumn}>
            <View style={styles.avatarStage}>
              <ProfileEffect value={user.profileFrame} variant="hero" active={effectsVisible} reducedMotion={reduceMotion} style={styles.avatarEffectStage}>
                <View style={[styles.avatarWrap, user.avatarDecoration === 'laurel_wreath' && styles.avatarWrapLaurel]}>
                  {user.avatarDecoration === 'laurel_wreath' ? (
                    <LaurelWreathAvatar size={96} imageUri={avatarUri} initials={initials || 'U'} frameColor={rankInfo.color} />
                  ) : user.avatarDecoration === 'book_wings' ? (
                    <BookWingsAvatar size={96} imageUri={avatarUri} initials={initials || 'U'} frameColor={rankInfo.color} />
                  ) : (
                    <View style={[styles.avatarFrame, user.profileFrame === 'aurora' && styles.frameAurora, user.profileFrame === 'royal' && styles.frameRoyal, user.profileFrame === 'ocean' && styles.frameOcean, user.profileFrame === 'neon3d' && styles.frameNeon3d, user.profileFrame === 'inferno3d' && styles.frameInferno3d, user.profileFrame === 'frost3d' && styles.frameFrost3d, user.profileFrame === 'galaxy3d' && styles.frameGalaxy3d]}>
                      {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatar} fadeDuration={0} /> : <View style={styles.avatarFallback}><LocalizedText style={styles.avatarInitials}>{initials || '?'}</LocalizedText></View>}
                    </View>
                  )}
                </View>
              </ProfileEffect>
              {user.avatarDecoration && user.avatarDecoration !== 'book_wings' && user.avatarDecoration !== 'laurel_wreath' ? (
                <View pointerEvents="none" style={styles.decoration}><Ionicons name={user.avatarDecoration === 'crown' ? 'ribbon' : user.avatarDecoration === 'laurel' ? 'leaf' : 'star'} size={13} color="#F5D78A" /></View>
              ) : null}
              <Pressable style={styles.cameraButton} onPress={chooseAvatar} accessibilityRole="button" accessibilityLabel="Avatarni almashtirish">
                <Ionicons name="camera" size={17} color="#10233B" />
              </Pressable>
            </View>
          </View>
          <View style={styles.identityInfo}>
            <View style={styles.nameRow}>
              <LocalizedText style={styles.displayName} numberOfLines={1} ellipsizeMode="tail">{user.displayName}</LocalizedText>
              <View style={[styles.rankBadge, { backgroundColor: rankInfo.color + '22', borderColor: rankInfo.color + '88' }]}>
                <Ionicons name="medal" size={16} color={rankInfo.color} />
              </View>
            </View>
            <View style={styles.levelRow}>
              <View style={styles.levelPill}><LocalizedText style={styles.levelText}>LVL {user.level ?? 1}</LocalizedText></View>
            </View>
            <View style={styles.handleRow}>
              <Pressable style={styles.handleAction} onPress={copyUsername} accessibilityRole="button" accessibilityLabel={`Username @${user.username}, nusxalash`}>
                <LocalizedText style={styles.handle} numberOfLines={1} ellipsizeMode="middle">@{user.username}</LocalizedText>
                <Ionicons name="copy-outline" size={13} color={C.text} />
              </Pressable>
            </View>
            <View style={styles.badges}>
              {profileBadges.slice(0, 4).map((badge) => (
                <View key={badge.id} style={[styles.badgeSlot, { borderColor: C.border, backgroundColor: C.surfaceRaised }]} accessibilityLabel={badge.title}>
                  <Ionicons name={badge.icon} size={15} color={C.purple} />
                </View>
              ))}
              {profileBadges.length > 4 ? <View style={styles.badgeOverflow}><NativeText style={styles.badgeOverflowText}>+{profileBadges.length - 4}</NativeText></View> : null}
            </View>
          </View>
        </View>
        <View style={styles.socialStatsRow}>
          <View style={styles.socialStat}>
            <NativeText style={styles.socialStatNumber}>{(socialProfile?.followersCount ?? 0).toLocaleString('en-US')}</NativeText>
            <LocalizedText style={styles.socialStatLabel}>Kuzatuvchilar</LocalizedText>
          </View>
          <View style={styles.socialStat}>
            <NativeText style={styles.socialStatNumber}>{(socialProfile?.followingCount ?? 0).toLocaleString('en-US')}</NativeText>
            <LocalizedText style={styles.socialStatLabel}>Kuzatilayotganlar</LocalizedText>
          </View>
        </View>

        <Pressable style={styles.editButton} onPress={onEditPress} disabled={!onEditPress}>
          <Ionicons name="create-outline" size={17} color="#10233B" />
          <LocalizedText style={styles.editButtonText} numberOfLines={1}>Profilni tahrirlash</LocalizedText>
        </Pressable>

        <View style={styles.tabs}>
          <ScrollView ref={tabScrollRef} horizontal scrollEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabList}>
            {tabs.map((tab, index) => (
              <Pressable key={tab.key} style={[styles.tab, activeTab === tab.key && styles.tabActive]} onPress={() => {
                setActiveTab(tab.key);
                requestAnimationFrame(() => tabScrollRef.current?.scrollTo({ x: Math.max(0, index * 86 - 92), animated: true }));
              }} accessibilityRole="tab" accessibilityState={{ selected: activeTab === tab.key }}>
                <LocalizedText style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]} numberOfLines={1}>{tab.label}</LocalizedText>
              </Pressable>
            ))}
          </ScrollView>
          <LinearGradient pointerEvents="none" colors={['transparent', C.surface]} style={styles.tabsRightFade} />
        </View>

        {activeTab === 'main' ? (
          <>
            {renderCard(
              <View style={styles.row}>
                <View style={[styles.iconTile, { backgroundColor: 'rgba(232, 190, 92, 0.14)' }]}>
                  <Ionicons name="wallet-outline" size={21} color="#D9B65B" />
                </View>
                <View style={styles.rowBody}>
                  <LocalizedText style={styles.cardTitle}>ZukkoLab Credits</LocalizedText>
                  <LocalizedText style={styles.cardSubtitle}>Ilova ichidagi virtual valyuta</LocalizedText>
                </View>
                <NativeText style={{ color: C.gold, fontSize: 16, fontWeight: '900' }}>
                  {Math.max(0, Number(user.zcBalance ?? 0)).toLocaleString('en-US')} ZC
                </NativeText>
              </View>,
              styles.walletFeatureCard,
            )}
            {renderCard(
              <Pressable style={styles.row} onPress={onShopPress}>
                <View style={styles.iconTile}><Ionicons name="bag-handle-outline" size={21} color="#D9B65B" /></View>
                <View style={styles.rowBody}>
                  <LocalizedText style={styles.cardTitle}>Shop</LocalizedText>
                  <LocalizedText style={styles.cardSubtitle}>Profil nishonlari, ramkalar va 3D effektlar</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={19} color={C.muted} />
              </Pressable>,
              styles.walletFeatureCard,
            )}
            {renderCard(
              <Pressable style={styles.row} onPress={onPremiumPress}>
                <View style={styles.iconTile}><Ionicons name="diamond-outline" size={21} color={C.purple} /></View>
                <View style={styles.rowBody}>
                  <LocalizedText style={styles.cardTitle}>Premium</LocalizedText>
                  <LocalizedText style={styles.cardSubtitle}>Maxsus imkoniyatlar va tariflar</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={19} color={C.muted} />
              </Pressable>,
              styles.walletFeatureCard,
            )}
            {renderCard(
              <View style={styles.bioRow}>
                <View style={styles.bioAccent} />
                <View style={styles.rowBody}>
                  <LocalizedText style={styles.cardTitle}>Bio</LocalizedText>
                  <LocalizedText style={styles.bioText}>{user.bio?.trim() || 'Tarjimai hol hali kiritilmagan'}</LocalizedText>
                </View>
              </View>,
            )}
            <View style={styles.sectionHeader}>
              <LocalizedText style={styles.sectionTitle}>Hamjamiyat</LocalizedText>
              <Pressable onPress={() => onUserPress?.('discover')}><LocalizedText style={styles.linkText}>Barchasi <Ionicons name="chevron-forward" size={11} /></LocalizedText></Pressable>
            </View>
            {renderCard(
              <View style={styles.friendsHeader}>
                <View style={styles.avatarStack}>
                  {suggestions.slice(0, 5).map((person, index) => (
                    <Pressable key={person.id} onPress={() => onUserPress?.(person.username)} style={[styles.friendAvatarWrap, { marginLeft: index === 0 ? 0 : -12, zIndex: 5 - index }]}>
                      {person.avatarUrl ? <Image source={{ uri: person.avatarUrl }} style={styles.friendAvatar} /> : <View style={styles.friendFallback}><LocalizedText style={styles.friendInitial}>{person.displayName.slice(0, 1).toUpperCase()}</LocalizedText></View>}
                    </Pressable>
                  ))}
                  {suggestions.length === 0 ? <LocalizedText style={styles.cardSubtitle}>Hozircha do‘stlar tavsiya qilinmagan</LocalizedText> : null}
                </View>
                <Pressable onPress={() => onUserPress?.('discover')} hitSlop={10}><Ionicons name="chevron-forward" size={19} color={C.muted} /></Pressable>
              </View>,
            )}
            <View style={styles.sectionHeader}>
              <LocalizedText style={styles.sectionTitle}>Mening nashrlarim</LocalizedText>
              <LocalizedText style={styles.cardSubtitle}>{myCommunityPosts.length} ta post</LocalizedText>
            </View>
            {myCommunityPosts.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 }}>
                {myCommunityPosts.map((post) => (
                  <View key={post.id} style={{ width: '31.8%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: C.surfaceRaised, borderWidth: 1, borderColor: C.border }}>
                    {post.mediaType?.startsWith('video/') ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 7 }}><Ionicons name="play-circle" size={27} color={C.purple} /><LocalizedText numberOfLines={3} style={{ color: C.text, fontSize: 9, marginTop: 4 }}>{post.content || 'Lavha'}</LocalizedText></View> : post.mediaUrl ? <Image source={{ uri: post.mediaUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <View style={{ flex: 1, padding: 7, justifyContent: 'center' }}><Ionicons name="chatbubble-ellipses-outline" size={17} color={C.purple} /><LocalizedText numberOfLines={4} style={{ color: C.text, fontSize: 10, marginTop: 5 }}>{post.content}</LocalizedText></View>}
                    {post.mediaType?.startsWith('video/') ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Ionicons name="play" size={17} color="#FFFFFF" /></View> : null}
                  </View>
                ))}
              </View>
            ) : <LocalizedText style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>Hozircha nashrlar yo‘q. Lenta orqali birinchi postingizni joylang.</LocalizedText>}
            {suggestions.length > 0 ? (
              <>
                <View style={styles.sectionHeader}><LocalizedText style={styles.sectionTitle}>Tavsiya etilganlar</LocalizedText></View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestions}>
                  {suggestions.map((person) => (
                    <View key={person.id} style={styles.personCard}>
                      <Pressable onPress={() => onUserPress?.(person.username)} style={styles.personIdentity}>
                        {person.avatarUrl ? <Image source={{ uri: person.avatarUrl }} style={styles.personAvatar} /> : <View style={styles.friendFallback}><LocalizedText style={styles.friendInitial}>{person.displayName.slice(0, 1).toUpperCase()}</LocalizedText></View>}
                        <LocalizedText style={styles.personName} numberOfLines={1}>{person.displayName}</LocalizedText>
                        <LocalizedText style={styles.personMeta}>{person.followersCount} kuzatuvchi</LocalizedText>
                      </Pressable>
                      <Pressable style={styles.followButton} disabled={followingUserId === person.id} onPress={async () => {
                        setFollowingUserId(person.id);
                        try {
                          await followUser(person.id);
                          setSuggestions((current) => current.filter((item) => item.id !== person.id));
                          setSocialProfile((current) => current ? { ...current, followingCount: (current.followingCount ?? 0) + 1 } : current);
                        } catch (error) { showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Kuzatib bo‘lmadi'); }
                        finally { setFollowingUserId(null); }
                      }}>
                        <LocalizedText style={styles.followButtonText}>{followingUserId === person.id ? '...' : 'Kuzatish'}</LocalizedText>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        ) : null}

        {activeTab === 'wallet' ? (
          <>
            {renderCard(
              <View style={{ gap: 8 }}>
                <View style={styles.row}>
                  <View style={[styles.iconTile, { backgroundColor: 'rgba(232, 190, 92, 0.14)' }]}>
                    <Ionicons name="wallet" size={22} color="#D9B65B" />
                  </View>
                  <View style={styles.rowBody}>
                    <LocalizedText style={styles.cardTitle}>ZukkoLab Credits</LocalizedText>
                    <LocalizedText style={styles.cardSubtitle}>Joriy balansingiz</LocalizedText>
                  </View>
                </View>
                <NativeText style={{ color: C.gold, fontSize: 29, fontWeight: '900', letterSpacing: -0.7 }}>
                  {Math.max(0, Number(user.zcBalance ?? 0)).toLocaleString('en-US')} ZC
                </NativeText>
              </View>,
            )}
            {renderCard(
              <Pressable style={styles.row} onPress={onTransactionsPress} accessibilityRole="button" accessibilityLabel="Tranzaksiyalar tarixini ochish">
                <View style={styles.iconTile}><Ionicons name="receipt-outline" size={21} color={C.purple} /></View>
                <View style={styles.rowBody}>
                  <LocalizedText style={styles.cardTitle}>Tranzaksiyalar tarixi</LocalizedText>
                  <LocalizedText style={styles.cardSubtitle}>ZC kirimlari va sarflarini alohida ko‘rish</LocalizedText>
                </View>
                <Ionicons name="chevron-forward" size={19} color={C.muted} />
              </Pressable>,
            )}

            <View style={{ marginTop: 8, gap: 10 }}>
              <View style={styles.sectionHeader}>
                <LocalizedText style={styles.sectionTitle}>Sotib olingan mahsulotlar</LocalizedText>
                <LocalizedText style={styles.cardSubtitle}>{shopInventory.length} ta</LocalizedText>
              </View>
              {shopInventoryLoading ? (
                <ActivityIndicator color={C.purple} style={{ marginVertical: 12 }} />
              ) : shopInventory.length === 0 ? (
                <View style={styles.historyEmpty}>
                  <Ionicons name="cube-outline" size={26} color={C.muted} />
                  <LocalizedText style={styles.cardSubtitle}>Inventaringiz hozircha bo‘sh.</LocalizedText>
                </View>
              ) : shopInventory.map((item) => (
                <View key={item.id} style={[styles.row, { padding: 12, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border }]}>
                  <View style={styles.iconTile}>
                    <Ionicons name={item.kind === 'badge' ? 'ribbon-outline' : item.kind === 'frame' ? 'sparkles-outline' : 'person-circle-outline'} size={20} color={C.purple} />
                  </View>
                  <View style={styles.rowBody}>
                    <LocalizedText style={styles.cardTitle}>{shopProductNames[item.itemId] ?? item.itemId}</LocalizedText>
                    <LocalizedText style={styles.cardSubtitle}>{item.price.toLocaleString('en-US')} ZC · {new Date(item.purchasedAt).toLocaleDateString()}</LocalizedText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Mahsulotni inventardan o‘chirish"
                    disabled={deletingShopItemId === item.itemId}
                    onPress={() => confirmDeleteShopItem(item)}
                    style={{ padding: 9, borderRadius: 11, backgroundColor: 'rgba(224, 75, 91, 0.12)' }}
                  >
                    {deletingShopItemId === item.itemId ? <ActivityIndicator size="small" color="#E45D6D" /> : <Ionicons name="trash-outline" size={18} color="#E45D6D" />}
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {activeTab === 'board' ? (
          <>
            <View style={styles.sectionHeader}><LocalizedText style={styles.sectionTitle}>Natijalar</LocalizedText></View>
            <View style={styles.statsRow}>
              {[
                { icon: 'flash-outline' as const, value: user.xp ?? 0, label: 'Jami XP' },
                { icon: 'trophy-outline' as const, value: user.level ?? 1, label: 'Daraja' },
                { icon: 'medal-outline' as const, value: rankPoints, label: 'Reyting RP' },
              ].map((item) => renderCard(
                <View style={styles.statContent}>
                  <Ionicons name={item.icon} size={19} color={C.purple} />
                  <LocalizedText style={styles.statNumber}>{item.value}</LocalizedText>
                  <LocalizedText style={styles.cardSubtitle}>{item.label}</LocalizedText>
                </View>,
                styles.statCard,
                item.label,
              ))}
            </View>
            {renderCard(
              <>
                <View style={styles.row}>
                  <View style={styles.iconTile}><Ionicons name="medal-outline" size={21} color={rankInfo.color} /></View>
                  <View style={styles.rowBody}><LocalizedText style={styles.cardTitle}>{rankInfo.name} ligasi</LocalizedText><LocalizedText style={styles.cardSubtitle}>Battle reytingi</LocalizedText></View>
                  <LocalizedText style={[styles.rankPoints, { color: rankInfo.color }]}>{rankPoints} RP</LocalizedText>
                </View>
                <View style={styles.progressTrack}><View style={[styles.progressFill, { width: rankProgress + '%' }]} /></View>
                <LocalizedText style={styles.cardSubtitle}>{nextRank ? (nextRank.min - rankPoints) + ' RP dan keyingi liga' : 'Eng yuqori liga'}</LocalizedText>
              </>,
            )}
          </>
        ) : null}

        {activeTab === 'activity' ? (
          <>
            <View style={styles.sectionHeader}>
              <LocalizedText style={styles.sectionTitle}>Testlar tarixi</LocalizedText>
              <LocalizedText style={styles.cardSubtitle}>{learningHistory.length} ta urinish</LocalizedText>
            </View>
            {historyLoading ? (
              <ActivityIndicator color={C.purple} style={{ marginVertical: 18 }} />
            ) : learningHistory.length === 0 ? (
              <View style={styles.historyEmpty}>
                <Ionicons name="document-text-outline" size={28} color={C.muted} />
                <LocalizedText style={styles.cardSubtitle}>Hozircha saqlangan test tarixi yo‘q.</LocalizedText>
              </View>
            ) : learningHistory.map((attempt) => {
              const detail = historyDetails[attempt.id];
              return (
              <View key={attempt.id} style={styles.historyCard}>
                <Pressable style={styles.historyHeader} onPress={() => void toggleHistoryAttempt(attempt.id)}>
                  <View style={styles.historyIcon}><Ionicons name="document-text-outline" size={19} color={C.purple} /></View>
                  <View style={styles.rowBody}>
                    <LocalizedText style={styles.cardTitle} numberOfLines={1}>{attempt.subjectName} · {attempt.topicName}</LocalizedText>
                    <LocalizedText style={styles.cardSubtitle}>{new Date(attempt.completedAt).toLocaleString()} · {attempt.totalQuestions} ta savol</LocalizedText>
                  </View>
                  <View style={styles.historyScore}>
                    <LocalizedText style={styles.historyPercent}>{Math.round(Number(attempt.accuracy))}%</LocalizedText>
                    <LocalizedText style={styles.cardSubtitle}>{attempt.correctAnswers}/{attempt.totalQuestions}</LocalizedText>
                  </View>
                  <Ionicons name={expandedAttemptId === attempt.id ? 'chevron-up' : 'chevron-down'} size={17} color={C.muted} />
                </Pressable>
                {expandedAttemptId === attempt.id ? (
                  <View style={styles.historyReview}>
                    <LocalizedText style={styles.historyReviewTitle}>Savollar tahlili</LocalizedText>
                    {loadingHistoryDetailId === attempt.id ? <ActivityIndicator color={C.purple} /> : detail?.review?.length ? detail.review.map((item, index) => (
                      <View key={item.id} style={styles.historyQuestion}>
                        <LocalizedText style={styles.historyQuestionTitle}>{index + 1}. {item.question}</LocalizedText>
                        <LocalizedText style={styles.cardSubtitle}>Sizning javobingiz: {item.options[item.selectedAnswer] ?? '—'}</LocalizedText>
                        <LocalizedText style={[styles.cardSubtitle, { color: item.isCorrect ? '#35C995' : '#E47786', fontWeight: '800' }]}>To‘g‘ri javob: {item.options[item.correctAnswer] ?? '—'}</LocalizedText>
                        {!!item.explanation && <LocalizedText style={styles.cardSubtitle}>{item.explanation}</LocalizedText>}
                        {!!item.aiExplanation && (
                          <View style={styles.historyAiBox}>
                            <LocalizedText style={styles.historyAiTitle}>AI Ustoz tahlili</LocalizedText>
                            <LocalizedText style={styles.cardSubtitle}>{item.aiExplanation}</LocalizedText>
                          </View>
                        )}
                      </View>
                    )) : (
                      <LocalizedText style={styles.cardSubtitle}>Bu test natijasi eski formatda saqlangan. Batafsil savollar tahlili mavjud emas.</LocalizedText>
                    )}
                  </View>
                ) : null}
              </View>
              );
            })}
            <View style={styles.sectionHeader}><LocalizedText style={styles.sectionTitle}>Erishilgan yutuqlar</LocalizedText></View>
            <View style={styles.achievementList}>
              {getProfileAchievements(user.xp ?? 0, user.level ?? 1, rankPoints).map((achievement) => (
                <View key={achievement.id} style={[styles.achievement, !achievement.unlocked && styles.achievementLocked]}>
                  <Ionicons name={achievement.icon} size={21} color={achievement.unlocked ? C.purple : C.subtle} />
                  <View style={styles.rowBody}><LocalizedText style={styles.cardTitle}>{achievement.title}</LocalizedText><LocalizedText style={styles.cardSubtitle}>{achievement.description}</LocalizedText></View>
                  <Ionicons name={achievement.unlocked ? 'checkmark-circle' : 'lock-closed'} size={17} color={achievement.unlocked ? C.purple : C.subtle} />
                </View>
              ))}
            </View>
          </>
        ) : null}

        {activeTab === 'missions' ? (
          <>
            <View style={styles.sectionHeader}>
              <View style={styles.rowBody}>
                <LocalizedText style={styles.sectionTitle}>Kunlik vazifalar</LocalizedText>
                <LocalizedText style={styles.cardSubtitle}>Har kuni Toshkent vaqti bilan yangilanadi. Vazifalarni bajaring va ZC oling.</LocalizedText>
              </View>
              <LocalizedText style={styles.linkText}>ZC</LocalizedText>
            </View>
            {dailyTasksLoading ? <ActivityIndicator color={C.purple} style={{ marginVertical: 24 }} /> : dailyTasks.map((task) => (
              renderCard(
                <View style={{ gap: 10 }}>
                  <View style={styles.row}>
                    <View style={styles.iconTile}><Ionicons name="trophy-outline" size={21} color={C.purple} /></View>
                    <View style={styles.rowBody}>
                      <LocalizedText style={styles.cardTitle}>{task.title}</LocalizedText>
                      <LocalizedText style={styles.cardSubtitle}>{task.description}</LocalizedText>
                    </View>
                    <NativeText style={{ color: C.gold, fontWeight: '900' }}>+{task.reward} ZC</NativeText>
                  </View>
                  <View style={{ height: 7, borderRadius: 6, backgroundColor: C.surfaceRaised, overflow: 'hidden' }}>
                    <View style={{ height: 7, width: `${Math.min(100, (task.progress / task.target) * 100)}%`, borderRadius: 6, backgroundColor: '#65C99A' }} />
                  </View>
                  <View style={[styles.row, { minHeight: 34 }]}>
                    <LocalizedText style={styles.cardSubtitle}>{task.progress}/{task.target} bajarildi</LocalizedText>
                    <Pressable style={[styles.followButton, (!task.completed || task.claimed || claimingTaskId !== null) && { opacity: 0.5 }]} disabled={!task.completed || task.claimed || claimingTaskId !== null} onPress={() => void claimTaskReward(task)}>
                      {claimingTaskId === task.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <LocalizedText style={styles.followButtonText}>{task.claimed ? 'Olingan' : task.completed ? 'Mukofotni olish' : 'Davom eting'}</LocalizedText>}
                    </Pressable>
                  </View>
                </View>,
                undefined,
                task.id,
              )
            ))}
            {!dailyTasksLoading && dailyTasks.length === 0 ? renderCard(<LocalizedText style={styles.cardSubtitle}>Hozircha kunlik vazifalar mavjud emas.</LocalizedText>) : null}
            <LocalizedText style={[styles.cardSubtitle, { marginTop: 8 }]}>Eslatma: ZC — ilova ichidagi virtual ball. Uni hozircha naqd pulga yechib bo‘lmaydi.</LocalizedText>
          </>
        ) : null}



        <Pressable style={styles.logoutButton} onPress={() => showLocalizedAlert('Hisobdan chiqish', 'Haqiqatan ham chiqmoqchimisiz?', [
          { text: 'Bekor qilish', style: 'cancel' },
          { text: 'Chiqish', style: 'destructive', onPress: () => { void logout(); } },
        ])}>
          <Ionicons name="log-out-outline" size={18} color="#E28C9B" />
          <LocalizedText style={styles.logoutText}>Hisobdan chiqish</LocalizedText>
        </Pressable>
      </Animated.ScrollView>
      <LinearGradient pointerEvents="none" colors={['transparent', isDark ? '#080D1A' : '#EDF4FF']} style={[styles.bottomDockBackdrop, { height: 104 + Math.max(insets.bottom, 8) }]} />

      <Modal visible={avatarPickerVisible} transparent animationType="slide" onRequestClose={() => setAvatarPickerVisible(false)}>
        <View style={styles.modalBackground}>
          <View style={[styles.modalCard, styles.avatarModalCard]}>
            <View style={styles.modalHeader}>
              <View style={styles.avatarModalHeading}>
                <LocalizedText style={styles.modalTitle}>Avatar tanlash</LocalizedText>
                <LocalizedText style={styles.avatarModalSubtitle}>O‘zingizga mos uslubni tanlang</LocalizedText>
              </View>
              <Pressable onPress={() => setAvatarPickerVisible(false)} hitSlop={12}><Ionicons name="close" size={22} color={C.text} /></Pressable>
            </View>
            <Pressable style={styles.galleryButton} onPress={() => void chooseFromGallery()} disabled={avatarSaving}>
              <Ionicons name="images-outline" size={21} color="#FFFFFF" />
              <View style={styles.galleryButtonText}>
                <LocalizedText style={styles.galleryButtonTitle}>Galereyadan rasm tanlash</LocalizedText>
                <LocalizedText style={styles.galleryButtonHint}>O‘zingizning rasmingizni yuklang</LocalizedText>
              </View>
              <Ionicons name="chevron-forward" size={19} color="#FFFFFF" />
            </Pressable>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatarCategories}>
              {AVATAR_CATEGORIES.map((category) => (
                <Pressable key={category.id} onPress={() => setAvatarCategory(category.id)} style={[styles.avatarCategoryChip, avatarCategory === category.id && styles.avatarCategoryChipActive]}>
                  <LocalizedText style={[styles.avatarCategoryText, avatarCategory === category.id && styles.avatarCategoryTextActive]}>{category.label}</LocalizedText>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView style={styles.avatarGridScroll} contentContainerStyle={styles.avatarGrid} showsVerticalScrollIndicator={false}>
              {AVATAR_CATEGORIES.find((item) => item.id === avatarCategory)!.seeds.map((seed) => {
                const uri = getAvatarUrl(AVATAR_CATEGORIES.find((item) => item.id === avatarCategory)!.style, seed);
                return (
                  <Pressable key={seed} style={styles.avatarOption} disabled={avatarSaving} onPress={() => void applyAvatar(uri)}>
                    <Image source={{ uri }} style={styles.avatarOptionImage} />
                    <LocalizedText style={styles.avatarOptionName}>{seed}</LocalizedText>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable style={styles.removeAvatarButton} disabled={avatarSaving || !user.avatarUrl} onPress={() => void applyAvatar(null)}>
              <Ionicons name="person-remove-outline" size={17} color={C.muted} />
              <LocalizedText style={styles.removeAvatarText}>Standart avatarni ishlatish</LocalizedText>
            </Pressable>
            {avatarSaving ? <ActivityIndicator color={C.purple} style={{ marginTop: 10 }} /> : null}
          </View>
        </View>
      </Modal>

    </View>
  );
}

function makeStyles(C: { background: string; surface: string; surfaceRaised: string; border: string; purple: string; purpleSoft: string; tabActive: string; gold: string; text: string; muted: string; subtle: string }) {
  return StyleSheet.create({
    screen: { flex: 1, width: '100%', alignSelf: 'stretch', backgroundColor: C.background, position: 'relative', margin: 0, padding: 0 },
    container: { flex: 1, width: '100%', backgroundColor: 'transparent', margin: 0, padding: 0 },
    content: { width: '100%', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 104 },
    bottomDockBackdrop: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 112, zIndex: 8 },
    atmosphereClip: { position: 'absolute', top: 0, left: 0, right: 0, height: 252, overflow: 'hidden', zIndex: 0 },
    loading: { flex: 1, backgroundColor: 'transparent', justifyContent: 'center', alignItems: 'center' },
    header: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    headerButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
    identity: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 0, paddingTop: 8, paddingBottom: 8, marginBottom: 0, minHeight: 136 },
    avatarColumn: { width: 128, height: 128, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
    avatarStage: { width: 128, height: 128, alignItems: 'center', justifyContent: 'center', position: 'relative' },
    avatarEffectStage: { width: 128, height: 128, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    identityInfo: { flex: 1, minWidth: 0, minHeight: 128, justifyContent: 'center', alignItems: 'flex-start', gap: 4, paddingVertical: 0 },
    avatarWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', borderRadius: 48 },
    avatarWrapLaurel: { width: 96, height: 96 },
    avatarFrame: { width: 96, height: 96, borderRadius: 48, padding: 3, backgroundColor: C.purple, borderWidth: 2, borderColor: '#8B68E5' },
    frameAurora: { backgroundColor: '#8B72E8' },
    frameRoyal: { backgroundColor: '#D7A93F' },
    frameOcean: { backgroundColor: '#4D9FC8' },
    frameNeon3d: { backgroundColor: '#7C3AED', borderColor: '#D8B4FE', borderWidth: 5, shadowColor: '#A855F7', shadowOpacity: 0.95, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 14 },
    frameInferno3d: { backgroundColor: '#EA580C', borderColor: '#FDBA74', borderWidth: 5, shadowColor: '#F97316', shadowOpacity: 0.95, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 14 },
    frameFrost3d: { backgroundColor: '#0284C7', borderColor: '#BAE6FD', borderWidth: 5, shadowColor: '#38BDF8', shadowOpacity: 0.95, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 14 },
    frameGalaxy3d: { backgroundColor: '#4338CA', borderColor: '#C4B5FD', borderWidth: 5, shadowColor: '#818CF8', shadowOpacity: 0.95, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 16 },
    shopHero: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 17, borderRadius: 25, backgroundColor: C.surfaceRaised, borderWidth: 1, borderColor: C.border, marginBottom: 13 },
    shopHeroIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: C.purple },
    shopHeroTitle: { color: C.text, fontSize: 15, fontWeight: '900', letterSpacing: 1 },
    shopBalance: { alignItems: 'flex-end' },
    shopBalanceValue: { color: C.gold, fontSize: 19, fontWeight: '900' },
    shopBalanceLabel: { color: C.muted, fontSize: 10, fontWeight: '800' },
    shopFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 13 },
    shopFilter: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    shopFilterActive: { backgroundColor: C.purple, borderColor: C.purple },
    shopFilterText: { color: C.muted, fontSize: 11, fontWeight: '700' },
    shopFilterTextActive: { color: '#FFFFFF' },
    shopGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 11 },
    shopProduct: { width: '48.5%', minHeight: 205, padding: 13, borderRadius: 25, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    shopProductPreview: { height: 84, alignItems: 'center', justifyContent: 'center', marginBottom: 7, position: 'relative' },
    shopAvatarPreview: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: C.purple, backgroundColor: C.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
    shop3dPill: { position: 'absolute', top: 0, right: 3, backgroundColor: '#8B5CF6', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8 },
    shop3dText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
    shopProductName: { color: C.text, fontSize: 13, fontWeight: '800' },
    shopProductDescription: { color: C.muted, fontSize: 10, lineHeight: 14, minHeight: 29, marginTop: 3 },
    shopProductBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginTop: 9 },
    shopPrice: { color: C.gold, fontSize: 11, fontWeight: '900', flexShrink: 1 },
    shopBuyButton: { backgroundColor: C.purple, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minWidth: 62, alignItems: 'center' },
    shopEquippedButton: { backgroundColor: C.surfaceRaised },
    shopBuyText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
    avatar: { width: '100%', height: '100%', borderRadius: 45 },
    avatarFallback: { flex: 1, borderRadius: 45, backgroundColor: C.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
    avatarInitials: { color: C.text, fontSize: 34, fontWeight: '800' },
    cameraButton: { position: 'absolute', right: 16, bottom: 16, width: 34, height: 34, borderRadius: 17, backgroundColor: '#B9DFFF', borderWidth: 3, borderColor: C.background, alignItems: 'center', justifyContent: 'center', zIndex: 6 },
    decoration: { position: 'absolute', top: 8, left: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: C.surfaceRaised, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', zIndex: 4 },
    nameRow: { flexDirection: 'row', alignItems: 'center', width: '100%', minWidth: 0, gap: 8 },
    displayName: { color: C.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.35, flex: 1, flexShrink: 1, minWidth: 0 },
    rankBadge: { width: 24, height: 24, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    levelRow: { height: 20, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
    handleRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 6, minWidth: 0, height: 20, marginTop: 0 },
    handleAction: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 },
    handle: { color: C.text, fontSize: 11, lineHeight: 16, flexShrink: 1, minWidth: 0 },
    levelPill: { minHeight: 20, paddingHorizontal: 7, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceRaised },
    levelText: { color: C.text, fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
    socialStatsRow: { width: '100%', flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 8, marginTop: 0, marginBottom: 12, paddingHorizontal: 4 },
    socialStat: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 8 },
    socialStatNumber: { color: C.text, fontSize: 16, fontWeight: '900', lineHeight: 19 },
    socialStatLabel: { color: C.text, fontSize: 10, fontWeight: '700', lineHeight: 14, textAlign: 'center', includeFontPadding: false },
    badges: { height: 32, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
    badgeSlot: { width: 24, height: 24, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    badgeOverflow: { minWidth: 28, height: 24, paddingHorizontal: 5, borderRadius: 8, backgroundColor: C.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
    badgeOverflowText: { color: C.text, fontSize: 10, fontWeight: '900' },
    editButton: { width: '100%', minHeight: 52, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#B9DFFF', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 },
    editButtonText: { color: '#10233B', fontSize: 14, fontWeight: '800', flexShrink: 0 },
    tabs: { width: '100%', minHeight: 56, flexDirection: 'row', alignItems: 'center', padding: 5, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, marginBottom: 16, zIndex: 10, elevation: 5, overflow: 'hidden' },
    tabScroll: { flex: 1, minWidth: 0, alignSelf: 'stretch' },
    tabList: { flexGrow: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 30 },
    tabsRightFade: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 22 },
    tab: { minWidth: 82, minHeight: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 12 },
    tabActive: { backgroundColor: C.tabActive, },
    tabText: { color: C.text, fontSize: 11, fontWeight: '700' },
    tabTextActive: { color: '#FFFFFF', fontWeight: '900' },
    tabUnderline: { height: 0, width: 0 },
    card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 15, marginBottom: 8 },
    premiumCard: { borderColor: C.border },
    walletFeatureCard: { minHeight: 82, justifyContent: 'center', borderRadius: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
    iconTile: { width: 42, height: 42, borderRadius: 13, backgroundColor: 'rgba(59,145,245,0.14)', alignItems: 'center', justifyContent: 'center' },
    rowBody: { flex: 1, minWidth: 0 },
    cardTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
    cardSubtitle: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
    bioRow: { flexDirection: 'row', gap: 12, minHeight: 49 },
    bioAccent: { width: 3, borderRadius: 3, backgroundColor: C.purple },
    bioText: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 13, marginBottom: 10 },
    sectionTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
    linkText: { color: C.purple, fontSize: 11, fontWeight: '700' },
    friendsHeader: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    avatarStack: { flexDirection: 'row', alignItems: 'center', minHeight: 38 },
    friendAvatarWrap: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: C.surface },
    friendAvatar: { width: 34, height: 34, borderRadius: 17 },
    friendFallback: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.purpleSoft, alignItems: 'center', justifyContent: 'center' },
    friendInitial: { color: C.text, fontSize: 13, fontWeight: '800' },
    memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7, marginBottom: 8, paddingHorizontal: 3 },
    memberText: { color: C.muted, fontSize: 11, flex: 1 },
    memberDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#70C9A5' },
    suggestions: { gap: 10, paddingBottom: 3 },
    personCard: { width: 124, alignItems: 'center', padding: 12, borderRadius: 17, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    personIdentity: { alignItems: 'center', width: '100%' },
    personAvatar: { width: 47, height: 47, borderRadius: 24, marginBottom: 8 },
    personName: { color: C.text, fontSize: 11, fontWeight: '800', maxWidth: '100%' },
    personMeta: { color: C.muted, fontSize: 9, marginTop: 4 },
    followButton: { marginTop: 9, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 10, backgroundColor: C.purpleSoft },
    followButtonText: { color: C.purple, fontSize: 10, fontWeight: '800' },
    statsRow: { flexDirection: 'row', gap: 8, marginBottom: 11 },
    statCard: { flex: 1, paddingHorizontal: 10, paddingVertical: 14, marginBottom: 0 },
    statContent: { alignItems: 'flex-start', gap: 7 },
    statNumber: { color: C.text, fontSize: 20, fontWeight: '800' },
    rankPoints: { fontSize: 13, fontWeight: '800' },
    progressTrack: { height: 6, borderRadius: 4, backgroundColor: C.surfaceRaised, overflow: 'hidden', marginTop: 16, marginBottom: 8 },
    progressFill: { height: 6, borderRadius: 4, backgroundColor: C.purple },
    achievementList: { gap: 9 },
    historyCard: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 17, padding: 13, marginBottom: 9 },
    historyHeader: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 10 },
    historyIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.purpleSoft, alignItems: 'center', justifyContent: 'center' },
    historyScore: { alignItems: 'flex-end', marginRight: 2 },
    historyPercent: { color: C.purple, fontSize: 15, fontWeight: '900' },
    historyReview: { borderTopWidth: 1, borderTopColor: C.border, marginTop: 10, paddingTop: 12, gap: 10 },
    historyReviewTitle: { color: C.text, fontSize: 14, fontWeight: '900' },
    historyQuestion: { padding: 12, borderRadius: 13, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, gap: 6 },
    historyQuestionTitle: { color: C.text, fontSize: 13, fontWeight: '800', lineHeight: 19 },
    historyAiBox: { padding: 10, borderRadius: 11, backgroundColor: C.purpleSoft, gap: 5 },
    historyAiTitle: { color: C.purple, fontSize: 11, fontWeight: '900' },
    historyEmpty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 22, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    achievement: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    achievementLocked: { opacity: 0.55 },
    logoutButton: { minHeight: 47, borderRadius: 15, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 17 },
    logoutText: { color: '#E28C9B', fontSize: 12, fontWeight: '700' },
    modalBackground: { flex: 1, backgroundColor: 'rgba(5,3,12,0.78)', justifyContent: 'center', padding: 18 },
    modalCard: { backgroundColor: C.surface, borderRadius: 22, borderWidth: 1, borderColor: C.border, padding: 20 },
    modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    modalTitle: { color: C.text, fontSize: 18, fontWeight: '800', flex: 1, paddingRight: 12 },
    inputLabel: { color: C.muted, fontSize: 12, fontWeight: '700', marginTop: 13, marginBottom: 7 },
    input: { minHeight: 46, borderRadius: 13, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 13, fontSize: 14 },
    bioInput: { height: 82, textAlignVertical: 'top', paddingTop: 12 },
    saveButton: { minHeight: 48, backgroundColor: C.purple, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
    disabled: { opacity: 0.65 },
    saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    avatarModalCard: { maxHeight: '88%', paddingBottom: 14 },
    avatarModalHeading: { flex: 1, gap: 3 },
    avatarModalSubtitle: { color: C.muted, fontSize: 11 },
    galleryButton: { minHeight: 66, borderRadius: 15, backgroundColor: C.purple, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, marginTop: 12 },
    galleryButtonText: { flex: 1, gap: 3 },
    galleryButtonTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    galleryButtonHint: { color: 'rgba(255,255,255,0.76)', fontSize: 10 },
    avatarCategories: { gap: 8, paddingVertical: 14 },
    avatarCategoryChip: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: C.border, backgroundColor: C.background },
    avatarCategoryChipActive: { borderColor: C.purple, backgroundColor: C.purpleSoft },
    avatarCategoryText: { color: C.muted, fontSize: 11, fontWeight: '700' },
    avatarCategoryTextActive: { color: C.purple },
    avatarGridScroll: { flexGrow: 0, minHeight: 180 },
    avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 8 },
    avatarOption: { width: '23%', alignItems: 'center', paddingVertical: 8, marginBottom: 7, borderRadius: 13, backgroundColor: C.background, borderWidth: 1, borderColor: C.border },
    avatarOptionImage: { width: 62, height: 62, borderRadius: 31, backgroundColor: C.surfaceRaised },
    avatarOptionName: { color: C.muted, fontSize: 9, marginTop: 5, fontWeight: '700' },
    removeAvatarButton: { minHeight: 42, borderRadius: 12, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 9 },
    removeAvatarText: { color: C.muted, fontSize: 11, fontWeight: '700' },
    cosmeticOption: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: C.border, backgroundColor: C.background, marginTop: 8 },
    cosmeticSelected: { borderColor: C.purple, backgroundColor: C.purpleSoft },
  });
}