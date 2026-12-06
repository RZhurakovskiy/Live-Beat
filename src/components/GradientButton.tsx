import { createThemedStyles, useTheme } from '../themeContext';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, GestureResponderEvent, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { accentGradient, fonts, onAccentColor, radii, spacing, typography } from '../theme';

interface Props {
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'filled' | 'outline';
  style?: ViewStyle;
}

/**
 * Кнопка приложения: залитая градиентом бренда или обведённая (`outline`). Пока
 * идёт `loading`, вместо подписи крутилка, и кнопка не нажимается.
 */
export function GradientButton({ label, onPress, disabled, loading, variant = 'filled', style }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (variant === 'outline') {
    return (
      <TouchableOpacity
        style={[styles.outline, style]}
        onPress={onPress}
        disabled={disabled || loading}
        activeOpacity={0.75}
      >
        {loading ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={styles.outlineLabel}>{label}</Text>}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity onPress={onPress} disabled={disabled || loading} activeOpacity={0.85} style={style}>
      <LinearGradient
        colors={accentGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.filled, disabled && styles.disabled]}
      >
        {loading ? <ActivityIndicator color={onAccentColor} /> : <Text style={styles.filledLabel}>{label}</Text>}
      </LinearGradient>
    </TouchableOpacity>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  filled: {
    minHeight: 56,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  disabled: {
    opacity: 0.5,
  },
  filledLabel: {
    color: onAccentColor,
    fontFamily: fonts.bold,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  outline: {
    minHeight: 56,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  outlineLabel: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: typography.body.fontSize,
    fontWeight: '700',
    textAlign: 'center',
  },
}));
