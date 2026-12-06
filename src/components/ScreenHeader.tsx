import { createThemedStyles, useTheme } from '../themeContext';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, spacing } from '../theme';
import { BadgeTone, StatusBadge } from './StatusBadge';

interface Props {
  /** Бейдж состояния справа. Без него шапка это просто логотип. */
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
  /**
   * Точка перед LIVEBEAT. На кадрах интро макет рисует её зелёной, на тренировке и
   * в истории оранжевой, поэтому это пропс, а не константа.
   */
  dotColor?: string;
}

/** Шапка экрана: логотип LIVEBEAT слева и бейдж состояния справа. */
export function ScreenHeader({ badge, badgeTone = 'neutral', badgeDot = false, dotColor }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <View style={[styles.brandDot, { backgroundColor: dotColor ?? colors.accentStart }]} />
        <Text style={styles.brandName}>LIVEBEAT</Text>
      </View>
      {badge ? <StatusBadge label={badge} tone={badgeTone} dot={badgeDot} /> : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  brandName: {
    color: colors.textPrimary,
    fontFamily: fonts.extrabold,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
}));
