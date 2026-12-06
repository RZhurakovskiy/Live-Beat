import { createContext, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { palettes, resolveThemeScheme } from './theme';
import type { ThemeColors, ThemePreference, ThemeScheme } from './theme';

interface ThemeSettings {
  preference: ThemePreference;
  selectPreference: (preference: ThemePreference) => Promise<void>;
}

interface Theme extends ThemeSettings {
  scheme: ThemeScheme;
  colors: ThemeColors;
}

const ThemeContext = createContext<Theme | null>(null);

/** Пересчитывает палитру при выборе темы и при системном переключении. */
export function ThemeProvider({ preference, selectPreference, children }: ThemeSettings & { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const scheme = resolveThemeScheme(preference, systemScheme);
  useEffect(() => {
    Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
  }, [preference]);

  const theme = useMemo(
    () => ({ scheme, colors: palettes[scheme], preference, selectPreference }),
    [scheme, preference, selectPreference],
  );
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('Для экрана требуется ThemeProvider');
  return theme;
}

/** Готовит стили обеих тем один раз. Это важно для экранов с живыми показаниями. */
export function createThemedStyles<T>(createStyles: (colors: ThemeColors) => T) {
  const styles = { dark: createStyles(palettes.dark), light: createStyles(palettes.light) };
  return function useThemedStyles() {
    return styles[useTheme().scheme];
  };
}
