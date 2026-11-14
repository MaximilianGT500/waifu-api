import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { readLocal, writeLocal } from '../utils/storage';
import { applyThemeColor } from '../utils/design';
import { MOTION_KEY, MotionPreference, applyMotion, parseMotionPreference, systemPrefersReducedMotion, watchSystemMotion } from '../utils/motion';
import { ACCENT_KEY, Accent, applyAccent, parseAccent } from '../utils/accent';
import { THEME_KEY, Theme, ResolvedTheme, parseTheme, resolveTheme, systemPrefersDark, watchSystemDark } from '../utils/theme';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  resolvedTheme: ResolvedTheme;
  motionEnabled: boolean;
  setMotionEnabled: (enabled: boolean) => void;
  accent: Accent;
  setAccent: (accent: Accent) => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [theme, setThemeState] = useState<Theme>(() => parseTheme(readLocal(THEME_KEY)));
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const resolvedTheme = resolveTheme(theme, systemDark);

  const [motion, setMotion] = useState<MotionPreference>(() => parseMotionPreference(readLocal(MOTION_KEY)));
  const [systemReduced, setSystemReduced] = useState(systemPrefersReducedMotion);
  const motionEnabled = motion === 'system' ? !systemReduced : motion === 'on';

  useEffect(() => watchSystemMotion(setSystemReduced), []);

  const [accent, setAccentState] = useState<Accent>(() => parseAccent(readLocal(ACCENT_KEY)));

  useEffect(() => {
    applyAccent(accent);
  }, [accent]);

  useEffect(() => {
    applyMotion(motionEnabled);
  }, [motionEnabled]);

  useEffect(() => watchSystemDark(setSystemDark), []);

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.toggle('dark', resolvedTheme !== 'light');
    root.classList.toggle('midnight', resolvedTheme === 'midnight');
    applyThemeColor(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    writeLocal(THEME_KEY, theme);
  }, [theme]);

  const value = useMemo(() => ({
    theme,
    setTheme: setThemeState,
    resolvedTheme,
    motionEnabled,
    setMotionEnabled: (enabled: boolean) => {
      const next = enabled ? 'on' : 'off';
      writeLocal(MOTION_KEY, next);
      setMotion(next);
    },
    accent,
    setAccent: (next: Accent) => {
      writeLocal(ACCENT_KEY, next);
      setAccentState(next);
    },
  }), [theme, resolvedTheme, motionEnabled, accent]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
