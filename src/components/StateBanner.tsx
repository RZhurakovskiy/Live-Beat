import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { BannerTone, fonts, spacing } from '../theme';

const TONES = {
  info: { surface: 'infoSurface', icon: 'iconBlue' },
  warning: { surface: 'warningSurface', icon: 'iconAmber' },
  danger: { surface: 'dangerSurface', icon: 'iconDanger' },
} as const;

interface Props {
  tone: BannerTone;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}

/**
 * Полоса во всю ширину над шапкой активной тренировки: что не так и что с этим
 * делать. Показывается по одной за раз, см. BANNERS в ActiveWorkoutScreen.
 */
export function StateBanner({ tone, title, subtitle, icon }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const palette = TONES[tone];
  return (
    <View style={[styles.banner, { backgroundColor: colors[palette.surface] }]}>
      <Ionicons name={icon} size={22} color={colors[palette.icon]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 1,
  },
}));
