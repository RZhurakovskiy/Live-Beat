import { accentGradient, onAccentColor, palettes, readThemePreference, resolveThemeScheme } from '../theme';
import type { ThemeScheme } from '../theme';

function luminance(hex: string) {
  const channels = hex.slice(1).match(/.{2}/g)!.map((part) => parseInt(part, 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('записанный выбор темы сохраняет смысл, отсутствующее и неизвестное значения дают тёмную тему', () => {
  expect(readThemePreference('light')).toBe('light');
  expect(readThemePreference('system')).toBe('system');
  expect(readThemePreference('dark')).toBe('dark');
  expect(readThemePreference('unknown')).toBe('dark');
  expect(readThemePreference(null)).toBe('dark');
});

test('явная тема применяется независимо от системы, системная следует за телефоном', () => {
  expect(resolveThemeScheme('light', 'dark')).toBe('light');
  expect(resolveThemeScheme('dark', 'light')).toBe('dark');
  expect(resolveThemeScheme('system', 'light')).toBe('light');
  expect(resolveThemeScheme('system', 'dark')).toBe('dark');
  expect(resolveThemeScheme('system', null)).toBe('dark');
});

test.each<ThemeScheme>(['dark', 'light'])('проверяет контраст мелких подписей в теме %s', (scheme) => {
  const colors = palettes[scheme];
  for (const text of [colors.textPrimary, colors.textSecondary, colors.textMuted]) {
    for (const surface of [colors.background, colors.surface, colors.surfaceAlt]) {
      expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Акцент выделения одинаков в обеих темах (красный #FF3B5C), на светлой плашке он даёт около 3:1:
  // достаточно для значков и рамок, но не для мелкого текста.
  expect(contrast(colors.selection, colors.selectionSurface)).toBeGreaterThanOrEqual(scheme === 'dark' ? 4.5 : 3);
});

test('белая подпись читается на обоих краях градиента кнопки', () => {
  for (const stop of accentGradient) {
    expect(contrast(onAccentColor, stop)).toBeGreaterThanOrEqual(4.5);
  }
});
