import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText } from '../i18n/LocalizedText';
import ProfileEffect from '../components/ProfileEffect';
import { useTheme } from '../theme/ThemeContext';
import { getCommunityTokens } from '../theme/communityTokens';
import { followUser, getPublicUserProfile, getUserFollowers, getUserFollowing, unfollowUser, type PublicUser } from '../services/userService';
import { getProfileAchievements } from '../utils/profileAchievements';

interface Props { username: string; onBack: () => void; onMessagePress: (userId: string) => void; }
type ConnectionTab = 'followers' | 'following';
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const formatCount = (value: number | null | undefined) => {
  const count = Math.max(0, Number(value) || 0);
  if (count >= 1_000_000) return (count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace('.', ',') + 'M';
  if (count >= 1_000) return (count / 1_000).toFixed(count >= 10_000 ? 0 : 1).replace('.', ',') + 'K';
  return new Intl.NumberFormat('uz-UZ').format(count);
};
const makeInitials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toLocaleUpperCase();
const avatarGradientIndex = (id: string, count: number) => {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return Math.abs(hash) % count;
};

export default function PublicProfileScreen({ username, onBack, onMessagePress }: Props) {
  const { mode, isLiquidGlass } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const palette = useMemo(() => getCommunityTokens(mode, isLiquidGlass).publicProfile, [mode, isLiquidGlass]);
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: (event) => { scrollY.value = event.contentOffset.y; } });
  const compactStyle = useAnimatedStyle(() => {
    const opacity = interpolate(scrollY.value, [palette.motion.collapseStart, palette.motion.collapseEnd], [0, 1], Extrapolation.CLAMP);
    return { opacity, transform: [{ translateY: (1 - opacity) * palette.motion.headerOffset }] };
  });
  const messageScale = useSharedValue(1);
  const followScale = useSharedValue(1);
  const messagePressStyle = useAnimatedStyle(() => ({ transform: [{ scale: messageScale.value }] }));
  const followPressStyle = useAnimatedStyle(() => ({ transform: [{ scale: followScale.value }] }));
  const heroStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(scrollY.value, [0, palette.motion.parallaxEnd], [0, -palette.motion.parallaxOffset], Extrapolation.CLAMP) }],
  }));

  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);
  const [connectionTab, setConnectionTab] = useState<ConnectionTab | null>(null);
  const [connections, setConnections] = useState<PublicUser[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true); setLoadError(false);
    try { setProfile(await getPublicUserProfile(username)); }
    catch { setProfile(null); setLoadError(true); }
    finally { setLoading(false); }
  }, [username]);

  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError(false);
    getPublicUserProfile(username)
      .then((data) => { if (active) setProfile(data); })
      .catch(() => { if (active) { setProfile(null); setLoadError(true); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [username]);

  useEffect(() => {
    if (!connectionTab || !profile) return;
    let active = true;
    setConnectionsLoading(true);
    const request = connectionTab === 'followers' ? getUserFollowers(profile.id) : getUserFollowing(profile.id);
    request.then((rows) => { if (active) setConnections(rows); })
      .catch(() => { if (active) setConnections([]); })
      .finally(() => { if (active) setConnectionsLoading(false); });
    return () => { active = false; };
  }, [connectionTab, profile?.id]);

  const performFollow = useCallback(async () => {
    if (!profile || busy) return;
    setBusy(true); setConfirmUnfollow(false);
    try {
      const result = profile.isFollowing ? await unfollowUser(profile.id) : await followUser(profile.id);
      setProfile({ ...profile, isFollowing: result.following, followersCount: result.followersCount });
    } catch {
      // Keep the current relationship state; raw server errors are not exposed.
    } finally { setBusy(false); }
  }, [busy, profile]);

  const achievements = useMemo(
    () => getProfileAchievements(profile?.xp ?? 0, profile?.level ?? 1, profile?.rankPoints ?? 0).filter((item) => item.unlocked),
    [profile?.xp, profile?.level, profile?.rankPoints],
  );
  const initials = profile ? makeInitials(profile.displayName) : '';
  const gradients = palette.colors.avatarGradients;
  const avatarGradient = gradients[profile ? avatarGradientIndex(profile.id, gradients.length) : 0];

  if (loading) return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LinearGradient colors={palette.colors.screenGradient} style={StyleSheet.absoluteFill} />
      <View style={[styles.navigationBar, { paddingHorizontal: palette.spacing.screen }]}>
        <View style={styles.backButton}><Ionicons name="chevron-back" size={21} color={palette.colors.textPrimary} /></View>
      </View>
      <ProfileSkeleton styles={styles} />
    </View>
  );

  if (!profile) return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LinearGradient colors={palette.colors.screenGradient} style={StyleSheet.absoluteFill} />
      <View style={[styles.navigationBar, { paddingHorizontal: palette.spacing.screen }]}>
        <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Orqaga">
          <Ionicons name="chevron-back" size={21} color={palette.colors.textPrimary} />
        </Pressable>
      </View>
      <View style={styles.failureState}>
        <View style={styles.failureIcon}><Ionicons name="person-outline" size={29} color={palette.colors.textTertiary} /></View>
        <LocalizedText style={styles.failureTitle}>{loadError ? 'Profil yuklanmadi' : 'Foydalanuvchi topilmadi'}</LocalizedText>
        <LocalizedText style={styles.failureBody}>{loadError ? 'Ulanishda muammo yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.' : 'Bu profil mavjud emas yoki o‘chirilgan.'}</LocalizedText>
        {loadError ? <Pressable onPress={() => void loadProfile()} style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Qayta urinib ko‘rish">
          <Ionicons name="refresh-outline" size={18} color={palette.colors.primary} />
          <LocalizedText style={styles.retryText}>Qayta urinib ko‘rish</LocalizedText>
        </Pressable> : null}
      </View>
    </View>
  );

  const rankName = (profile.rankTier || 'Bronze') + ' ligasi';
  const showActions = !profile.isSelf;
  const showLongBio = (profile.bio?.length ?? 0) > 110;
  const statWidth = (Math.min(width, 520) - palette.spacing.screen * 2 - palette.spacing.sm * 2) / 3;

  return (
    <View style={styles.screen}>
      <LinearGradient colors={palette.colors.screenGradient} locations={[0, 0.56, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Animated.View style={[styles.compactBar, { paddingTop: insets.top, paddingHorizontal: palette.spacing.screen }, compactStyle]}>
        <BlurView intensity={22} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.compactIdentity}>
          {profile.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.compactAvatar} /> :
            <LinearGradient colors={avatarGradient} style={styles.compactAvatar}><LocalizedText style={styles.compactInitials}>{initials || '?'}</LocalizedText></LinearGradient>}
          <View style={styles.compactCopy}>
            <LocalizedText numberOfLines={1} style={styles.compactName}>{profile.displayName}</LocalizedText>
            <LocalizedText numberOfLines={1} style={styles.compactUsername}>@{profile.username}</LocalizedText>
          </View>
        </View>
      </Animated.View>
      <View style={[styles.navigationBar, { paddingTop: insets.top + palette.spacing.sm, paddingHorizontal: palette.spacing.screen }]}>
        <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Orqaga">
          <Ionicons name="chevron-back" size={21} color={palette.colors.textPrimary} />
        </Pressable>
      </View>

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + palette.spacing['3xl'] + palette.spacing.lg, paddingBottom: insets.bottom + palette.spacing['3xl'] }]}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <Reveal order={0} motion={palette.motion}><Animated.View style={[styles.hero, heroStyle]}>
          <ProfileEffect value={profile.profileFrame} variant="hero" style={styles.avatarEffect}>
            <LinearGradient colors={palette.colors.avatarRingGradient} style={styles.avatarRing}>
              <View style={styles.avatarInner}>
                {profile.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} resizeMode="cover" /> :
                  <LinearGradient colors={avatarGradient} style={styles.avatarFallback}><LocalizedText style={styles.initials}>{initials || '?'}</LocalizedText></LinearGradient>}
              </View>
            </LinearGradient>
            {profile.avatarDecoration ? <View style={styles.avatarDecoration}>
              <Ionicons name={profile.avatarDecoration === 'crown' ? 'ribbon' : profile.avatarDecoration === 'laurel' ? 'leaf' : 'sparkles'} size={14} color={palette.colors.decoration} />
            </View> : null}
          </ProfileEffect>
          <View style={styles.heroCopy}>
            <LocalizedText style={styles.displayName} numberOfLines={2} ellipsizeMode="tail">{profile.displayName}</LocalizedText>
            <LocalizedText style={styles.usernameText} numberOfLines={1} ellipsizeMode="middle">@{profile.username}</LocalizedText>
            <View style={styles.rankPill}>
              <Ionicons name="medal" size={14} color={palette.colors.bronze} />
              <LocalizedText style={styles.rankPillText}>{rankName}</LocalizedText>
            </View>
          </View>
        </Animated.View></Reveal>

        <Reveal order={1} motion={palette.motion}><View style={styles.connectionStats}>
          <Pressable onPress={() => setConnectionTab('followers')} style={styles.connectionStat} accessibilityRole="button" accessibilityLabel={formatCount(profile.followersCount) + ' Kuzatuvchilar'}>
            <LocalizedText style={styles.connectionNumber} numberOfLines={1}>{formatCount(profile.followersCount)}</LocalizedText>
            <LocalizedText style={styles.connectionLabel} numberOfLines={2}>Kuzatuvchilar</LocalizedText>
          </Pressable>
          <View style={styles.connectionDivider} />
          <Pressable onPress={() => setConnectionTab('following')} style={styles.connectionStat} accessibilityRole="button" accessibilityLabel={formatCount(profile.followingCount) + ' Kuzatilayotganlar'}>
            <LocalizedText style={styles.connectionNumber} numberOfLines={1}>{formatCount(profile.followingCount)}</LocalizedText>
            <LocalizedText style={styles.connectionLabel} numberOfLines={2}>Kuzatilayotganlar</LocalizedText>
          </Pressable>
        </View></Reveal>

        {profile.bio ? <Reveal order={2} motion={palette.motion}><View style={styles.bioBlock}>
          <LocalizedText style={styles.bioText} numberOfLines={bioExpanded ? undefined : 3}>{profile.bio}</LocalizedText>
          {showLongBio ? <Pressable onPress={() => setBioExpanded((value) => !value)} style={styles.moreButton} accessibilityRole="button">
            <LocalizedText style={styles.moreText}>{bioExpanded ? 'Kamroq' : 'Ko‘proq'}</LocalizedText>
          </Pressable> : null}
        </View></Reveal> : null}

        {showActions ? <Reveal order={3} motion={palette.motion}><View style={styles.actions}>
          <AnimatedPressable onPress={() => onMessagePress(profile.id)} onPressIn={() => { messageScale.value = withTiming(palette.motion.pressScale, { duration: palette.motion.fast }); }} onPressOut={() => { messageScale.value = withTiming(1, { duration: palette.motion.fast }); }} style={[styles.messageButton, messagePressStyle]} accessibilityRole="button" accessibilityLabel="Xabar yozish">
            <Ionicons name="paper-plane-outline" size={palette.size.statIconGlyph} color={palette.colors.textPrimary} />
            <LocalizedText style={styles.messageButtonText}>Xabar yozish</LocalizedText>
          </AnimatedPressable>
          <AnimatedPressable
            disabled={busy}
            onPress={() => profile.isFollowing ? setConfirmUnfollow(true) : void performFollow()}
            onPressIn={() => { if (!busy) followScale.value = withTiming(palette.motion.pressScale, { duration: palette.motion.fast }); }}
            onPressOut={() => { followScale.value = withTiming(1, { duration: palette.motion.fast }); }}
            style={[styles.followButton, profile.isFollowing && styles.followingButton, followPressStyle]}
            accessibilityRole="button"
            accessibilityLabel={profile.isFollowing ? 'Kuzatuvni bekor qilish' : 'Kuzatish'}
            accessibilityState={{ disabled: busy, selected: Boolean(profile.isFollowing) }}
          >
            {busy ? <ActivityIndicator size="small" color={profile.isFollowing ? palette.colors.textPrimary : palette.colors.onAccent} /> : <>
              <Ionicons name={profile.isFollowing ? 'checkmark-circle' : 'person-add-outline'} size={20} color={profile.isFollowing ? palette.colors.textPrimary : '#FFFFFF'} />
              <LocalizedText style={[styles.followButtonText, profile.isFollowing && styles.followingButtonText]}>{profile.isFollowing ? 'Kuzatilmoqda' : 'Kuzatish'}</LocalizedText>
            </>}
          </AnimatedPressable>
        </View></Reveal> : null}

        <Reveal order={4} motion={palette.motion}><View style={styles.section}>
          <LocalizedText style={styles.sectionTitle}>Natijalar</LocalizedText>
          <View style={styles.resultsRow}>
            <ResultCard icon="flash" value={formatCount(profile.xp)} label="XP" tint={palette.colors.xp} styles={styles} width={statWidth} />
            <ResultCard icon="layers" value={formatCount(profile.level)} label="Daraja" tint={palette.colors.level} styles={styles} width={statWidth} />
            <ResultCard icon="trophy" value={formatCount(profile.rankPoints ?? 0)} label="RP" tint={palette.colors.rp} styles={styles} width={statWidth} />
          </View>
        </View></Reveal>

        <Reveal order={5} motion={palette.motion}><View style={styles.section}>
          <LocalizedText style={styles.sectionTitle}>Liga</LocalizedText>
          <View style={styles.leagueCard}>
            <View style={styles.leagueIcon}><Ionicons name="medal" size={25} color={palette.colors.bronze} /></View>
            <View style={styles.leagueCopy}>
              <LocalizedText style={styles.leagueName}>{rankName}</LocalizedText>
              <LocalizedText style={styles.leagueHint}>ZukkoLab rank</LocalizedText>
            </View>
            <View style={styles.leagueArrow}><Ionicons name="chevron-forward" size={18} color={palette.colors.textTertiary} /></View>
          </View>
        </View></Reveal>

        <Reveal order={6} motion={palette.motion}><View style={styles.section}>
          <LocalizedText style={styles.sectionTitle}>Erishgan yutuqlari</LocalizedText>
          {achievements.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.achievementList}>
            {achievements.map((achievement) => <View key={achievement.id} style={styles.achievementCard}>
              <View style={styles.achievementIcon}><Ionicons name={achievement.icon} size={22} color={palette.colors.bronze} /></View>
              <LocalizedText style={styles.achievementName} numberOfLines={1}>{achievement.title}</LocalizedText>
              <LocalizedText style={styles.achievementDescription} numberOfLines={2}>{achievement.description}</LocalizedText>
            </View>)}
          </ScrollView> : <View style={styles.emptyAchievements}>
            <View style={styles.emptyAchievementIcon}><Ionicons name="ribbon-outline" size={27} color={palette.colors.textTertiary} /></View>
            <LocalizedText style={styles.emptyAchievementText}>Hozircha yutuqlar yo‘q</LocalizedText>
          </View>}
        </View></Reveal>
      </Animated.ScrollView>

      <Modal visible={confirmUnfollow} transparent animationType="fade" onRequestClose={() => setConfirmUnfollow(false)}>
        <View style={styles.confirmBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setConfirmUnfollow(false)} accessibilityRole="button" accessibilityLabel="Yopish" />
          <View style={[styles.confirmCard, { marginBottom: insets.bottom + palette.spacing.sm }]}>
            <View style={styles.confirmIcon}><Ionicons name="person-remove-outline" size={24} color={palette.colors.primary} /></View>
            <LocalizedText style={styles.confirmTitle}>Kuzatuvni bekor qilasizmi?</LocalizedText>
            <LocalizedText style={styles.confirmBody}>Bu foydalanuvchini kuzatishni to‘xtatmoqchimisiz?</LocalizedText>
            <View style={styles.confirmActions}>
              <Pressable onPress={() => setConfirmUnfollow(false)} style={styles.cancelButton} accessibilityRole="button">
                <LocalizedText style={styles.cancelButtonText}>Bekor qilish</LocalizedText>
              </Pressable>
              <Pressable onPress={() => void performFollow()} style={styles.confirmButton} accessibilityRole="button">
                <LocalizedText style={styles.confirmButtonText}>Ha, bekor qilish</LocalizedText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(connectionTab)} transparent animationType="slide" onRequestClose={() => setConnectionTab(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setConnectionTab(null)} accessibilityRole="button" accessibilityLabel="Yopish" />
          <View style={[styles.connectionSheet, { paddingBottom: insets.bottom + palette.spacing.lg }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View style={styles.sheetCopy}>
                <LocalizedText style={styles.sheetTitle}>{connectionTab === 'followers' ? 'Obunachilar' : 'Kuzatilayotganlar'}</LocalizedText>
                <LocalizedText style={styles.sheetSubtitle}>{connectionTab === 'followers' ? 'Bu profilni kuzatayotganlar' : 'Bu profil kuzatayotgan foydalanuvchilar'}</LocalizedText>
              </View>
              <Pressable onPress={() => setConnectionTab(null)} style={styles.sheetClose} accessibilityRole="button" accessibilityLabel="Yopish">
                <Ionicons name="close" size={20} color={palette.colors.textPrimary} />
              </Pressable>
            </View>
            {connectionsLoading ? <View style={styles.connectionLoading}><ActivityIndicator color={palette.colors.primary} /></View> :
              <ScrollView style={styles.connectionList} showsVerticalScrollIndicator={false}>
                {connections.map((person) => {
                  const personInitials = makeInitials(person.displayName);
                  const personGradient = palette.colors.avatarGradients[avatarGradientIndex(person.id, palette.colors.avatarGradients.length)];
                  return <View key={person.id} style={styles.connectionRow}>
                    {person.avatarUrl ? <Image source={{ uri: person.avatarUrl }} style={styles.connectionAvatar} /> :
                      <LinearGradient colors={personGradient} style={styles.connectionAvatar}><LocalizedText style={styles.connectionInitials}>{personInitials || '?'}</LocalizedText></LinearGradient>}
                    <View style={styles.connectionCopy}>
                      <LocalizedText style={styles.connectionName} numberOfLines={1}>{person.displayName}</LocalizedText>
                      <LocalizedText style={styles.connectionHandle} numberOfLines={1}>@{person.username}</LocalizedText>
                      {person.bio ? <LocalizedText style={styles.connectionBio} numberOfLines={1}>{person.bio}</LocalizedText> : null}
                    </View>
                  </View>;
                })}
                {!connections.length ? <View style={styles.connectionEmpty}>
                  <Ionicons name="people-outline" size={28} color={palette.colors.textTertiary} />
                  <LocalizedText style={styles.connectionEmptyText}>Bu ro‘yxat hozircha bo‘sh</LocalizedText>
                </View> : null}
              </ScrollView>}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Reveal({ order, motion, children }: { order: number; motion: ReturnType<typeof getCommunityTokens>['publicProfile']['motion']; children: React.ReactNode }) {
  const progress = useSharedValue(0);
  useEffect(() => { progress.value = withDelay(order * motion.stagger, withTiming(1, { duration: motion.base })); }, [motion, order, progress]);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * motion.entranceOffset }, { scale: order === 0 ? motion.avatarScaleFrom + progress.value * (1 - motion.avatarScaleFrom) : 1 }],
  }));
  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

interface ResultCardProps {
  icon: React.ComponentProps<typeof Ionicons>['name']; value: string; label: string; tint: string;
  styles: ReturnType<typeof makeStyles>; width: number;
}
const ResultCard = React.memo(function ResultCard({ icon, value, label, tint, styles, width }: ResultCardProps) {
  return <View style={[styles.resultCard, { width }]}>
    <View style={[styles.resultIcon, { backgroundColor: tint + '24' }]}><Ionicons name={icon} size={20} color={tint} /></View>
    <LocalizedText style={styles.resultValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>{value}</LocalizedText>
    <LocalizedText style={styles.resultLabel} numberOfLines={1}>{label}</LocalizedText>
  </View>;
});

function ProfileSkeleton({ styles }: { styles: ReturnType<typeof makeStyles> }) {
  const pulse = useSharedValue(0.35);
  useEffect(() => { pulse.value = withRepeat(withTiming(1, { duration: 850 }), -1, true); }, [pulse]);
  const shimmer = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <View style={styles.skeletonContent}>
    <View style={styles.skeletonHero}>
      <Animated.View style={[styles.skeletonAvatar, shimmer]} />
      <View style={styles.skeletonIdentity}>
        <Animated.View style={[styles.skeletonName, shimmer]} />
        <Animated.View style={[styles.skeletonHandle, shimmer]} />
        <Animated.View style={[styles.skeletonChip, shimmer]} />
      </View>
    </View>
    <View style={styles.skeletonStats}><Animated.View style={[styles.skeletonStat, shimmer]} /><Animated.View style={[styles.skeletonStat, shimmer]} /></View>
    <View style={styles.skeletonActions}><Animated.View style={[styles.skeletonButton, shimmer]} /><Animated.View style={[styles.skeletonButton, shimmer]} /></View>
    <Animated.View style={[styles.skeletonSection, shimmer]} />
    <View style={styles.skeletonResults}><Animated.View style={[styles.skeletonResult, shimmer]} /><Animated.View style={[styles.skeletonResult, shimmer]} /><Animated.View style={[styles.skeletonResult, shimmer]} /></View>
    <Animated.View style={[styles.skeletonSection, shimmer]} />
    <Animated.View style={[styles.skeletonLeague, shimmer]} />
    <Animated.View style={[styles.skeletonAchievement, shimmer]} />
  </View>;
}

function makeStyles(palette: ReturnType<typeof getCommunityTokens>['publicProfile']) {
  const { spacing, radius, size, colors, type } = palette;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.screenBase },
    navigationBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5 },
    compactBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 6, minHeight: 58, justifyContent: 'flex-end' },
    compactIdentity: { position: 'absolute', left: spacing.screen + size.back + spacing.md, right: spacing.screen, bottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    compactAvatar: { width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    compactInitials: { color: '#FFFFFF', fontSize: type.xs, fontWeight: '700' },
    compactCopy: { flex: 1, minWidth: 0 },
    compactName: { color: colors.textPrimary, fontSize: type.sm, fontWeight: '700' },
    compactUsername: { color: colors.textSecondary, fontSize: type.xs },
    backButton: { width: size.back, height: size.back, minWidth: 44, minHeight: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.secondarySurface, borderWidth: 1, borderColor: colors.secondaryBorder },
    scroll: { flex: 1 },
    content: { paddingHorizontal: spacing.screen, gap: spacing['2xl'] },
    hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minWidth: 0 },
    avatarEffect: { width: size.avatar + spacing.sm, height: size.avatar + spacing.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    avatarRing: { width: size.avatar, height: size.avatar, borderRadius: radius.pill, padding: size.avatarRing, alignItems: 'center', justifyContent: 'center' },
    avatarInner: { width: '100%', height: '100%', borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.surface },
    avatarImage: { width: '100%', height: '100%', borderRadius: radius.pill },
    avatarFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
    initials: { color: '#FFFFFF', fontSize: type.avatar, fontWeight: '700', letterSpacing: -0.8 },
    avatarDecoration: { position: 'absolute', right: 0, bottom: spacing.xs, width: spacing.xl, height: spacing.xl, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
    heroCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: spacing.xs },
    displayName: { color: colors.textPrimary, fontSize: size.title, lineHeight: 29, fontWeight: '800', letterSpacing: -0.55, flexShrink: 1 },
    usernameText: { color: colors.textSecondary, fontSize: type.sm, lineHeight: 20 },
    rankPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.bronzeSurface, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginTop: spacing.xs },
    rankPillText: { color: colors.bronze, fontSize: type.xs, fontWeight: '700' },
    connectionStats: { flexDirection: 'row', alignItems: 'stretch', minHeight: 62, borderRadius: radius.card, backgroundColor: colors.secondarySurface, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.sm },
    connectionStat: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs },
    connectionNumber: { color: colors.textPrimary, fontSize: type.lg, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
    connectionLabel: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 16, textAlign: 'center' },
    connectionDivider: { width: 1, alignSelf: 'center', height: 32, backgroundColor: colors.divider },
    bioBlock: { gap: spacing.xs, marginTop: -spacing.sm },
    bioText: { color: colors.textSecondary, fontSize: size.body, lineHeight: 21 },
    moreButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    moreText: { color: colors.primary, fontSize: type.xs, lineHeight: 18, fontWeight: '700' },
    actions: { flexDirection: 'row', gap: spacing.sm, marginTop: -spacing.sm },
    messageButton: { flex: 1, minHeight: size.button, borderRadius: radius.pill, backgroundColor: colors.secondarySurface, borderWidth: 1, borderColor: colors.secondaryBorder, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
    messageButtonText: { color: colors.textPrimary, fontSize: type.sm, lineHeight: 20, fontWeight: '600' },
    followButton: { flex: 1, minHeight: size.button, borderRadius: radius.pill, backgroundColor: colors.primaryDeep, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
    followButtonText: { color: '#FFFFFF', fontSize: type.sm, lineHeight: 20, fontWeight: '600' },
    followingButton: { backgroundColor: colors.secondarySurface, borderWidth: 1, borderColor: colors.secondaryBorder },
    followingButtonText: { color: colors.textPrimary },
    section: { gap: spacing.md },
    sectionTitle: { color: colors.textPrimary, fontSize: size.section, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
    resultsRow: { flexDirection: 'row', gap: spacing.sm },
    resultCard: { minWidth: 0, minHeight: 132, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.xs, gap: spacing.sm },
    resultIcon: { width: size.statIcon, height: size.statIcon, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
    resultValue: { color: colors.textPrimary, fontSize: size.statValue, lineHeight: 28, fontWeight: '800', fontVariant: ['tabular-nums'], maxWidth: '100%' },
    resultLabel: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 16, fontWeight: '600' },
    leagueCard: { minHeight: 76, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    leagueIcon: { width: size.rankIcon, height: size.rankIcon, borderRadius: radius.control, backgroundColor: colors.bronzeSurface, alignItems: 'center', justifyContent: 'center' },
    leagueCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
    leagueName: { color: colors.textPrimary, fontSize: type.md, lineHeight: 21, fontWeight: '700' },
    leagueHint: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 17 },
    leagueArrow: { width: spacing.xl, height: spacing.xl, alignItems: 'center', justifyContent: 'center' },
    achievementList: { gap: spacing.sm, paddingBottom: spacing.xs },
    achievementCard: { width: 156, minHeight: 130, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.xs },
    achievementIcon: { width: size.statIcon, height: size.statIcon, borderRadius: radius.control, backgroundColor: colors.bronzeSurface, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
    achievementName: { color: colors.textPrimary, fontSize: type.sm, lineHeight: 18, fontWeight: '700' },
    achievementDescription: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 16 },
    emptyAchievements: { minHeight: 112, borderRadius: radius.card, backgroundColor: colors.emptySurface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg },
    emptyAchievementIcon: { width: spacing['3xl'], height: spacing['3xl'], borderRadius: radius.control, backgroundColor: colors.secondarySurface, alignItems: 'center', justifyContent: 'center' },
    emptyAchievementText: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 18 },
    failureState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing['3xl'], gap: spacing.md },
    failureIcon: { width: 72, height: 72, borderRadius: radius.card, backgroundColor: colors.secondarySurface, alignItems: 'center', justifyContent: 'center' },
    failureTitle: { color: colors.textPrimary, fontSize: type.lg, lineHeight: 26, fontWeight: '800', textAlign: 'center' },
    failureBody: { color: colors.textTertiary, fontSize: type.sm, lineHeight: 20, textAlign: 'center' },
    retryButton: { minHeight: 46, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.secondaryBorder, backgroundColor: colors.secondarySurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.sm },
    retryText: { color: colors.primary, fontSize: type.sm, fontWeight: '700' },
    modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
    modalDismiss: { flex: 1 },
    connectionSheet: { maxHeight: '72%', minHeight: 270, backgroundColor: colors.sheetSurface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.screen, paddingTop: spacing.md },
    sheetHandle: { width: spacing['3xl'], height: spacing.xs, borderRadius: radius.pill, alignSelf: 'center', backgroundColor: colors.textTertiary, opacity: 0.5, marginBottom: spacing.lg },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.md },
    sheetCopy: { flex: 1, minWidth: 0 },
    sheetTitle: { color: colors.textPrimary, fontSize: type.lg, lineHeight: 24, fontWeight: '800' },
    sheetSubtitle: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 17, marginTop: spacing.xs },
    sheetClose: { width: 44, height: 44, borderRadius: radius.control, backgroundColor: colors.secondarySurface, alignItems: 'center', justifyContent: 'center' },
    connectionList: { flexGrow: 0 },
    connectionLoading: { minHeight: 120, alignItems: 'center', justifyContent: 'center' },
    connectionRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    connectionAvatar: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
    connectionInitials: { color: '#FFFFFF', fontSize: type.sm, fontWeight: '700' },
    connectionCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
    connectionName: { color: colors.textPrimary, fontSize: type.sm, lineHeight: 18, fontWeight: '700' },
    connectionHandle: { color: colors.textSecondary, fontSize: type.xs, lineHeight: 16 },
    connectionBio: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 16 },
    connectionEmpty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing['3xl'] },
    connectionEmptyText: { color: colors.textTertiary, fontSize: type.xs, lineHeight: 18 },
    confirmBackdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', padding: spacing.xl, backgroundColor: colors.overlay },
    confirmCard: { width: '100%', maxWidth: 420, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, borderBottomLeftRadius: radius.control, borderBottomRightRadius: radius.control, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, alignItems: 'center', gap: spacing.md },
    confirmIcon: { width: spacing['3xl'], height: spacing['3xl'], borderRadius: radius.control, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
    confirmTitle: { color: colors.textPrimary, fontSize: type.lg, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
    confirmBody: { color: colors.textSecondary, fontSize: type.sm, lineHeight: 20, textAlign: 'center' },
    confirmActions: { flexDirection: 'row', gap: spacing.sm, width: '100%', marginTop: spacing.sm },
    cancelButton: { flex: 1, minHeight: 46, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.secondaryBorder, backgroundColor: colors.secondarySurface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
    cancelButtonText: { color: colors.textSecondary, fontSize: type.xs, fontWeight: '700', textAlign: 'center' },
    confirmButton: { flex: 1, minHeight: 46, borderRadius: radius.pill, backgroundColor: colors.primaryDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
    confirmButtonText: { color: '#FFFFFF', fontSize: type.xs, fontWeight: '700', textAlign: 'center' },
    skeletonContent: { flex: 1, paddingHorizontal: spacing.screen, paddingTop: spacing.xl, gap: spacing['2xl'] },
    skeletonHero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
    skeletonAvatar: { width: size.avatar, height: size.avatar, borderRadius: radius.pill, backgroundColor: colors.shimmerB },
    skeletonIdentity: { flex: 1, gap: spacing.sm },
    skeletonName: { height: 24, width: '84%', borderRadius: radius.control, backgroundColor: colors.shimmerB },
    skeletonHandle: { height: 15, width: '54%', borderRadius: radius.control, backgroundColor: colors.shimmerA },
    skeletonChip: { height: 25, width: '38%', borderRadius: radius.pill, backgroundColor: colors.shimmerA },
    skeletonStats: { flexDirection: 'row', gap: spacing.sm },
    skeletonStat: { flex: 1, height: 62, borderRadius: radius.card, backgroundColor: colors.shimmerA },
    skeletonActions: { flexDirection: 'row', gap: spacing.sm },
    skeletonButton: { flex: 1, height: size.button, borderRadius: radius.pill, backgroundColor: colors.shimmerA },
    skeletonSection: { width: '42%', height: 22, borderRadius: radius.control, backgroundColor: colors.shimmerB },
    skeletonResults: { flexDirection: 'row', gap: spacing.sm },
    skeletonResult: { flex: 1, height: 132, borderRadius: radius.card, backgroundColor: colors.shimmerA },
    skeletonLeague: { height: 76, borderRadius: radius.card, backgroundColor: colors.shimmerA },
    skeletonAchievement: { height: 112, borderRadius: radius.card, backgroundColor: colors.shimmerA },
  });
}
