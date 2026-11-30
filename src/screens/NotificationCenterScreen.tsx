import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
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
  const { mode, isDark, isLiquidGlass } = useTheme();
  const colors = getCommunityTokens(mode, isLiquidGlass).colors;
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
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

  const openRow = async (row: NotificationRow) => {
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
  };
  const clearUnread = async () => {
    try { const result = await markAllNotificationsRead(); setItems(result.items); setUnread(result.unread); }
    catch (e) { setError(e instanceof Error ? e.message : 'Yangilab bo‘lmadi'); }
  };

  return (
    <View style={styles.container}>
      <Modal visible={selectedNotification !== null} transparent animationType="fade" onRequestClose={() => setSelectedNotification(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedNotification(null)} accessibilityRole="button" accessibilityLabel="Yopish" />
          <View style={styles.detailCard}>
            <View style={styles.detailHeader}>
              <View style={styles.detailIcon}><Ionicons name="megaphone-outline" size={22} color="#2D9B83" /></View>
              <Pressable onPress={() => setSelectedNotification(null)} style={styles.detailClose} accessibilityRole="button" accessibilityLabel="Yopish">
                <Ionicons name="close" size={22} color={colors.text} />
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
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Orqaga"><Ionicons name="chevron-back" size={23} color={colors.text} /></Pressable>
        <View style={{ flex: 1 }}><LocalizedText style={styles.title}>Bildirishnomalar</LocalizedText><LocalizedText style={styles.subtitle}>{unread ? `${unread} ta yangi` : 'Barcha xabarlar'}</LocalizedText></View>
        <Pressable onPress={() => void load(true)} style={styles.headerAction} accessibilityRole="button" accessibilityLabel="Yangilash"><Ionicons name="refresh-outline" size={19} color={colors.text} /></Pressable>
        <Pressable onPress={() => void clearUnread()} style={styles.headerAction} accessibilityRole="button" accessibilityLabel="Barchasini o‘qilgan qilish"><Ionicons name="checkmark-done-outline" size={20} color={colors.primary} /></Pressable>
      </View>
      {loading ? <View style={styles.center}><ActivityIndicator color={colors.primary} /></View> : error && items.length === 0 ? <View style={styles.center}><LocalizedText style={styles.error}>{error}</LocalizedText><Pressable onPress={() => void load()}><LocalizedText style={styles.retry}>Qayta urinish</LocalizedText></Pressable></View> : rows.length === 0 ? (
        <View style={styles.center}><View style={styles.emptyIcon}><Ionicons name="notifications-off-outline" size={30} color={colors.primary} /></View><LocalizedText style={styles.emptyTitle}>Hozircha bildirishnoma yo‘q</LocalizedText><LocalizedText style={styles.emptyBody}>Yangi shaxsiy xabarlar va e’lonlar shu yerda ko‘rinadi.</LocalizedText></View>
      ) : (
        <FlatList data={rows} keyExtractor={(item) => item.key} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />} contentContainerStyle={styles.list} renderItem={({ item }) => (
          <Pressable onPress={() => void openRow(item)} style={({ pressed }) => [styles.row, item.unread > 0 && styles.rowUnread, pressed && { opacity: 0.75 }]} accessibilityRole="button">
            <View style={[styles.icon, item.isDirect ? styles.privateIcon : styles.publicIcon]}><Ionicons name={item.isDirect ? 'chatbubble-ellipses' : 'megaphone-outline'} size={21} color={item.isDirect ? '#8B6BE8' : '#2D9B83'} /></View>
            <View style={styles.copy}><View style={styles.rowTop}><LocalizedText style={styles.rowTitle} numberOfLines={1}>{item.title}</LocalizedText><LocalizedText style={styles.time}>{dateLabel(item.createdAt)}</LocalizedText></View><LocalizedText style={styles.body} numberOfLines={2}>{item.body}</LocalizedText><LocalizedText style={styles.kind}>{item.isDirect ? 'SHAXSIY XABAR' : 'UMUMIY BILDIRISHNOMA'}</LocalizedText></View>
            {item.unread > 0 ? <View style={styles.count}><LocalizedText style={styles.countText}>{item.unread > 99 ? '99+' : item.unread}</LocalizedText></View> : <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
          </Pressable>
        )} />
      )}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof getCommunityTokens>['colors'], isDark: boolean) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    header: { minHeight: 76, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
    back: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    title: { color: colors.text, fontSize: 18, fontWeight: '900' }, subtitle: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
    headerAction: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    list: { padding: 14, paddingBottom: 40, gap: 9 },
    row: { minHeight: 88, borderRadius: 19, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
    rowUnread: { borderColor: isDark ? 'rgba(139,203,255,0.42)' : 'rgba(36,125,184,0.28)', backgroundColor: isDark ? 'rgba(80,160,220,0.12)' : 'rgba(36,125,184,0.055)' },
    icon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, privateIcon: { backgroundColor: colors.primary + '18' }, publicIcon: { backgroundColor: 'rgba(45,155,131,0.13)' },
    copy: { flex: 1, minWidth: 0 }, rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, rowTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' }, time: { color: colors.textMuted, fontSize: 10 }, body: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 5 }, kind: { color: colors.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 0.8, marginTop: 6 },
    count: { minWidth: 23, height: 23, paddingHorizontal: 5, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, countText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.62)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    detailCard: { width: '100%', maxWidth: 440, maxHeight: '82%', borderRadius: 26, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 18, overflow: 'hidden' },
    detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    detailIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: 'rgba(45,155,131,0.13)', alignItems: 'center', justifyContent: 'center' },
    detailClose: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    detailScroll: { flexGrow: 0 },
    detailContent: { paddingBottom: 16 },
    detailKind: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 9 },
    detailTitle: { color: colors.text, fontSize: 19, lineHeight: 26, fontWeight: '900' },
    detailDate: { color: colors.textMuted, fontSize: 11, marginTop: 8, marginBottom: 17 },
    detailBody: { color: colors.text, fontSize: 14, lineHeight: 23 },
    detailButton: { minHeight: 46, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
    detailButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }, emptyIcon: { width: 68, height: 68, borderRadius: 23, backgroundColor: colors.primary + '18', alignItems: 'center', justifyContent: 'center', marginBottom: 15 }, emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '900', textAlign: 'center' }, emptyBody: { color: colors.textMuted, fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 7, maxWidth: 270 }, error: { color: colors.textMuted, textAlign: 'center' }, retry: { color: colors.primary, fontWeight: '800', marginTop: 12 },
  });
}