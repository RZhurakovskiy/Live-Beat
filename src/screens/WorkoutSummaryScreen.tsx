import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomCta } from '../components/BottomCta';
import { CalmDownCard } from '../components/CalmDownCard';
import { HeartRateChart } from '../components/HeartRateChart';
import { RecoveryCard } from '../components/RecoveryCard';
import { RouteMap } from '../components/RouteMap';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import { SessionZonesCard } from '../components/SessionZonesCard';
import { SplitsCard } from '../components/SplitsCard';
import { StatTile } from '../components/StatTile';
import { RootStackScreenProps } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { fonts, radii, spacing } from '../theme';
import { formatDistanceKm, formatDuration, formatPace, formatSessionDateTime, formatSpeed } from '../utils/format';
import { describeConfig, workBands } from '../utils/intervals';
import { recoveryState } from '../utils/recovery';
import { refreshWeekWidget } from '../widget/widgetTaskHandler';
import { activityOf } from '../workout/activities';
import { discardWorkoutDraft, saveWorkoutToHistory } from '../workout/workoutDraft';
import { useProfileStore } from '../store/profileStore';
import { profileMaxHr } from '../utils/heartRateZones';
import { activeFromTotal, formatKcal } from '../utils/calories';

type Props = RootStackScreenProps<'WorkoutSummary'>;

/**
 * Итоги тренировки и разбивка по зонам. Тренировки здесь ещё нет в базе: она лежит
 * в законченном черновике, пока не нажата одна из двух кнопок. Поэтому «Отбросить»
 * вообще возможно: «Сохранить тренировку» пишет её в базу, «Отбросить» выкидывает
 * (с подтверждением).
 */
export function WorkoutSummaryScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { session } = route.params;
  const activity = activityOf(session.mode);
  const profile = useProfileStore((s) => s.profile);
  // Из полных калорий выделяем активные: покой за время тренировки при весе из профиля.
  const activeKcal =
    session.caloriesKcal !== undefined && profile
      ? activeFromTotal(session.caloriesKcal, profile.weightKg, session.durationSec)
      : undefined;
  const hasGps = activity.hasGps;
  const hasHr = session.avgHr > 0;
  const hasCalories = session.caloriesKcal !== undefined;
  const probe = useSessionStore((s) => s.recoveryProbe);
  const clearRecoveryProbe = useSessionStore((s) => s.clearRecoveryProbe);
  // useState: пока сохраняем или отбрасываем, кнопки показывают загрузку.
  const [busy, setBusy] = useState(false);
  // useState: часы замера восстановления, от них перерисовывается обратный отсчёт.
  const [now, setNow] = useState(() => Date.now());

  // Замера нет, если приложение перезапустилось на этом экране: показаний за минуту
  // после остановки уже не вернуть, и карточка не показывается вовсе.
  const recovery = hasHr && probe ? recoveryState(probe, now) : null;
  const measuring = recovery?.state === 'measuring';

  useEffect(() => {
    if (!measuring) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [measuring]);

  const leave = () => {
    clearRecoveryProbe();
    navigation.reset({ index: 0, routes: [{ name: 'Tabs' }] });
  };

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Пульс восстановления попадает в сессию, только если минута уже прошла.
      await saveWorkoutToHistory(recovery?.state === 'done' ? { ...session, recovery: recovery.recovery } : session);
      refreshWeekWidget();
      leave();
    } catch {
      Alert.alert('Не удалось сохранить тренировку', 'Итоги остались в приложении. Попробуйте сохранить ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = () => {
    if (busy) return;
    Alert.alert(
      'Отбросить тренировку?',
      'Она не попадёт в историю. Отменить это действие нельзя.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Отбросить',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await discardWorkoutDraft();
              leave();
            } catch {
              Alert.alert('Не удалось отбросить тренировку', 'Попробуйте ещё раз.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader hideBack badge="ТРЕНИРОВКА ЗАВЕРШЕНА" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenTitle title="Отличная работа!" />

        <View style={styles.tiles}>
          {hasGps ? (
            <StatTile icon="navigate-outline" value={formatDistanceKm(session.distanceMeters)} label="дистанция, км" />
          ) : (hasHr || hasCalories) && (
            <StatTile
              icon="flame-outline"
              value={session.caloriesKcal !== undefined ? formatKcal(session.caloriesKcal) : '—'}
              label="калории"
            />
          )}
          <StatTile icon="time-outline" value={formatDuration(session.durationSec)} label="время" />
        </View>

        {hasHr && (
          <View style={styles.tiles}>
            <StatTile icon="heart-outline" value={String(session.avgHr)} label="ср. пульс" />
            {hasGps ? (
              <StatTile
                icon="flame-outline"
                value={session.caloriesKcal !== undefined ? formatKcal(session.caloriesKcal) : '—'}
                label="калории"
              />
            ) : (
              <StatTile icon="trending-up-outline" value={String(session.maxHr)} label="макс. пульс" />
            )}
          </View>
        )}

        {activeKcal !== undefined && (
          <Text style={styles.caloriesNote}>Из них активных ≈{activeKcal} ккал, остальное расход покоя.</Text>
        )}
        {hasCalories && (hasGps || hasHr) && activity.caloriesNote && (
          <Text style={styles.caloriesNote}>{activity.caloriesNote}</Text>
        )}

        {hasGps && session.route && session.route.length > 1 && (
          <RouteMap route={session.route} title={activity.sessionTitle} height={170} />
        )}

        {/* Дата под названием, а не рядом: полная дата «30 сентября 2026 г., 08:04»
            длинная и в одной строке не оставляла места подписи. */}
        <View style={styles.activityRow}>
          <Ionicons name={activity.icon as keyof typeof Ionicons.glyphMap} size={18} color={colors.accentStart} />
          <View style={styles.activityText}>
            <Text style={styles.activityLabel}>{activity.sessionTitle}</Text>
            <Text style={styles.activityDate}>{formatSessionDateTime(session.startedAt)}</Text>
          </View>
        </View>

        {hasGps && (
          <View style={styles.tiles}>
            {activity.speed === 'speed' ? (
              <StatTile icon="speedometer-outline" value={formatSpeed(session.avgPaceSecPerKm, session.distanceMeters)} label="ср. км/ч" />
            ) : (
              <StatTile icon="speedometer-outline" value={formatPace(session.avgPaceSecPerKm, session.distanceMeters)} label="темп /км" />
            )}
            {hasHr && <StatTile icon="trending-up-outline" value={String(session.maxHr)} label="макс. пульс" />}
            {!hasHr && session.caloriesKcal !== undefined && (
              <StatTile icon="flame-outline" value={formatKcal(session.caloriesKcal)} label="калории" />
            )}
          </View>
        )}

        {recovery && <RecoveryCard state={recovery} />}

        {hasGps && <SplitsCard session={session} />}

        {hasHr && activity.showsCalmDown && <CalmDownCard samples={session.hrSamples} />}

        {/* У интервальной тренировки график пульса с подсвеченной работой: видно, как
            пульс поднимается на отрезках и падает на отдыхе. */}
        {hasHr && session.interval && (
          <HeartRateChart
            samples={session.hrSamples}
            maxHr={profile ? profileMaxHr(profile) : null}
            title={`Пульс · работа подсвечена (${describeConfig(session.interval)})`}
            bands={workBands(session.interval, session.startedAt, session.pauses ?? [], session.endedAt)}
          />
        )}

        {hasHr && <SessionZonesCard samples={session.hrSamples} profileId={session.profileId} />}
      </ScrollView>

      <BottomCta
        label="Сохранить тренировку"
        onPress={handleSave}
        loading={busy}
        secondaryLabel="Отбросить"
        onSecondaryPress={handleDiscard}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  content: {
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  caloriesNote: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  activityText: {
    flex: 1,
    gap: 2,
  },
  activityLabel: {
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 14,
    fontWeight: '600',
  },
  activityDate: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
}));
