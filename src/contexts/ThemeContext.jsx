import React, { createContext, useCallback, useContext, useEffect, useMemo } from 'react';

const THEME_STORAGE_KEY = 'ipl_auction_theme';

const ThemeContext = createContext({
  theme: 'dark',
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = 'dark';
    root.classList.add('dark');
    root.classList.remove('light');

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', '#080b14');
    }

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    } catch {
      // Best effort
    }
  }, []);

  const setTheme = useCallback(() => {}, []);
  const toggleTheme = useCallback(() => {}, []);

  const value = useMemo(
    () => ({
      theme: 'dark',
      isDark: true,
      setTheme,
      toggleTheme,
    }),
    [setTheme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}
