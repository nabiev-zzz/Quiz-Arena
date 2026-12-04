import React from 'react';
import { BlurView } from 'expo-blur';
import {
  StyleProp,
  Platform,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  bordered?: boolean;
  shadowed?: boolean;
};

export default function GlassSurface({
  children,
  style,
  intensity,
  bordered = true,
  shadowed = true,
}: Props) {
  const { tokens, isLiquidGlass, isDark } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: tokens.colors.surfaceGlass,
          ...(isLiquidGlass && shadowed ? {
            shadowColor: isDark ? '#000000' : '#6B8AA5',
            shadowOpacity: isDark ? 0.28 : 0.12,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 10 },
            elevation: 5,
          } : {}),
          borderColor: bordered ? tokens.colors.glassBorder : 'transparent',
          borderWidth: bordered ? 1 : 0,
        },
        style,
      ]}
    >
      {isLiquidGlass && Platform.OS !== 'android' ? (
        <BlurView
          pointerEvents="none"
          intensity={intensity ?? 58}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {isLiquidGlass ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.highlight]} />
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    borderRadius: 24,
  },
  highlight: {
    height: '42%',
    backgroundColor: 'rgba(255,255,255,0.025)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  content: {
    zIndex: 1,
  },
});
