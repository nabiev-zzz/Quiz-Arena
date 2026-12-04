import { LocalizedText } from '../../i18n/LocalizedText';
﻿import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text as NativeText,
  ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeContext';
import { getCommunityTokens } from '../../theme/communityTokens';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export default function GlassButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
}: Props) {
  const { mode, isDark, isLiquidGlass, tokens } = useTheme();
  const palette = getCommunityTokens(mode, isLiquidGlass).notifications;
  const inactive = disabled || loading;

  const contentColor = isLiquidGlass
    ? (isDark ? '#F4F8FC' : '#172638')
    : variant === 'primary' ? '#FFFFFF' : tokens.colors.text;
  const glassButtonBackground = isDark ? palette.colors.headerAccentSurface : 'rgba(255,255,255,0.64)';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.wrapper,
        {
          minHeight: tokens.component.buttonHeight,
          borderRadius: palette.radius.header,
          opacity: inactive ? tokens.opacity.disabled : 1,
          transform: [{ scale: pressed && !inactive ? 0.95 : 1 }],
          borderWidth: 1,
          borderColor: variant === 'primary' ? palette.colors.headerAccentBorder : palette.colors.headerBorder,
          backgroundColor: isLiquidGlass
            ? (variant === 'primary' ? glassButtonBackground : palette.colors.headerButton)
            : variant === 'primary' ? 'transparent' : tokens.colors.surfaceElevated,
          shadowColor: isDark ? '#000000' : '#405A70',
          shadowOpacity: isLiquidGlass ? (inactive ? 0.06 : (isDark ? 0.48 : 0.24)) : 0.06,
          shadowRadius: isLiquidGlass ? (pressed && !inactive ? 5 : 16) : 5,
          shadowOffset: { width: 0, height: isLiquidGlass ? (pressed && !inactive ? 2 : 9) : 2 },
          elevation: isLiquidGlass ? (pressed && !inactive ? 3 : 10) : 1,
        },
        style,
      ]}
    >
      {variant === 'primary' && !isLiquidGlass ? (
        <LinearGradient
          colors={[...tokens.gradients.primary]}
          style={styles.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <LocalizedText style={[styles.label, { color: contentColor }]}>
              {title}
            </LocalizedText>
          )}
        </LinearGradient>
      ) : loading ? (
        <ActivityIndicator color={tokens.colors.primary} />
      ) : (
        <LocalizedText style={[styles.label, { color: contentColor }]}>
          {title}
        </LocalizedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    overflow: 'hidden',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 14,
    letterSpacing: 0.1,
    fontWeight: '800',
  },
});
