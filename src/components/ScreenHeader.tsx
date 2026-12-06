import { createThemedStyles } from '../themeContext';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../theme';
import { BrandLogo } from './BrandLogo';
import { BadgeTone, StatusBadge } from './StatusBadge';

interface Props {
  /** Бейдж состояния справа. Без него шапка это просто логотип. */
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
}

/** Шапка экрана: логотип LiveBeat слева и бейдж состояния справа. */
export function ScreenHeader({ badge, badgeTone = 'neutral', badgeDot = false }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <BrandLogo />
      {badge ? <StatusBadge label={badge} tone={badgeTone} dot={badgeDot} /> : null}
    </View>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
}));
