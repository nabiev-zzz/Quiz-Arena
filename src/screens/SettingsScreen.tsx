import { useState } from 'react';
import { LocalizedText, showLocalizedAlert } from '../i18n/LocalizedText';

import Animated, { useAnimatedScrollHandler, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  Text as NativeText,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { deleteAccountPermanently, requestAccountDeletionCode } from '../services/authService';
import { useTheme } from '../theme/ThemeContext';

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
  const [deletionModalVisible, setDeletionModalVisible] = useState(false);
  const [deletionCode, setDeletionCode] = useState('');
  const [deletionDestination, setDeletionDestination] = useState('');
  const [deletionError, setDeletionError] = useState('');
  const [deletionBusy, setDeletionBusy] = useState(false);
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
      await Linking.openURL(`https://zukkolab.up.railway.app/${path}`);
    } catch {
      showLocalizedAlert('Xatolik', 'Sahifani ochib bo‘lmadi. nabijonovfaxriyor007@gmail.com manziliga murojaat qiling.');
    }
  };

  const showPrivacy = () => {
    void openLegalPage('privacy.html');
  };

  const requestAccountDeletion = () => {
    Alert.alert(
      'Akkauntni butunlay o‘chirish',
      'Bu amal qaytarilmaydi. Profil, postlar, izohlar, shaxsiy xabarlar, AI suhbatlar, o‘quv natijalari va akkauntga tegishli media fayllar o‘chiriladi. ZC balansi, virtual buyumlar va obuna yozuvlaridan akkaunt o‘chirilgach foydalana olmaysiz; ularning minimal moliyaviy/audit qismi psevdonimlashtirilgan holda saqlanishi mumkin. Avtomatik yangilanadigan Google Play obunasi bo‘lsa, avval uni Play Store’da bekor qiling — akkauntni o‘chirish tashqi obunani bekor qilmaydi.',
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
                setDeletionDestination(challenge.destination);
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
    let deletionCompleted = false;
    try {
      const result = await deleteAccountPermanently(deletionCode);
      deletionCompleted = true;
      setDeletionModalVisible(false);
      try {
        await logout();
      } catch {
        // Server-side deletion is final; local cleanup must not report it as failed.
      }
      showLocalizedAlert('Akkaunt o‘chirildi', result.message);
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : 'Akkauntni o‘chirib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      if (!deletionCompleted) setDeletionBusy(false);
    }
  };

  return (
    <>
    <Modal visible={deletionModalVisible} transparent animationType="fade" onRequestClose={() => setDeletionModalVisible(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: 22 }}>
        <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 24, padding: 22, gap: 13 }}>
          <LocalizedText style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>Akkauntni tasdiqlash</LocalizedText>
          <LocalizedText style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>
            6 xonali kod {deletionDestination} manziliga yuborildi. Kodni kiriting.
          </LocalizedText>
          <TextInput
            value={deletionCode}
            onChangeText={(value) => { setDeletionCode(value.replace(/\D/g, '').slice(0, 6)); setDeletionError(''); }}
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

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        HISOB VA XAVFSIZLIK
      </LocalizedText>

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

      <LocalizedText style={[styles.sectionTitle, { color: colors.muted }]}>
        YORDAM
      </LocalizedText>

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

      <LocalizedText style={[styles.version, { color: colors.muted }]}>
        ZukkoLab • Sozlamalar
      </LocalizedText>
    </Animated.ScrollView>
    </>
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
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 21,
    marginBottom: 11,
  },
  groupCard: {
    borderRadius: 25,
    borderWidth: 1,
    padding: 16,
    marginBottom: 5,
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
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 9,
    gap: 12,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(80,160,220,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowContent: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowDescription: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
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
