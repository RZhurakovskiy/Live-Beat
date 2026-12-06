import { createThemedStyles } from '../themeContext';
import { StyleSheet, Text, View } from 'react-native';
import { useProfileStore } from '../store/profileStore';
import { fonts, radii, spacing } from '../theme';
import { BrandLogo } from './BrandLogo';
import { BadgeTone, StatusBadge } from './StatusBadge';

interface Props {
  /** Бейдж состояния справа. Без него шапка это просто логотип. */
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
  /** Не показывать метку активного профиля (экран, где создаётся другой профиль). */
  hideProfile?: boolean;
}

/**
 * Шапка экрана: логотип LiveBeat слева, справа метка активного профиля (когда их несколько)
 * и бейдж состояния.
 */
export function ScreenHeader({ badge, badgeTone = 'neutral', badgeDot = false, hideProfile = false }: Props) {
  const styles = useStyles();
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeId);
  const active = profiles.length > 1 && !hideProfile ? profiles.find((p) => p.id === activeId) : undefined;
  return (
    <View style={styles.header}>
      <BrandLogo />
      <View style={styles.right}>
        {active ? (
          <View accessible accessibilityLabel={`Профиль: ${active.name}`} style={styles.profile}>
            <View style={[styles.profileDot, { backgroundColor: active.color }]} />
            <Text style={styles.profileName} numberOfLines={1}>{active.name}</Text>
          </View>
        ) : null}
        {badge ? <StatusBadge label={badge} tone={badgeTone} dot={badgeDot} /> : null}
      </View>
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
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 140,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
  },
  profileDot: { width: 8, height: 8, borderRadius: 4 },
  profileName: { color: colors.textPrimary, fontFamily: fonts.semibold, fontSize: 12, flexShrink: 1 },
}));
