import { useNavigation } from '@react-navigation/native';
import { useEffect, useState, type ReactNode } from 'react';
import { createThemedStyles } from '../themeContext';
import { StyleSheet, Text, View } from 'react-native';
import { useProfileStore } from '../store/profileStore';
import { fonts, radii, spacing } from '../theme';
import { BackButton } from './BackButton';
import { BrandLogo } from './BrandLogo';
import { BadgeTone, StatusBadge } from './StatusBadge';

interface Props {
  /** Бейдж состояния справа. Без него шапка это просто логотип. */
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
  /** Не показывать метку активного профиля (экран, где создаётся другой профиль). */
  hideProfile?: boolean;
  /** Не показывать кнопку «назад» (идущая тренировка, итоги: выйти оттуда можно только кнопками экрана). */
  hideBack?: boolean;
  /** Действия экрана справа (поделиться, удалить). */
  right?: ReactNode;
}

/**
 * Шапка экрана: логотип LiveBeat слева, справа метка активного профиля (когда их несколько)
 * и бейдж состояния.
 */
export function ScreenHeader({ badge, badgeTone = 'neutral', badgeDot = false, hideProfile = false, hideBack = false, right }: Props) {
  const styles = useStyles();
  const navigation = useNavigation();
  // Состояние стека меняется без перерисовки этого экрана (вернулись на него, а он уже первый
  // в стеке), поэтому шапка сама пересчитывает кнопку при фокусе и смене состояния навигатора.
  const [, setStackVersion] = useState(0);
  useEffect(() => {
    const bump = () => setStackVersion((v) => v + 1);
    const targets = [navigation, navigation.getParent()].filter((t) => t != null);
    const unsubscribe = targets.flatMap((t) => [t.addListener('focus', bump), t.addListener('state', bump)]);
    return () => unsubscribe.forEach((off) => off());
  }, [navigation]);
  // Вкладки возвращают не между собой, а на экран стека под ними (выбор режима, выбор профиля).
  const backTarget = navigation.getState()?.type === 'tab' ? navigation.getParent() : navigation;
  const canGoBack = !hideBack && backTarget?.canGoBack() === true;
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeId);
  const active = profiles.length > 1 && !hideProfile ? profiles.find((p) => p.id === activeId) : undefined;
  return (
    <View style={styles.header}>
      <View style={styles.left}>
        {canGoBack ? <BackButton onPress={() => backTarget?.goBack()} /> : null}
        <BrandLogo />
      </View>
      <View style={styles.right}>
        {right}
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
    // Высота кнопки «назад»: шапка не прыгает между экранами с кнопкой и без неё.
    minHeight: 44,
  },
  left: { flexDirection: 'row', alignItems: 'center' },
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
