import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  TextStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { getCommunityTokens } from '../../theme/communityTokens';
import { LocalizedText } from '../../i18n/LocalizedText';

type Tone = 'accent' | 'green' | 'orange' | 'red' | 'purple';
export type AppTextVariant = 'primary' | 'secondary' | 'tertiary' | 'accent';
export function AppText({
  children,
  variant = 'primary',
  style,
  ...props
}: Omit<React.ComponentProps<typeof LocalizedText>, 'children' | 'style'> & {
  children: React.ReactNode;
  variant?: AppTextVariant;
  style?: StyleProp<TextStyle>;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const colors = getCommunityTokens(mode, isLiquidGlass).colors;
  const color = variant === 'primary' ? colors.text
    : variant === 'secondary' ? colors.textSecondary
    : variant === 'tertiary' ? colors.textMuted : colors.primary;
  return <LocalizedText {...props} style={[{ color }, style]}>{children}</LocalizedText>;
}

const toneColors: Record<Tone, { fg: string; bg: string; border: string }> = {
  accent: { fg: '#8BCBFF', bg: 'rgba(139,203,255,0.13)', border: 'rgba(139,203,255,0.24)' },
  green: { fg: '#42C99A', bg: 'rgba(66,201,154,0.13)', border: 'rgba(66,201,154,0.24)' },
  orange: { fg: '#F0B45D', bg: 'rgba(240,180,93,0.14)', border: 'rgba(240,180,93,0.25)' },
  red: { fg: '#F17C91', bg: 'rgba(241,124,145,0.13)', border: 'rgba(241,124,145,0.24)' },
  purple: { fg: '#B59AFF', bg: 'rgba(181,154,255,0.14)', border: 'rgba(181,154,255,0.25)' },
};

export function AppBackground({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { mode, isLiquidGlass } = useTheme();
  const palette = getCommunityTokens(mode, isLiquidGlass);
  return (
    <View pointerEvents="none" style={[styles.background, style]}>
      <LinearGradient
        colors={[palette.colors.background, palette.colors.backgroundSecondary, palette.colors.background] as [string, string, ...string[]]}
        locations={[0, 0.52, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

export function GlassCard({
  children,
  style,
  onPress,
  accessibilityLabel,
  padding,
  radius,
  intensity,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  padding?: number;
  radius?: number;
  intensity?: number;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const theme = getCommunityTokens(mode, isLiquidGlass);
  const p = theme.notifications;
  const cardRadius = radius ?? p.radius.card;
  const cardPadding = padding ?? p.spacing.cardPadding;
  const gradientOpacity = intensity === undefined ? (mode === 'dark' ? 1 : 0.45) : Math.max(0.25, Math.min(1, intensity / 50));
  const cardGradient: [string, string] = mode === 'dark' ? [...p.colors.cardGradient] : ['rgba(21,32,48,0.025)', 'rgba(21,32,48,0.005)'];
  const surface = (
    <>
      <LinearGradient colors={cardGradient} style={[StyleSheet.absoluteFill, { opacity: gradientOpacity }]} pointerEvents="none" />
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        android_ripple={{ color: p.colors.ripple, borderless: false }}
        style={({ pressed }) => [styles.card, {
          borderRadius: cardRadius,
          padding: cardPadding,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        }, pressed && styles.cardPressed, pressed && styles.cardPressedScale, style]}
      >
        {surface}
      </Pressable>
    );
  }
  return (
    <View style={[styles.card, {
      borderRadius: cardRadius,
      padding: cardPadding,
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
    }, style]}>
      {surface}
    </View>
  );
}

export function GlassIconButton({
  icon,
  onPress,
  accessibilityLabel,
  testID,
  accent = false,
  size = 44,
  iconColor,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
  accent?: boolean;
  size?: 40 | 44;
  iconColor?: string;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const theme = getCommunityTokens(mode, isLiquidGlass);
  const p = theme.notifications;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [{
        width: size, height: size, minWidth: 44, minHeight: 44,
        borderRadius: p.radius.header, alignItems: 'center', justifyContent: 'center',
        backgroundColor: accent ? p.colors.headerAccentSurface : p.colors.headerButton,
        borderWidth: 1, borderColor: accent ? p.colors.headerAccentBorder : p.colors.headerBorder,
        overflow: 'hidden',
      }, pressed && styles.iconButtonPressed]}
    >
      <Ionicons name={icon} size={19} color={iconColor ?? (accent ? p.colors.headerAccent : theme.colors.text)} />
    </Pressable>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  actions = [],
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: Array<{ icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; accent?: boolean }>;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const theme = getCommunityTokens(mode, isLiquidGlass);
  const type = theme.notifications.type;
  return (
    <View style={styles.header}>
      {onBack ? <GlassIconButton icon="chevron-back" onPress={onBack} accessibilityLabel="Orqaga" /> : null}
      <View style={styles.headerCopy}>
        <LocalizedText style={[styles.headerTitle, { color: theme.colors.text, fontSize: type.title.size, lineHeight: type.title.lineHeight, fontWeight: type.title.weight as '800', letterSpacing: type.title.letterSpacing }]} numberOfLines={1}>{title}</LocalizedText>
        {subtitle ? <LocalizedText style={[styles.headerSubtitle, { color: theme.colors.textMuted, fontSize: type.subtitle.size, lineHeight: type.subtitle.lineHeight }]} numberOfLines={2}>{subtitle}</LocalizedText> : null}
      </View>
      {actions.slice(0, 2).map((action) => (
        <GlassIconButton key={action.label} icon={action.icon} onPress={action.onPress} accessibilityLabel={action.label} accent={action.accent} />
      ))}
    </View>
  );
}

export function IconTile({
  icon,
  color = '#8BCBFF',
  size = 'M',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color?: string;
  size?: 'XS' | 'S' | 'M' | 'L';
}) {
  const { mode, isLiquidGlass } = useTheme();
  const sizeTokens = getCommunityTokens(mode, isLiquidGlass).notifications.size;
  const dimension = size === 'XS' ? sizeTokens.tileExtraSmall : size === 'S' ? sizeTokens.tileSmall : size === 'L' ? sizeTokens.tileLarge : sizeTokens.tileMedium;
  return (
    <View style={{ width: dimension, height: dimension, borderRadius: size === 'XS' ? 11 : size === 'S' ? 13 : size === 'L' ? 19 : 16, alignItems: 'center', justifyContent: 'center', backgroundColor: color + '22' }}>
      <Ionicons name={icon} size={size === 'XS' ? 16 : size === 'S' ? 18 : size === 'L' ? 26 : 22} color={color} />
    </View>
  );
}

export function Pill({ label, tone = 'accent' }: { label: string; tone?: Tone }) {
  const t = toneColors[tone];
  const { mode, isLiquidGlass } = useTheme();
  const type = getCommunityTokens(mode, isLiquidGlass).notifications.type.chip;
  return (
    <View style={{ borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, alignSelf: 'flex-start' }}>
      <LocalizedText style={{ color: t.fg, fontSize: type.size, lineHeight: type.lineHeight, fontWeight: type.weight as '800', letterSpacing: type.letterSpacing }}>{label}</LocalizedText>
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  titleColor,
  actionColor,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  titleColor?: string;
  actionColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const theme = getCommunityTokens(mode, isLiquidGlass);
  const type = theme.notifications.type.overline;
  return (
    <View style={[styles.sectionHeader, style]}>
      <LocalizedText style={[styles.sectionTitle, { color: titleColor ?? theme.colors.textSecondary, fontSize: type.size, lineHeight: type.lineHeight, fontWeight: type.weight as '800', letterSpacing: type.letterSpacing }]}>{title}</LocalizedText>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} style={styles.sectionAction}>
          <LocalizedText style={{ color: actionColor ?? theme.colors.primary, fontSize: 13, fontWeight: '800' }}>{actionLabel}</LocalizedText>
          <Ionicons name="chevron-forward" size={13} color={actionColor ?? theme.colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ProgressBar({
  progress,
  color = '#8BCBFF',
  height,
}: {
  progress: number;
  color?: string;
  height?: 6 | 7 | 8;
}) {
  const { mode, isLiquidGlass, tokens } = useTheme();
  const barHeight = height ?? getCommunityTokens(mode, isLiquidGlass).notifications.size.progressHeight;
  const gradientColors: [string, string] = color === '#8BCBFF' ? [tokens.gradients.primary[0], tokens.gradients.primary[1]] : [color, color];
  const value = Math.max(0, Math.min(100, progress));
  const animatedProgress = useSharedValue(value);
  React.useEffect(() => { animatedProgress.value = withTiming(value, { duration: 280 }); }, [animatedProgress, value]);
  const fillStyle = useAnimatedStyle(() => ({ width: animatedProgress.value + '%' }));
  return (
    <View style={{ height: barHeight, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.10)' }}>
      <Animated.View style={[{ height: '100%', borderRadius: 999, overflow: 'hidden' }, fillStyle]}><LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} /></Animated.View>
    </View>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  tone = 'accent',
  onPress,
  textColor,
  subtitleColor,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  tone?: Tone;
  onPress: () => void;
  textColor?: string;
  subtitleColor?: string;
}) {
  const { mode, isLiquidGlass } = useTheme();
  const theme = getCommunityTokens(mode, isLiquidGlass);
  const type = theme.notifications.type;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={subtitle ? title + '. ' + subtitle : title} android_ripple={{ color: 'rgba(180,215,245,0.12)' }} style={({ pressed }) => [styles.listRow, pressed && styles.cardPressed, pressed && styles.cardPressedScale]}>
      <IconTile icon={icon} color={toneColors[tone].fg} size="M" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <LocalizedText style={{ color: textColor ?? theme.colors.text, fontSize: type.rowTitle.size, lineHeight: type.rowTitle.lineHeight, fontWeight: type.rowTitle.weight as '700' }}>{title}</LocalizedText>
        {subtitle ? <LocalizedText style={{ color: subtitleColor ?? theme.colors.textMuted, fontSize: type.subtitle.size, lineHeight: type.subtitle.lineHeight, marginTop: 3 }}>{subtitle}</LocalizedText> : null}
      </View>
      <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
    </Pressable>
  );
}

export function Skeleton({ width = '100%', height = 12, radius = 8 }: { width?: number | string; height?: number; radius?: number }) {
  const opacity = useSharedValue(0.35);
  React.useEffect(() => {
    opacity.value = withRepeat(withSequence(
      withTiming(0.75, { duration: 700, easing: Easing.inOut(Easing.ease) }),
      withTiming(0.35, { duration: 700, easing: Easing.inOut(Easing.ease) }),
    ), -1, false);
  }, [opacity]);
  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: 'rgba(255,255,255,0.14)' }, animatedStyle]} />;
}

export function Toast({ message, tone = 'accent' }: { message: string; tone?: Tone }) {
  const t = toneColors[tone];
  const { mode, isLiquidGlass } = useTheme();
  const colors = getCommunityTokens(mode, isLiquidGlass).colors;
  return (
    <View pointerEvents="none" style={styles.toastPosition} accessibilityRole="alert">
      <View style={[styles.toast, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.fg }} />
        <LocalizedText style={{ color: colors.text, fontSize: 14, fontWeight: '600', flex: 1 }}>{message}</LocalizedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1 },
  card: { width: '100%', borderWidth: 1, overflow: 'hidden', borderCurve: 'continuous' },
  cardPressed: { backgroundColor: 'rgba(180,215,245,0.08)' },
  cardPressedScale: { transform: [{ scale: 0.97 }] },
  iconButtonPressed: { opacity: 0.84, transform: [{ scale: 0.95 }] },
  header: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 10 },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.45 },
  headerSubtitle: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 0.9 },
  sectionAction: { minHeight: 34, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(139,203,255,0.10)', borderWidth: 1, borderColor: 'rgba(139,203,255,0.20)' },
  listRow: { minHeight: 68, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4 },
  toastPosition: { position: 'absolute', top: 54, left: 16, right: 16, zIndex: 200 },
  toast: { minHeight: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#102139' },
});
