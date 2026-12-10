import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeName = 'obsidian' | 'oled' | 'daylight';

interface ThemeContextValue {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
  ambientGlow: boolean;
  setAmbientGlow: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(() => {
    const saved = localStorage.getItem('fenow2g_theme');
    if (saved === 'obsidian' || saved === 'oled' || saved === 'daylight') return saved;
    return 'obsidian';
  });

  const [ambientGlow, setAmbientGlowState] = useState<boolean>(() => {
    const saved = localStorage.getItem('fenow2g_ambient');
    return saved === null ? true : saved === '1';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const setTheme = (next: ThemeName) => {
    setThemeState(next);
    localStorage.setItem('fenow2g_theme', next);
  };

  const setAmbientGlow = (enabled: boolean) => {
    setAmbientGlowState(enabled);
    localStorage.setItem('fenow2g_ambient', enabled ? '1' : '0');
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, ambientGlow, setAmbientGlow }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
