import { useState } from 'react';
import { LocalizedText, showLocalizedAlert } from '../i18n/LocalizedText';

import Animated, { useAnimatedScrollHandler, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import {
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
  TextInput,
  Pressable,
  StyleSheet,
  Switch,
  Text as NativeText,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { getAuthSessions, revokeAuthSession, revokeAllAuthSessions, requestAccountDeletionCode, deleteAccountPermanently, type AuthSession } from '../services/authService';

import {
  useAppSettings,
  AppLanguage,
  AppTheme,
  AppFontSize,
} from '../context/AppSettingsContext';

function SettingRow({
  icon,
  title,
  description,
  right,
  onPress,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  colors: { card: string; border: string; text: string; muted: string; accent: string };
}) {
  return (
    <Pressable
      style={[
        styles.row,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={21} color={colors.accent} />
      </View>

      <View style={styles.rowContent}>
        <LocalizedText style={[styles.rowTitle, { color: colors.text }]}>
          {title}
        </LocalizedText>

        {description ? (
          <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>
            {description}
          </LocalizedText>
        ) : null}
      </View>

      {right}
    </Pressable>
  );
}

interface SettingsScreenProps {
  onBack?: () => void;
  onHelp?: () => void;
  dockStretch?: SharedValue<number>;
}

export default function SettingsScreen({
  onBack,
  onHelp,
  dockStretch,
}: SettingsScreenProps) {
  const { user, logout } = useAuth();
  const { tokens, isLiquidGlass } = useTheme();

  const {
    language,
    theme,
    visualStyle,
    fontSize,
    notifications,
    sound,
    vibration,
    setLanguage,
    setTheme,
    setVisualStyle,
    setFontSize,
    setNotifications,
    setSound,
    setVibration,
  } = useAppSettings();

  const isDark = theme === 'dark';
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [sessionsVisible, setSessionsVisible] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionActionId, setSessionActionId] = useState<string | null>(null);
  const [deletionModalVisible, setDeletionModalVisible] = useState(false);
  const [deletionCode, setDeletionCode] = useState('');
  const [deletionDestination, setDeletionDestination] = useState('');
  const [deletionError, setDeletionError] = useState('');
  const [deletionBusy, setDeletionBusy] = useState(false);

  const loadSessions = async () => {
    setSessionsVisible(true);
    setSessionsLoading(true);
    try {
      setSessions(await getAuthSessions());
    } catch (error) {
      showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Faol qurilmalarni yuklab bo‘lmadi.');
    } finally {
      setSessionsLoading(false);
    }
  };

  const confirmRevokeSession = (session: AuthSession) => {
    Alert.alert('Qurilmani chiqarish', 'Ushbu qurilmadagi sessiya bekor qilinadi. Davom etasizmi?', [
      { text: 'Bekor qilish', style: 'cancel' },
      { text: 'Qurilmani chiqarish', style: 'destructive', onPress: () => {
        void (async () => {
          setSessionActionId(session.id);
          try {
            await revokeAuthSession(session.id);
            setSessions((current) => current.filter((item) => item.id !== session.id));
          } catch (error) {
            showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Sessiyani bekor qilib bo‘lmadi.');
          } finally {
            setSessionActionId(null);
          }
        })();
      } },
    ]);
  };

  const confirmRevokeAllSessions = () => {
    Alert.alert('Barcha qurilmalardan chiqish', 'Barcha faol sessiyalar bekor qilinadi. Bu qurilmada ham qayta kirishingiz kerak bo‘ladi. Davom etasizmi?', [
      { text: 'Ortga', style: 'cancel' },
      { text: 'Barchasini bekor qilish', style: 'destructive', onPress: () => {
        void (async () => {
          setSessionActionId('all');
          try {
            await revokeAllAuthSessions();
            setSessions([]);
            await logout();
            showLocalizedAlert('Tayyor', 'Barcha qurilmalardagi sessiyalar bekor qilindi.');
          } catch (error) {
            showLocalizedAlert('Xatolik', error instanceof Error ? error.message : 'Sessiyalarni bekor qilib bo‘lmadi.');
          } finally {
            setSessionActionId(null);
          }
        })();
      } },
    ]);
  };
  const lastDockScrollY = useSharedValue(0);
  const dockScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (!dockStretch) return;
      const nextY = event.contentOffset.y;
      const delta = nextY - lastDockScrollY.value;
      lastDockScrollY.value = nextY;
      // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design.
      dockStretch.value = withSpring(Math.max(-1, Math.min(1, delta / 30)), { damping: 11, stiffness: 160, mass: 0.7 });
    },
    onEndDrag: () => { if (dockStretch) { /* eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design. */ dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 }); } },
    onMomentumEnd: () => { if (dockStretch) { /* eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design. */ dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 }); } },
  });

  const colors = {
    background: tokens.colors.background,
    card: tokens.colors.surface,
    text: tokens.colors.text,
    muted: tokens.colors.textMuted,
    border: tokens.colors.border,
    accent: tokens.colors.primary,
  };

  const languages: {
    code: AppLanguage;
    flag: string;
    label: string;
  }[] = [
    { code: 'uz', flag: '🇺🇿', label: 'O‘zbekcha' },
    { code: 'ru', flag: '🇷🇺', label: 'Русский' },
    { code: 'en', flag: '🇬🇧', label: 'English' },
  ];

  const fontOptions: {
    value: AppFontSize;
    label: string;
  }[] = [
    { value: 'small', label: 'Kichik' },
    { value: 'medium', label: 'O‘rtacha' },
    { value: 'large', label: 'Katta' },
  ];

  const handleChange = async (
    action: () => Promise<void>,
  ) => {
    try {
      await action();
    } catch {
      showLocalizedAlert(
        'Xatolik',
        'Sozlamani saqlab bo‘lmadi. Qayta urinib ko‘ring.',
      );
    }
  };


  const showPasswordInfo = () => {
    showLocalizedAlert(
      'Parolni o‘zgartirish',
      'Bu imkoniyat uchun serverda parolni yangilash API funksiyasini qo‘shamiz.',
    );
  };

  const openLegalPage = async (path: string) => {
    try {
      await Linking.openURL(`https://quiz-arena-website-production.up.railway.app/${path}`);
    } catch {
      showLocalizedAlert('Xatolik', 'Sahifani ochib bo‘lmadi. nabijonovfaxriyor007@gmail.com manziliga murojaat qiling.');
    }
  };

  const showPrivacy = () => {
    void openLegalPage('privacy.html');
  };

  const requestAccountDeletion = () => {
    Alert.alert(
      'Akkauntni o‘chirish',
      'Bu amal qaytarilmaydi. Akkaunt, profil, shaxsiy xabarlar, AI suhbatlar, o‘quv natijalari va unga tegishli media fayllar o‘chiriladi. Qonuniy moliyaviy audit yozuvlari psevdonimlashtirilgan holda saqlanishi mumkin. Avtomatik yangilanadigan tashqi obunani avval tegishli do‘konda bekor qiling.',
      [
        { text: 'Bekor qilish', style: 'cancel' },
        {
          text: 'Tasdiqlash kodini olish',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeletionBusy(true);
              setDeletionError('');
              try {
                const challenge = await requestAccountDeletionCode();
                if (challenge.requiresBotStart && challenge.botUrl) {
                  await Linking.openURL(challenge.botUrl);
                  setDeletionDestination('Telegram botiga');
                  setDeletionCode('');
                  setDeletionModalVisible(true);
                  return;
                }
                setDeletionDestination(challenge.channel === 'telegram'
                  ? 'Telegram botiga'
                  : `${challenge.destination} manziliga`);
                setDeletionCode('');
                setDeletionModalVisible(true);
              } catch (error) {
                showLocalizedAlert('Kod yuborilmadi', error instanceof Error ? error.message : 'Qayta urinib ko‘ring.');
              } finally {
                setDeletionBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const confirmAccountDeletion = async () => {
    if (!/^\d{6}$/.test(deletionCode)) {
      setDeletionError('6 xonali tasdiqlash kodini kiriting.');
      return;
    }
    setDeletionBusy(true);
    setDeletionError('');
    try {
      const result = await deleteAccountPermanently(deletionCode);
      setDeletionModalVisible(false);
      await logout();
      showLocalizedAlert('Akkaunt o‘chirildi', result.message);
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : 'Akkauntni o‘chirib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setDeletionBusy(false);
    }
  };


  return (
    <Animated.ScrollView
      onScroll={dockScrollHandler}
      scrollEventThrottle={16}
      style={{ flex: 1, backgroundColor: 'transparent' }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Pressable
          style={[
            styles.backButton,
            { backgroundColor: colors.card },
          ]}
          onPress={onBack}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>

        <LocalizedText style={[styles.headerTitle, { color: colors.text }]}>
          Sozlamalar
        </LocalizedText>
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        KO‘RINISH
      </LocalizedText>

      <View
        style={[
          styles.groupCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.optionHeader}>
          <Ionicons
            name={isDark ? 'moon' : 'sunny'}
            size={22}
            color={colors.accent}
          />

          <LocalizedText style={[styles.optionTitle, { color: colors.text }]}>
            {isDark ? 'Qorong‘i rejim' : 'Yorug‘ rejim'}
          </LocalizedText>

          <Switch
            value={isDark}
            onValueChange={(value) =>
              void handleChange(() =>
                setTheme(value ? 'dark' : 'light'),
              )
            }
            trackColor={{ false: '#AAB2C5', true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        <LocalizedText style={[styles.helperText, { color: colors.muted }]}>
          {isLiquidGlass ? 'Liquid Glass uslubida ham qorong‘i yoki yorug‘ rejimni tanlashingiz mumkin.' : 'Qorong‘i yoki yorug‘ ko‘rinishni tanlang.'}
        </LocalizedText>
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        DIZAYN USLUBI
      </LocalizedText>

      <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: visualStyle === 'classic' }}
          onPress={() => void handleChange(() => setVisualStyle('classic'))}
          style={[styles.languageRow, visualStyle === 'classic' && styles.selectedVisualStyle]}
        >
          <View style={[styles.rowIcon, { backgroundColor: 'rgba(120,140,160,0.12)' }]}><Ionicons name="layers-outline" size={21} color={colors.accent} /></View>
          <View style={styles.rowContent}>
            <LocalizedText style={[styles.optionTitle, { color: colors.text }]}>Classic</LocalizedText>
            <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>Oddiy, an’anaviy ko‘rinish</LocalizedText>
          </View>
          <Ionicons name={visualStyle === 'classic' ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={colors.accent} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: visualStyle === 'liquid-glass' }}
          onPress={() => void handleChange(() => setVisualStyle('liquid-glass'))}
          style={[styles.languageRow, visualStyle === 'liquid-glass' && styles.selectedVisualStyle]}
        >
          <View style={[styles.rowIcon, { backgroundColor: 'rgba(130,190,225,0.20)' }]}><Ionicons name="water-outline" size={21} color={colors.accent} /></View>
          <View style={styles.rowContent}>
            <LocalizedText style={[styles.optionTitle, { color: colors.text }]}>Liquid Glass</LocalizedText>
            <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>Shaffof oynalar, xiralashtirilgan fon va oppoq tugmalar</LocalizedText>
          </View>
          <Ionicons name={visualStyle === 'liquid-glass' ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={colors.accent} />
        </Pressable>
        <LocalizedText style={[styles.helperText, { color: colors.muted }]}>Dizayn tanlovi shu qurilmada saqlanadi va barcha bo‘limlarga qo‘llanadi.</LocalizedText>
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        TIL
      </LocalizedText>

      <View
        style={[
          styles.groupCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {languages.map((item) => (
          <Pressable
            key={item.code}
            style={styles.languageRow}
            onPress={() =>
              void handleChange(() => setLanguage(item.code))
            }
          >
            <LocalizedText style={styles.flag}>{item.flag}</LocalizedText>

            <LocalizedText style={[styles.optionTitle, { color: colors.text }]}>
              {item.label}
            </LocalizedText>

            <View style={{ flex: 1 }} />

            {language === item.code ? (
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={colors.accent}
              />
            ) : (
              <View
                style={[
                  styles.radio,
                  { borderColor: colors.muted },
                ]}
              />
            )}
          </Pressable>
        ))}
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        SHRIFT O‘LCHAMI
      </LocalizedText>

      <View
        style={[
          styles.groupCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.fontOptions}>
          {fontOptions.map((item) => (
            <Pressable
              key={item.value}
              onPress={() =>
                void handleChange(() => setFontSize(item.value))
              }
              style={[
                styles.fontButton,
                {
                  backgroundColor:
                    fontSize === item.value
                      ? colors.accent
                      : colors.background,
                },
              ]}
            >
              <LocalizedText
                style={[
                  styles.fontButtonText,
                  {
                    color:
                      fontSize === item.value ? '#FFFFFF' : colors.text,
                  },
                ]}
              >
                {item.label}
              </LocalizedText>
            </Pressable>
          ))}
        </View>
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        BILDIRISHNOMALAR
      </LocalizedText>
      <View style={[styles.groupCard, styles.compactGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <SettingRow
          colors={colors}
          icon="notifications-outline"
          title="Bildirishnomalar"
          description="Ilova xabarlari"
          right={
            <Switch
              value={notifications}
              onValueChange={(value) =>
                void handleChange(() => setNotifications(value))
              }
              trackColor={{ false: '#AAB2C5', true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          }
        />
  
        <SettingRow
          colors={colors}
          icon="volume-high-outline"
          title="Ovoz"
          description="Tovush effektlari"
          right={
            <Switch
              value={sound}
              onValueChange={(value) =>
                void handleChange(() => setSound(value))
              }
              trackColor={{ false: '#AAB2C5', true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          }
        />
  
        <SettingRow
          colors={colors}
          icon="phone-portrait-outline"
          title="Tebranish"
          description="Javob berishdagi tebranish"
          right={
            <Switch
              value={vibration}
              onValueChange={(value) =>
                void handleChange(() => setVibration(value))
              }
              trackColor={{ false: '#AAB2C5', true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          }
        />
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        HISOB VA XAVFSIZLIK
      </LocalizedText>
      <View style={[styles.groupCard, styles.compactGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <SettingRow
          colors={colors}
          icon="mail-outline"
          title="Tiklash email manzili"
          description={user?.email ? (user.emailVerified ? 'Tasdiqlangan: ' + user.email : 'Tasdiqlanmagan: ' + user.email) : 'Email manzili ulanmagan'}
          right={
            <Ionicons
              name={user?.emailVerified ? 'checkmark-circle' : 'alert-circle-outline'}
              size={20}
              color={user?.emailVerified ? '#22C55E' : colors.muted}
            />
          }
        />
        <SettingRow
          colors={colors}
          icon="phone-portrait-outline"
          title="Faol qurilmalar"
          description="Hisobingizga kirgan qurilmalarni ko‘ring va boshqaring"
          right={<Ionicons name={sessionsVisible ? 'chevron-up' : 'chevron-forward'} size={20} color={colors.muted} />}
          onPress={() => { if (sessionsVisible) setSessionsVisible(false); else void loadSessions(); }}
        />
        {sessionsVisible ? (
          <View style={[styles.sessionsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {sessionsLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : sessions.length === 0 ? (
              <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>Faol sessiyalar topilmadi.</LocalizedText>
            ) : (
              sessions.map((session) => (
                <View key={session.id} style={[styles.sessionRow, { borderBottomColor: colors.border }]}>
                  <View style={[styles.rowIcon, { backgroundColor: 'rgba(80,160,220,0.12)' }]}>
                    <Ionicons name="phone-portrait-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.rowContent}>
                    <LocalizedText style={[styles.rowTitle, { color: colors.text }]}>Qurilma sessiyasi</LocalizedText>
                    <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>Boshlangan: {new Date(session.createdAt).toLocaleString()}</LocalizedText>
                    <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>Amal qilish muddati: {new Date(session.expiresAt).toLocaleDateString()}</LocalizedText>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Sessiyani bekor qilish" disabled={sessionActionId !== null} onPress={() => confirmRevokeSession(session)} style={styles.sessionRevoke}>
                    {sessionActionId === session.id ? <ActivityIndicator size="small" color="#EF4444" /> : <Ionicons name="log-out-outline" size={20} color="#EF4444" />}
                  </Pressable>
                </View>
              ))
            )}
            {sessions.length > 0 ? (
              <Pressable disabled={sessionActionId !== null} onPress={confirmRevokeAllSessions} style={[styles.revokeAllButton, { borderColor: '#EF4444' }]}>
                {sessionActionId === 'all' ? <ActivityIndicator color="#EF4444" /> : <LocalizedText style={styles.revokeAllText}>Barcha qurilmalardan chiqish</LocalizedText>}
              </Pressable>
            ) : null}
            <Pressable onPress={() => void loadSessions()} style={styles.refreshSessionsButton}>
              <Ionicons name="refresh" size={16} color={colors.accent} />
              <LocalizedText style={[styles.refreshSessionsText, { color: colors.accent }]}>Yangilash</LocalizedText>
            </Pressable>
          </View>
        ) : null}
  
        <SettingRow
          colors={colors}
          icon="lock-closed-outline"
          title="Parolni o‘zgartirish"
          description="Hisobingiz parolini yangilang"
          right={
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.muted}
            />
          }
          onPress={showPasswordInfo}
        />
  
        <SettingRow
          colors={colors}
          icon="shield-checkmark-outline"
          title="Maxfiylik va xavfsizlik"
          description="Hisob va shaxsiy ma’lumotlar"
          right={
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.muted}
            />
          }
          onPress={showPrivacy}
        />
  
        <SettingRow
          colors={colors}
          icon="document-text-outline"
          title="Maxfiylik siyosati"
          description="Ma’lumotlardan foydalanish qoidalari"
          right={
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.muted}
            />
          }
          onPress={() => void openLegalPage('privacy.html')}
        />
  
        <SettingRow
          colors={colors}
          icon="trash-outline"
          title="Akkauntni o‘chirish"
          description="Akkaunt va shaxsiy ma’lumotlarni o‘chirish so‘rovi"
          right={<Ionicons name="chevron-forward" size={20} color={colors.muted} />}
          onPress={requestAccountDeletion}
        />
      </View>

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        YORDAM
      </LocalizedText>

      <View style={[styles.groupCard, styles.compactGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Savol berish va yordam"
          testID="settings-help-button"
          hitSlop={8}
          style={({ pressed }) => [
            styles.row,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              opacity: pressed ? 0.72 : 1,
              transform: [{ scale: pressed ? 0.99 : 1 }],
              zIndex: 5,
              elevation: 5,
            },
          ]}
          onPress={onHelp}
        >
          <View style={styles.rowIcon}>
            <Ionicons name="help-circle-outline" size={21} color={colors.accent} />
          </View>
          <View style={styles.rowContent}>
            <LocalizedText style={[styles.rowTitle, { color: colors.text }]}>
              Savol berish va yordam
            </LocalizedText>
            <LocalizedText style={[styles.rowDescription, { color: colors.muted }]}>
              Yordam xizmatiga murojaat
            </LocalizedText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Pressable>
      </View>

      <LocalizedText style={[styles.version, { color: colors.muted }]}>
        ZukkoLab • Sozlamalar
      </LocalizedText>
      <Modal visible={deletionModalVisible} transparent animationType="fade" onRequestClose={() => setDeletionModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: 22 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 24, padding: 22, gap: 13 }}>
            <LocalizedText style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>Akkauntni tasdiqlash</LocalizedText>
            <LocalizedText style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>
              {deletionDestination === 'Telegram botiga'
                ? 'Telegram botga o‘ting, bot yuborgan 6 xonali kodni ko‘rib, ZukkoLab ilovasiga qaytib kiriting.'
                : `6 xonali kod ${deletionDestination} yuborildi. Kodni kiriting.`}
            </LocalizedText>
            <TextInput
              value={deletionCode}
              onChangeText={(value) => { setDeletionCode(value.replace(/\\D/g, '').slice(0, 6)); setDeletionError(''); }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={6}
              placeholder="000000"
              placeholderTextColor={colors.muted}
              editable={!deletionBusy}
              style={{ minHeight: 54, borderWidth: 1, borderColor: colors.border, borderRadius: 14, color: colors.text, backgroundColor: colors.background, textAlign: 'center', fontSize: 24, fontWeight: '800', letterSpacing: 8 }}
            />
            {!!deletionError && <LocalizedText style={{ color: '#EF4444', fontSize: 12 }}>{deletionError}</LocalizedText>}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <Pressable onPress={() => setDeletionModalVisible(false)} disabled={deletionBusy} style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
                <LocalizedText style={{ color: colors.text, fontWeight: '800' }}>Bekor qilish</LocalizedText>
              </Pressable>
              <Pressable onPress={() => void confirmAccountDeletion()} disabled={deletionBusy || deletionCode.length !== 6} style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: deletionBusy || deletionCode.length !== 6 ? colors.muted : '#DC2626' }}>
                {deletionBusy ? <ActivityIndicator color="#FFFFFF" /> : <LocalizedText style={{ color: '#FFFFFF', fontWeight: '900' }}>Butunlay o‘chirish</LocalizedText>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 128,
  },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 22,
  },
  backButton: {
    width: 46,
    height: 46,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 23,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginTop: 15,
    marginBottom: 7,
  },
  groupCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    marginBottom: 5,
  },
  compactGroup: {
    padding: 7,
    borderWidth: 0,
    gap: 3,
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    marginTop: 7,
    marginLeft: 34,
  },
  languageRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  flag: {
    fontSize: 22,
  },
  radio: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2,
  },
  fontOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  fontButton: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  selectedVisualStyle: { backgroundColor: 'rgba(80,160,220,0.10)', borderRadius: 14 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 0,
    gap: 9,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(80,160,220,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowContent: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  rowDescription: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  sessionsCard: { borderRadius: 14, borderWidth: 0, padding: 7, marginTop: 2, marginBottom: 4, gap: 8 },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: 0 },
  sessionRevoke: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239,68,68,0.08)' },
  revokeAllButton: { minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  revokeAllText: { color: '#EF4444', fontSize: 13, fontWeight: '800' },
  refreshSessionsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 8 },
  refreshSessionsText: { fontSize: 12, fontWeight: '700' },
  securityInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  securityButton: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  securityButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  version: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 30,
  },
});
