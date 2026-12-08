import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';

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
  danger: string;
  success: string;
  badgeBg: string;
}

const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#080B12',
  surface: '#0E131F',
  surfaceAlt: '#151B2B',
  card: '#111726',
  border: 'rgba(255,255,255,0.10)',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  accent: '#F5B301',
  accentText: '#0B0F1A',
  primary: '#2563EB',
  primaryText: '#FFFFFF',
  danger: '#EF4444',
  success: '#10B981',
  badgeBg: 'rgba(255,255,255,0.06)',
};

const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#F3F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#E9EEF7',
  card: '#FFFFFF',
  border: 'rgba(15,23,42,0.12)',
  text: '#0F172A',
  textMuted: '#475569',
  accent: '#D97706',
  accentText: '#FFFFFF',
  primary: '#1D4ED8',
  primaryText: '#FFFFFF',
  danger: '#DC2626',
  success: '#059669',
  badgeBg: 'rgba(15,23,42,0.06)',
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
