import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import { MAX_PROFILES } from '../db/profileMigration';
import type { RootStackScreenProps } from '../navigation/types';
import { useProfileStore } from '../store/profileStore';
import { fonts, radii, spacing } from '../theme';
import { createThemedStyles, useTheme } from '../themeContext';
import { refreshWeekWidget } from '../widget/widgetTaskHandler';
import type { ProfileRecord } from '../types';

/** Подпись под именем: возраст и вес. */
function profileSummary(profile: ProfileRecord): string {
  return `${profile.age} лет · ${profile.weightKg} кг`;
}

/**
 * «Кто тренируется?»: показывается при запуске, если на устройстве больше одного профиля.
 * Выбранный профиль становится активным, дальше обычный выбор режима.
 */
export function ChooseProfileScreen({ navigation }: RootStackScreenProps<'ChooseProfile'>) {
  const { colors } = useTheme();
  const styles = useStyles();
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeId);
  const switchProfile = useProfileStore((s) => s.switchProfile);
  const [busy, setBusy] = useState(false);

  /** Делает профиль активным и переходит к выбору режима. */
  async function choose(profile: ProfileRecord) {
    if (busy) return;
    setBusy(true);
    try {
      if (profile.id !== activeId) {
        await switchProfile(profile.id);
        refreshWeekWidget();
      }
      // navigate, а не replace: с выбора режима можно вернуться и выбрать другого.
      navigation.navigate('SensorMode');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Кто тренируется?" subtitle="Зоны пульса и калории считаются по выбранному профилю." />
        {profiles.map((profile) => (
          <TouchableOpacity
            key={profile.id}
            accessibilityRole="button"
            accessibilityLabel={`${profile.name}, ${profileSummary(profile)}`}
            style={[styles.card, profile.id === activeId && styles.cardActive]}
            activeOpacity={0.75}
            disabled={busy}
            onPress={() => choose(profile)}
          >
            <View style={[styles.avatar, { backgroundColor: profile.color }]}>
              <Text style={styles.avatarLetter}>{profile.name.trim().charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={1}>{profile.name}</Text>
              <Text style={styles.summary}>{profileSummary(profile)}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        ))}
        {profiles.length < MAX_PROFILES ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Добавить профиль"
            style={styles.add}
            activeOpacity={0.75}
            disabled={busy}
            onPress={() => navigation.navigate('Profile', { mode: 'new' })}
          >
            <Ionicons accessible={false} name="add" size={20} color={colors.accentStart} />
            <Text style={styles.addLabel}>Добавить профиль</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  content: { gap: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 72,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cardActive: { borderColor: colors.accentStart },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#0A0A0A', fontFamily: fonts.extrabold, fontSize: 18 },
  copy: { flex: 1, gap: 2 },
  name: { color: colors.textPrimary, fontFamily: fonts.bold, fontSize: 17 },
  summary: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 13 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 56,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  addLabel: { color: colors.accentStart, fontFamily: fonts.bold, fontSize: 15 },
}));
