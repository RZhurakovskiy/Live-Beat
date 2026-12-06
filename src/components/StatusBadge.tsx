import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { fonts, radii, spacing } from '../theme';
import { useTheme } from '../themeContext';

/** Тон бейджа: цвет фона и текста. */
export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'selection';

interface Props {
  label: string;
  tone?: BadgeTone;
  /**
   * Маленькая точка перед текстом. В макетах она есть у бейджей живого состояния
   * («GPS · Сильный») и её нет у статичных («ГОТОВ К СТАРТУ»).
   */
  dot?: boolean;
  style?: ViewStyle;
}

const TONES = {
  neutral: { background: 'surfaceAlt', text: 'textSecondary' },
  success: { background: 'successSurface', text: 'green' },
  warning: { background: 'warningSurface', text: 'amber' },
  danger: { background: 'dangerSurface', text: 'danger' },
  selection: { background: 'selectionSurface', text: 'selection' },
} as const;

/**
 * Бейдж-ярлык в правом верхнем углу экранов: ПОИСК, НАЙДЕНО, ОШИБКА, ГОТОВ К СТАРТУ,
 * «GPS · Сильный», ТРЕНИРОВКА ЗАВЕРШЕНА и так далее.
 */
export function StatusBadge({ label, tone = 'neutral', dot = false, style }: Props) {
  const { colors } = useTheme();
  const palette = TONES[tone];
  const textColor = colors[palette.text];
  return (
    <View style={[styles.pill, { backgroundColor: colors[palette.background] }, style]}>
      {dot && <View style={[styles.dot, { backgroundColor: textColor }]} />}
      <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
