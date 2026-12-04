import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LocalizedText } from '../i18n/LocalizedText';
import { useTheme } from '../theme/ThemeContext';
import { getCommunityTokens } from '../theme/communityTokens';
import { getNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from '../services/notificationsService';

interface Props { onBack: () => void; onOpenChat: (senderId: string) => void; }
type NotificationRow = { key: string; title: string; body: string; createdAt: string; unread: number; items: AppNotification[]; isDirect: boolean; senderId?: string };
const dateLabel = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function NotificationCenterScreen({ onBack, onOpenChat }: Props) {
  const { mode, isLiquidGlass } = useTheme();
  const insets = useSafeAreaInsets();
  const themeTokens = getCommunityTokens(mode, isLiquidGlass);
  const colors = themeTokens.colors;
  const styles = useMemo(() => makeStyles(colors, themeTokens.notifications), [colors, themeTokens.notifications]);
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({ onScroll: (event) => { scrollY.value = event.contentOffset.y; } });
  const headerShadowStyle = useAnimatedStyle(() => ({ opacity: withTiming(scrollY.value > 4 ? 1 : 0, { duration: 180 }) }));
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError('');
    try { const result = await getNotifications(); setItems(result.items); setUnread(result.unread); }
    catch (e) { setError(e instanceof Error ? e.message : 'Bildirishnomalar yuklanmadi'); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const direct = new Map<string, NotificationRow>();
    const other: NotificationRow[] = [];
    for (const item of items) {
      const isDirect = item.type === 'directMessages' || item.data?.screen === 'chat';
      if (isDirect) {
        const groupKey = item.data?.conversationId || item.data?.senderId || `legacy:${item.title}`;
        const existing = direct.get(groupKey);
        if (existing) {
          existing.items.push(item);
          existing.unread += item.isRead ? 0 : 1;
          if (new Date(item.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
            existing.body = item.body; existing.createdAt = item.createdAt;
          }
        } else {
          direct.set(groupKey, { key: `dm:${groupKey}`, title: item.title || 'Shaxsiy xabar', body: item.body, createdAt: item.createdAt, unread: item.isRead ? 0 : 1, items: [item], isDirect: true, senderId: item.data?.senderId });
        }
      } else {
        other.push({ key: item.id, title: item.title, body: item.body, createdAt: item.createdAt, unread: item.isRead ? 0 : 1, items: [item], isDirect: false });
      }
    }
    return [...direct.values(), ...other].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [items]);

  const openRow = useCallback(async (row: NotificationRow) => {
    if (row.isDirect && row.senderId) {
      await Promise.all(row.items.filter((item) => !item.isRead).map((item) => markNotificationRead(item.id).catch(() => undefined)));
      if (row.unread) setUnread((count) => Math.max(0, count - row.unread));
      onOpenChat(row.senderId);
      return;
    }
    const target = row.items[0];
    if (target) setSelectedNotification(target);
    if (target && !target.isRead) {
      try { const result = await markNotificationRead(target.id); setItems(result.items); setUnread(result.unread); }
      catch { /* Keep the notification visible if the read receipt cannot be saved. */ }
    }
  }, [onOpenChat]);
  const clearUnread = useCallback(async () => {
    try { const result = await markAllNotificationsRead(); setItems(result.items); setUnread(result.unread); }
    catch (e) { setError(e instanceof Error ? e.message : 'Yangilab bo‘lmadi'); }
  }, []);

  const renderRow = useCallback(({ item, index }: { item: NotificationRow; index: number }) => (
    <NotificationCard
      item={item}
      index={index}
      styles={styles}
      palette={themeTokens.notifications}
      onPress={() => void openRow(item)}
    />
  ), [openRow, styles, themeTokens.notifications]);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={themeTokens.notifications.colors.screenGradient}
        locations={[0, 0.52, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <Modal visible={selectedNotification !== null} transparent animationType="fade" onRequestClose={() => setSelectedNotification(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedNotification(null)} accessibilityRole="button" accessibilityLabel="Yopish" />
          <View style={styles.detailCard}>
            <LinearGradient colors={themeTokens.notifications.colors.cardGradient} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <View style={styles.detailHeader}>
              <View style={styles.detailIcon}><Ionicons name="megaphone-outline" size={22} color={themeTokens.notifications.colors.publicAccent} /></View>
              <Pressable onPress={() => setSelectedNotification(null)} style={styles.detailClose} accessibilityRole="button" accessibilityLabel="Yopish">
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator>
              <LocalizedText style={styles.detailKind}>UMUMIY BILDIRISHNOMA</LocalizedText>
              <LocalizedText style={styles.detailTitle}>{selectedNotification?.title}</LocalizedText>
              <LocalizedText style={styles.detailDate}>{selectedNotification ? dateLabel(selectedNotification.createdAt) : ''}</LocalizedText>
              <LocalizedText style={styles.detailBody}>{selectedNotification?.body}</LocalizedText>
            </ScrollView>
            <Pressable onPress={() => setSelectedNotification(null)} style={styles.detailButton} accessibilityRole="button">
              <LocalizedText style={styles.detailButtonText}>Yopish</LocalizedText>
            </Pressable>
          </View>
        </View>
      </Modal>

      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Orqaga">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerCopy}>
          <LocalizedText style={styles.title}>Bildirishnomalar</LocalizedText>
          <LocalizedText style={styles.subtitle}>{unread ? `${unread} ta yangi` : 'Barcha xabarlar'}</LocalizedText>
        </View>
        <Pressable onPress={() => void load(true)} style={styles.headerAction} accessibilityRole="button" accessibilityLabel="Yangilash">
          <Ionicons name="refresh-outline" size={18} color={colors.textSecondary} />
        </Pressable>
        <Pressable onPress={() => void clearUnread()} style={[styles.headerAction, styles.headerActionAccent]} accessibilityRole="button" accessibilityLabel="Barchasini o‘qilgan qilish">
          <Ionicons name="checkmark-done-outline" size={19} color={themeTokens.notifications.colors.headerAccent} />
        </Pressable>
        <Animated.View pointerEvents="none" style={[styles.headerShadow, headerShadowStyle]}>
          <LinearGradient colors={themeTokens.notifications.colors.headerShadow} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      ) : error && items.length === 0 ? (
        <View style={styles.center}>
          <LocalizedText style={styles.error}>{error}</LocalizedText>
          <Pressable onPress={() => void load()}><LocalizedText style={styles.retry}>Qayta urinish</LocalizedText></Pressable>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <View style={styles.emptyIcon}><Ionicons name="notifications-off-outline" size={29} color={colors.primary} /></View>
          <LocalizedText style={styles.emptyTitle}>Hozircha bildirishnoma yo‘q</LocalizedText>
          <LocalizedText style={styles.emptyBody}>Yangi shaxsiy xabarlar va e’lonlar shu yerda ko‘rinadi.</LocalizedText>
        </View>
      ) : (
        <Animated.FlatList
          data={rows}
          keyExtractor={(item) => item.key}
          renderItem={renderRow}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + themeTokens.notifications.spacing.bottom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
          removeClippedSubviews
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
        />
      )}
    </View>
  );
}

type NotificationPalette = ReturnType<typeof getCommunityTokens>['notifications'];
type NotificationStyles = ReturnType<typeof makeStyles>;

interface NotificationCardProps {
  item: NotificationRow;
  index: number;
  styles: NotificationStyles;
  palette: NotificationPalette;
  onPress: () => void;
}

const NotificationCard = React.memo(function NotificationCard({ item, index, styles, palette, onPress }: NotificationCardProps) {
  const entrance = useSharedValue(0);
  const scale = useSharedValue(1);
  const entranceDelay = useRef(index * palette.motion.stagger).current;
  const entranceDuration = useRef(palette.motion.entrance).current;
  useEffect(() => {
    entrance.value = withDelay(entranceDelay, withTiming(1, { duration: entranceDuration }));
  }, [entrance, entranceDelay, entranceDuration]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [
      { translateY: (1 - entrance.value) * 8 },
      { scale: scale.value },
    ],
  }));
  return (
    <Animated.View style={[styles.cardOuter, entranceStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => { scale.value = withTiming(palette.motion.pressScale, { duration: palette.motion.press }); }}
        onPressOut={() => { scale.value = withTiming(1, { duration: palette.motion.press }); }}
        android_ripple={{ color: palette.colors.ripple, borderless: false }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.colors.cardPressed }]}
        accessibilityRole="button"
      >
        <LinearGradient colors={palette.colors.cardGradient} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={[styles.icon, item.isDirect ? styles.privateIcon : styles.publicIcon]}>
          <Ionicons
            name={item.isDirect ? 'chatbubble-ellipses' : 'megaphone-outline'}
            size={21}
            color={item.isDirect ? palette.colors.privateAccent : palette.colors.publicAccent}
          />
        </View>
        <View style={styles.copy}>
          <View style={styles.rowTop}>
            <LocalizedText style={styles.rowTitle} numberOfLines={1}>{item.title}</LocalizedText>
            <LocalizedText style={styles.time} numberOfLines={1}>{dateLabel(item.createdAt)}</LocalizedText>
          </View>
          <LocalizedText style={styles.body} numberOfLines={2}>{item.body}</LocalizedText>
          <View style={[styles.kind, item.isDirect ? styles.privateKind : styles.publicKind]}>
            <LocalizedText style={[styles.kindText, item.isDirect ? styles.privateKindText : styles.publicKindText]}>
              {item.isDirect ? 'SHAXSIY XABAR' : 'UMUMIY BILDIRISHNOMA'}
            </LocalizedText>
          </View>
        </View>
        {item.unread > 0 ? (
          <View style={styles.count}><LocalizedText style={styles.countText}>{item.unread > 99 ? '99+' : item.unread}</LocalizedText></View>
        ) : (
          <Ionicons name="chevron-forward" size={15} color={palette.colors.chevron} />
        )}
      </Pressable>
    </Animated.View>
  );
});

function makeStyles(colors: ReturnType<typeof getCommunityTokens>['colors'], palette: NotificationPalette) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    header: {
      minHeight: 78, paddingHorizontal: palette.spacing.screen, paddingVertical: 10,
      flexDirection: 'row', alignItems: 'center', gap: palette.spacing.headerGap,
      backgroundColor: palette.colors.headerSurface, zIndex: 2,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    back: {
      width: palette.size.headerAction, height: palette.size.headerAction, borderRadius: palette.radius.header,
      alignItems: 'center', justifyContent: 'center', backgroundColor: palette.colors.headerButton,
      borderWidth: 1, borderColor: palette.colors.headerBorder, overflow: 'hidden', borderCurve: 'continuous',
    },
    title: { color: colors.text, fontSize: palette.type.title.size, lineHeight: palette.type.title.lineHeight, fontWeight: palette.type.title.weight, letterSpacing: palette.type.title.letterSpacing },
    subtitle: { color: colors.textMuted, fontSize: palette.type.subtitle.size, lineHeight: palette.type.subtitle.lineHeight, marginTop: 2 },
    headerAction: {
      width: palette.size.headerAction, height: palette.size.headerAction, borderRadius: palette.radius.header,
      alignItems: 'center', justifyContent: 'center', backgroundColor: palette.colors.headerButton,
      borderWidth: 1, borderColor: palette.colors.headerBorder, overflow: 'hidden', borderCurve: 'continuous',
    },
    headerActionAccent: { backgroundColor: palette.colors.headerAccentSurface, borderColor: palette.colors.headerAccentBorder },
    headerShadow: { position: 'absolute', left: 0, right: 0, bottom: -12, height: 13, zIndex: 0 },
    list: { paddingHorizontal: palette.spacing.screen, paddingTop: palette.spacing.listTop, paddingBottom: palette.spacing.bottom },
    cardOuter: { marginBottom: palette.spacing.cardGap },
    row: {
      minHeight: 94, borderRadius: palette.radius.card, borderWidth: 1, borderColor: palette.colors.cardBorder,
      backgroundColor: palette.colors.cardSurface, padding: palette.spacing.cardPadding,
      flexDirection: 'row', alignItems: 'center', gap: palette.spacing.cardGap,
      overflow: 'hidden', borderCurve: 'continuous',
    },
    copy: { flex: 1, minWidth: 0, justifyContent: 'center' },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 0 },
    rowTitle: { flex: 1, minWidth: 0, flexShrink: 1, color: colors.text, fontSize: palette.type.rowTitle.size, lineHeight: palette.type.rowTitle.lineHeight, fontWeight: palette.type.rowTitle.weight },
    time: { flexShrink: 0, color: colors.textMuted, fontSize: 12, lineHeight: 16, fontWeight: '500' },
    body: { color: colors.textSecondary, fontSize: palette.type.body.size, lineHeight: palette.type.body.lineHeight, marginTop: 4, flexShrink: 1 },
    kind: { alignSelf: 'flex-start', borderRadius: palette.radius.pill, paddingHorizontal: 9, paddingVertical: 4, marginTop: 7 },
    kindText: { fontSize: palette.type.chip.size, lineHeight: palette.type.chip.lineHeight, fontWeight: palette.type.chip.weight, letterSpacing: palette.type.chip.letterSpacing },
    privateKind: { backgroundColor: palette.colors.privateChip },
    publicKind: { backgroundColor: palette.colors.publicChip },
    privateKindText: { color: palette.colors.privateAccent },
    publicKindText: { color: palette.colors.publicAccent },
    icon: { width: palette.size.icon, height: palette.size.icon, borderRadius: palette.radius.icon, alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderCurve: 'continuous' },
    privateIcon: { backgroundColor: palette.colors.privateIcon },
    publicIcon: { backgroundColor: palette.colors.publicIcon },
    count: { minWidth: 23, height: 23, paddingHorizontal: 6, borderRadius: palette.radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    countText: { color: palette.colors.onAccent, fontSize: 12, fontWeight: '800' },
    modalBackdrop: { flex: 1, backgroundColor: palette.colors.overlay, justifyContent: 'center', alignItems: 'center', padding: palette.spacing.modalInset },
    detailCard: {
      width: '100%', maxWidth: 440, maxHeight: '82%', borderRadius: palette.radius.modal,
      borderWidth: 1, borderColor: palette.colors.cardBorder, backgroundColor: palette.colors.cardSurface,
      padding: palette.spacing.detailPadding, overflow: 'hidden', borderCurve: 'continuous',
    },
    detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: palette.spacing.detailHeaderBottom },
    detailIcon: { width: 48, height: 48, borderRadius: palette.radius.icon, backgroundColor: palette.colors.publicIcon, alignItems: 'center', justifyContent: 'center' },
    detailClose: { width: 40, height: 40, borderRadius: palette.radius.header, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.colors.headerButton, borderWidth: 1, borderColor: palette.colors.headerBorder },
    detailScroll: { flexGrow: 0 },
    detailContent: { paddingBottom: palette.spacing.detailContentBottom },
    detailKind: { color: colors.primary, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, marginBottom: 9 },
    detailTitle: { color: colors.text, fontSize: palette.type.detailTitle.size, lineHeight: palette.type.detailTitle.lineHeight, fontWeight: palette.type.detailTitle.weight },
    detailDate: { color: colors.textMuted, fontSize: 12, marginTop: 8, marginBottom: 17 },
    detailBody: { color: colors.text, fontSize: palette.type.detailBody.size, lineHeight: palette.type.detailBody.lineHeight },
    detailButton: { minHeight: 46, borderRadius: palette.radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: palette.spacing.detailButtonTop },
    detailButtonText: { color: palette.colors.onAccent, fontSize: palette.type.button.size, fontWeight: palette.type.button.weight },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
    emptyIcon: { width: 68, height: 68, borderRadius: palette.radius.card, backgroundColor: palette.colors.privateIcon, alignItems: 'center', justifyContent: 'center', marginBottom: 15 },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
    emptyBody: { color: colors.textMuted, fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 270 },
    error: { color: colors.textMuted, textAlign: 'center' },
    retry: { color: colors.primary, fontWeight: '800', marginTop: 12 },
  });
}
