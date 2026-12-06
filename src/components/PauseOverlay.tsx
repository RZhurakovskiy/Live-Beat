import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, spacing, typography } from '../theme';
import { GradientButton } from './GradientButton';

interface Props {
  elapsed: string;
  description?: string;
  onResume: () => void;
  onFinish: () => void;
  finishing?: boolean;
}

/**
 * Оверлей паузы: «Продолжить» или «Завершить тренировку». В макетах на активной
 * тренировке нет кнопки завершения, удержание кнопки только ставит на паузу.
 * Поэтому решение принимается здесь, на паузе, и заодно тренировку нельзя
 * закончить одним случайным нажатием.
 */
export function PauseOverlay({ elapsed, description = 'Пульс и маршрут сейчас не записываются.', onResume, onFinish, finishing }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.overlay}>
      <View style={styles.card}>
        <View style={styles.icon}>
          <Ionicons name="pause" size={30} color={colors.textPrimary} />
        </View>
        <Text style={styles.title}>Пауза</Text>
        <Text style={styles.elapsed}>{elapsed}</Text>
        <Text style={styles.hint}>{description}</Text>

        <View style={styles.actions}>
          <GradientButton label="Продолжить" onPress={onResume} />
          <GradientButton label="Завершить тренировку" onPress={onFinish} variant="outline" loading={finishing} />
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.pauseOverlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.sm,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  elapsed: {
    color: colors.textPrimary,
    fontFamily: fonts.extrabold,
    fontSize: 40,
    fontWeight: '800',
  },
  hint: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
  },
}));
