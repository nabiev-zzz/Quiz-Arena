import React, {
  createContext,
  useContext,
  useMemo,
} from 'react';

import { useAppSettings } from '../context/AppSettingsContext';
import {
  themeTokens,
  type ThemeMode,
  type ThemeTokens,
} from './tokens';

interface ThemeContextValue {
  mode: ThemeMode;
  visualStyle: 'classic' | 'liquid-glass';
  isLiquidGlass: boolean;
  isDark: boolean;
  tokens: ThemeTokens;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(
  undefined,
);

export function ThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { theme, visualStyle } = useAppSettings();

  const value = useMemo<ThemeContextValue>(() => {
    const isLiquidGlass = visualStyle === 'liquid-glass';
    const base = themeTokens[theme];
    const glassColors = isLiquidGlass ? (theme === 'dark' ? {
      ...base.colors,
      background: '#07111F',
      backgroundSecondary: '#0B1930',
      surface: 'rgba(16,31,51,0.88)',
      surfaceElevated: 'rgba(20,41,67,0.92)',
      surfaceGlass: 'rgba(16,31,51,0.94)',
      text: '#F5F7FA',
      textSecondary: '#B8C0CC',
      textMuted: '#818A98',
      textInverse: '#101827',
      border: 'rgba(255,255,255,0.08)',
      borderStrong: 'rgba(255,255,255,0.14)',
      glassBorder: 'rgba(255,255,255,0.14)',
      inputBackground: 'rgba(16,31,51,0.82)',
    } : {
      ...base.colors,
      background: '#FFFFFF',
      backgroundSecondary: '#F5F6F8',
      surface: 'rgba(255,255,255,0.88)',
      surfaceElevated: 'rgba(255,255,255,0.96)',
      surfaceGlass: 'rgba(255,255,255,0.90)',
      text: '#151A22',
      textSecondary: '#4C5665',
      textMuted: '#7C8795',
      border: 'rgba(21,32,48,0.07)',
      borderStrong: 'rgba(21,32,48,0.12)',
      glassBorder: 'rgba(21,32,48,0.10)',
      inputBackground: 'rgba(245,246,248,0.92)',
    }) : {
      ...base.colors,
      // Classic mode uses fully opaque surfaces and ordinary borders everywhere.
      surfaceGlass: base.colors.surface,
      glassBorder: base.colors.border,
    };
    return {
      mode: theme, visualStyle, isLiquidGlass,
      isDark: theme === 'dark',
      tokens: { ...base, colors: glassColors } as ThemeTokens,
    };
  }, [theme, visualStyle]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error(
      'useTheme ThemeProvider ichida ishlatilishi kerak.',
    );
  }

  return context;
}