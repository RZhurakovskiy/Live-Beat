/** Палитра тёмной темы. */
const dark = {
  background: '#0A0A0B',
  surface: '#141517',
  surfaceAlt: '#1E1F23',
  border: '#2A2B31',

  green: '#2FD673',
  accentStart: '#FF8A3D',
  accentEnd: '#FF3B5C',
  selection: '#FF3B5C',
  danger: '#FF3B5C',
  amber: '#FFB23D',
  blue: '#3E9BFF',
  /** Цвета иконок состояний. Одинаковы в обеих темах, чтобы значки не меняли вид со сменой оформления. */
  iconAmber: '#FFB23D',
  iconBlue: '#3E9BFF',
  iconDanger: '#FF3B5C',

  textPrimary: '#F4F5F6',
  textSecondary: '#9B9BA3',
  textMuted: '#8B8C96',

  successSurface: '#142C20',
  warningSurface: '#2B2416',
  dangerSurface: '#331519',
  infoSurface: '#152232',
  selectionSurface: '#331519',
  pauseOverlay: 'rgba(10, 10, 11, 0.94)',
  mapControl: 'rgba(20, 21, 23, 0.92)',
  imageOutline: '#FFFFFF1A',
};

export type ThemeColors = typeof dark;
export type ThemeScheme = 'dark' | 'light';
export type ThemePreference = ThemeScheme | 'system';

/** Цвета поверхностей, текста и состояний для обеих тем. */
export const palettes: Record<ThemeScheme, ThemeColors> = {
  dark,
  light: {
    background: '#F6F5F3',
    surface: '#FFFFFF',
    surfaceAlt: '#EBE9E6',
    border: '#D8D4CF',
    /** Акцент, выделение и цвета иконок совпадают с тёмной темой; зелёный темнее — яркий плохо читается на белом. */
    green: '#168A4A',
    accentStart: '#FF8A3D',
    accentEnd: '#FF3B5C',
    selection: '#FF3B5C',
    danger: '#B01F45',
    amber: '#754700',
    blue: '#205DA3',
    iconAmber: '#FFB23D',
    iconBlue: '#3E9BFF',
    iconDanger: '#FF3B5C',
    textPrimary: '#201D1B',
    textSecondary: '#534D48',
    textMuted: '#625C56',
    successSurface: '#E1F2E9',
    warningSurface: '#FAEFDA',
    dangerSurface: '#FBE6EB',
    infoSurface: '#E5EFFA',
    selectionSurface: '#FFF0F2',
    pauseOverlay: 'rgba(246, 245, 243, 0.96)',
    mapControl: 'rgba(255, 255, 255, 0.94)',
    imageOutline: '#0000001A',
  },
};

/** Фирменный градиент кнопок с белой подписью. */
export const accentGradient = ['#BA4609', '#B91E50'] as const;
export const onAccentColor = '#FFFFFF';
export const onBrightColor = '#20100C';

/** Тон баннера состояния. */
export type BannerTone = 'info' | 'warning' | 'danger';

export const THEME_PREFERENCE_FLAG = 'theme_preference';

/** Тёмная тема остаётся исходной для новых и обновлённых установок. */
export function readThemePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'system' ? value : 'dark';
}

/** При отсутствии системной темы используем исходную палитру приложения. */
export function resolveThemeScheme(preference: ThemePreference, systemScheme: string | null | undefined): ThemeScheme {
  if (preference !== 'system') return preference;
  return systemScheme === 'light' ? 'light' : 'dark';
}

/**
 * Начертания Manrope. Шрифт задаётся в каждом стиле явно: в RN 0.86 глобальная
 * подмена шрифта через `Text.render` не работает (tech-stack.md).
 */
export const fonts = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

/** Шкала отступов. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Радиусы скругления. */
export const radii = {
  sm: 12,
  md: 18,
  lg: 24,
  /** Кнопки, чипы и сегменты. */
  button: 10,
  /** Круглые элементы и бейджи. */
  pill: 999,
} as const;

/** Готовые текстовые стили для крупных цифр, заголовков и подписей. */
export const typography = {
  hero: { fontFamily: fonts.extrabold, fontSize: 56, fontWeight: '800' as const },
  title: { fontFamily: fonts.extrabold, fontSize: 28, fontWeight: '800' as const },
  heading: { fontFamily: fonts.bold, fontSize: 20, fontWeight: '700' as const },
  body: { fontFamily: fonts.medium, fontSize: 15, fontWeight: '500' as const },
  label: { fontFamily: fonts.bold, fontSize: 12, fontWeight: '700' as const },
  caption: { fontFamily: fonts.semibold, fontSize: 12, fontWeight: '600' as const },
};
