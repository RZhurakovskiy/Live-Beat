import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { countProfileSessions, setFlag } from '../db/database';
import { MAX_PROFILES } from '../db/profileMigration';
import type { RootStackParamList } from '../navigation/types';
import { ONBOARDING_DONE_FLAG } from '../onboarding';
import { useProfileStore } from '../store/profileStore';
import { useSessionStore } from '../store/sessionStore';
import { fonts, radii, spacing } from '../theme';
import { createThemedStyles, useTheme } from '../themeContext';
import { refreshWeekWidget } from '../widget/widgetTaskHandler';
import type { ProfileRecord } from '../types';
import { SectionCard } from './SectionCard';

/** Что спрашиваем при удалении: профиль и сколько у него тренировок. */
interface DeleteRequest {
  profile: ProfileRecord;
  sessionCount: number;
}

/**
 * Раздел «Профили» в настройках: список профилей устройства, смена активного, добавление,
 * удаление с вопросом про тренировки и сброс последнего профиля. Пока идёт тренировка, активный
 * профиль менять и удалять нельзя: она записывается под ним.
 */
export function ProfilesSection() {
  const { colors } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeId);
  const switchProfile = useProfileStore((s) => s.switchProfile);
  const deleteProfile = useProfileStore((s) => s.deleteProfile);
  const resetProfile = useProfileStore((s) => s.resetProfile);
  const workoutRunning = useSessionStore((s) => s.activeWorkout !== null);
  const [request, setRequest] = useState<DeleteRequest | null>(null);

  /** Показывает ошибку операции с профилем. */
  function fail(error: unknown) {
    Alert.alert('Не получилось', error instanceof Error ? error.message : 'Попробуйте ещё раз.');
  }

  /** Делает профиль активным. */
  async function choose(profile: ProfileRecord) {
    if (profile.id === activeId) return;
    if (workoutRunning) {
      Alert.alert('Идёт тренировка', 'Сменить профиль можно после её завершения.');
      return;
    }
    try {
      await switchProfile(profile.id);
      refreshWeekWidget();
    } catch (error) {
      fail(error);
    }
  }

  /** Спрашивает, что делать с тренировками, или сразу удаляет пустой профиль после подтверждения. */
  async function askDelete(profile: ProfileRecord) {
    if (workoutRunning && profile.id === activeId) {
      Alert.alert('Идёт тренировка', 'Профиль, под которым идёт тренировка, удалить нельзя.');
      return;
    }
    try {
      setRequest({ profile, sessionCount: await countProfileSessions(profile.id) });
    } catch (error) {
      fail(error);
    }
  }

  /** Удаляет профиль: тренировки уходят вместе с ним или к профилю `moveTo`. */
  async function confirmDelete(moveTo?: number) {
    const current = request;
    setRequest(null);
    if (!current) return;
    try {
      await deleteProfile(current.profile.id, moveTo);
      refreshWeekWidget();
    } catch (error) {
      fail(error);
    }
  }

  /** Сброс последнего профиля с подтверждением; после него открывается приветствие. */
  function askReset() {
    if (workoutRunning) {
      Alert.alert('Идёт тренировка', 'Сбросить профиль можно после её завершения.');
      return;
    }
    Alert.alert(
      'Сбросить профиль?',
      'Параметры профиля будут удалены. Тренировки останутся и достанутся следующему созданному профилю.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сбросить',
          style: 'destructive',
          onPress: async () => {
            try {
              await resetProfile();
              refreshWeekWidget();
              await setFlag(ONBOARDING_DONE_FLAG, '');
              navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
            } catch (error) {
              fail(error);
            }
          },
        },
      ],
    );
  }

  const others = request ? profiles.filter((p) => p.id !== request.profile.id) : [];
  const single = profiles.length === 1;

  return (
    <SectionCard label="ПРОФИЛИ НА ТЕЛЕФОНЕ">
      {profiles.map((profile, index) => {
        const active = profile.id === activeId;
        return (
          <View key={profile.id} style={[styles.row, index > 0 && styles.divider]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={active ? `${profile.name}, активный профиль` : `Выбрать профиль ${profile.name}`}
              style={styles.main}
              activeOpacity={0.75}
              onPress={() => choose(profile)}
            >
              <View style={[styles.avatar, { backgroundColor: profile.color }]}>
                <Text style={styles.avatarLetter}>{profile.name.trim().charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.copy}>
                <Text style={styles.name} numberOfLines={1}>{profile.name}</Text>
                <Text style={styles.summary}>{profile.age} лет · {profile.weightKg} кг</Text>
              </View>
              {active ? <Ionicons accessible={false} name="checkmark-circle" size={20} color={colors.green} /> : null}
            </TouchableOpacity>
            {!single ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Удалить профиль ${profile.name}`}
                hitSlop={10}
                style={styles.trash}
                onPress={() => askDelete(profile)}
              >
                <Ionicons accessible={false} name="trash-outline" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}

      {profiles.length < MAX_PROFILES ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Добавить профиль"
          style={styles.add}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Profile', { mode: 'new', from: 'setup' })}
        >
          <Ionicons accessible={false} name="add" size={18} color={colors.accentStart} />
          <Text style={styles.addLabel}>Добавить профиль</Text>
        </TouchableOpacity>
      ) : null}
      {single ? (
        <TouchableOpacity accessibilityRole="button" style={styles.reset} activeOpacity={0.75} onPress={askReset}>
          <Text style={styles.resetLabel}>Сбросить профиль</Text>
        </TouchableOpacity>
      ) : null}

      <Modal
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        visible={request !== null}
        onRequestClose={() => setRequest(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setRequest(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <Text style={styles.dialogTitle}>Удалить профиль «{request?.profile.name}»?</Text>
            {request && request.sessionCount > 0 ? (
              <>
                <Text style={styles.dialogText}>Тренировок у профиля: {request.sessionCount}. Что с ними сделать?</Text>
                {others.map((p) => (
                  <TouchableOpacity key={p.id} style={styles.option} activeOpacity={0.75} onPress={() => confirmDelete(p.id)}>
                    <Text style={styles.optionLabel}>Передать профилю «{p.name}»</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={styles.option} activeOpacity={0.75} onPress={() => confirmDelete()}>
                  <Text style={[styles.optionLabel, styles.danger]}>Удалить вместе с профилем</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={styles.option} activeOpacity={0.75} onPress={() => confirmDelete()}>
                <Text style={[styles.optionLabel, styles.danger]}>Удалить</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.option} activeOpacity={0.75} onPress={() => setRequest(null)}>
              <Text style={styles.optionLabel}>Отмена</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </SectionCard>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#0A0A0A', fontFamily: fonts.extrabold, fontSize: 16 },
  copy: { flex: 1, gap: 2 },
  name: { color: colors.textPrimary, fontFamily: fonts.bold, fontSize: 16 },
  summary: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 13 },
  trash: { padding: spacing.xs },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    marginTop: spacing.sm,
    borderRadius: radii.button,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  addLabel: { color: colors.accentStart, fontFamily: fonts.bold, fontSize: 14 },
  reset: { alignItems: 'center', paddingVertical: spacing.md },
  resetLabel: { color: colors.danger, fontFamily: fonts.semibold, fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.lg, gap: spacing.sm },
  dialogTitle: { color: colors.textPrimary, fontFamily: fonts.bold, fontSize: 18 },
  dialogText: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  option: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.button,
  },
  optionLabel: { color: colors.textPrimary, fontFamily: fonts.semibold, fontSize: 15 },
  danger: { color: colors.danger },
}));
