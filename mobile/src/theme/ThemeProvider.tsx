import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
};

export interface ThemePalette {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceAlt: string;
  card: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  primary: string;
  primaryText: string;
  violet: string;
  danger: string;
  success: string;
  warning: string;
  badgeBg: string;
}

const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#080B14',
  surface: '#101827',
  surfaceAlt: '#131D2E',
  card: '#151F30',
  border: 'rgba(148,163,184,0.16)',
  text: '#FFFFFF',
  textMuted: '#94A3B8',
  accent: '#00D4FF',
  accentText: '#080B14',
  primary: '#00D4FF',
  primaryText: '#080B14',
  violet: '#8B5CF6',
  danger: '#EF4444',
  success: '#22C55E',
  warning: '#F59E0B',
  badgeBg: 'rgba(0,212,255,0.10)',
};

const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#F4F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#E9EEF7',
  card: '#FFFFFF',
  border: 'rgba(15,23,42,0.10)',
  text: '#0F172A',
  textMuted: '#475569',
  accent: '#0284C7',
  accentText: '#FFFFFF',
  primary: '#0284C7',
  primaryText: '#FFFFFF',
  violet: '#7C3AED',
  danger: '#DC2626',
  success: '#16A34A',
  warning: '#D97706',
  badgeBg: 'rgba(2,132,199,0.08)',
};

const STORAGE_KEY = 'ipl_auction_mobile_theme';

interface ThemeContextValue {
  mode: ThemeMode;
  colors: ThemePalette;
  isDark: boolean;
  setMode: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  colors: DARK_PALETTE,
  isDark: true,
  setMode: async () => {},
  toggleTheme: async () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(systemScheme === 'light' ? 'light' : 'dark');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') {
          setModeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setMode = async (next: ThemeMode) => {
    setModeState(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  };

  const toggleTheme = async () => {
    await setMode(mode === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider
      value={{
        mode,
        isDark: mode === 'dark',
        colors: mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE,
        setMode,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}

export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isLargeTablet = width >= 1024;
  const numColumns = isLargeTablet ? 3 : isTablet ? 2 : 1;
  return { width, height, isTablet, isLargeTablet, numColumns };
}
