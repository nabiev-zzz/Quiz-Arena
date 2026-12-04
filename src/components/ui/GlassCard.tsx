import React from 'react';
import {
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import GlassSurface from './GlassSurface';
import { useTheme } from '../../theme/ThemeContext';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  radius?: number;
  intensity?: number;
};

export default function GlassCard({
  children,
  style,
  padding = 16,
  radius,
  intensity,
}: Props) {
  const { tokens, isLiquidGlass } = useTheme();

  return (
    <GlassSurface
      intensity={intensity}
      style={[
        styles.card,
        { borderColor: tokens.colors.glassBorder,
          padding,
          borderRadius: radius ?? tokens.radius.lg,
          shadowColor: tokens.shadows.card.color,
          shadowOpacity: isLiquidGlass ? tokens.shadows.card.opacity : 0.05,
          shadowRadius: isLiquidGlass ? tokens.shadows.card.radius : 5,
          shadowOffset: isLiquidGlass ? tokens.shadows.card.offset : { width: 0, height: 2 },
          elevation: isLiquidGlass ? tokens.shadows.card.elevation : 1,
        },
        style,
      ]}
    >
      {children}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderWidth: 1,
    borderColor: 'rgba(128, 140, 155, 0.12)',
  },
});
