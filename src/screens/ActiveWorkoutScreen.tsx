import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { connectAndSubscribe } from '../ble/connectionManager';
import { HeartRateChart } from '../components/HeartRateChart';
import { HoldButton } from '../components/HoldButton';
import { PauseOverlay } from '../components/PauseOverlay';
import { RouteMap } from '../components/RouteMap';
import { ScreenHeader } from '../components/ScreenHeader';
import { StateBanner } from '../components/StateBanner';
import { IntervalPanel, RestPanel } from '../components/TimerPanel';
import { StatTile } from '../components/StatTile';
import { ZoneLegend } from '../components/ZoneLegend';

import { stopOutdoorTracking } from '../location/backgroundLocation';
import { RootStackScreenProps } from '../navigation/types';
import { useProfileStore } from '../store/profileStore';
import { usePlannedRouteStore } from '../store/plannedRouteStore';
import { useSessionStore } from '../store/sessionStore';
import { BannerTone, fonts, radii, spacing, typography } from '../theme';
import { computeActiveCalories, formatKcal, totalCalories } from '../utils/calories';
import { formatDistanceKm, formatDuration, formatPace, formatSpeed } from '../utils/format';
import { paceSecPerKm, totalRouteDistanceMeters } from '../utils/geo';
import { getHrZone, profileMaxHr } from '../utils/heartRateZones';
import { generateId } from '../utils/id';
import { activityOf } from '../workout/activities';
import { markDraftFinished } from '../workout/workoutDraft';
import { buildWorkoutSession } from '../workout/workoutSession';
import { beginWorkoutService, endWorkoutService } from '../workout/workoutService';
import { workoutElapsedMs, workoutElapsedSec } from '../workout/workoutTime';

type Props = RootStackScreenProps<'ActiveWorkout'>;

// Вибро-сигнал целевой зоны: сразу, как пульс вышел из зоны, и дальше не чаще раза в
// 20 с. Выше зоны два коротких импульса, ниже один длинный, чтобы различать без
// взгляда на экран.
const ALERT_COOLDOWN_MS = 20000;
const PATTERN_ABOVE = [0, 120, 80, 120];
const PATTERN_BELOW = [0, 400];

// Баннер показывается один, по старшинству: потеря связи важнее потери контакта с
// кожей, а обе важнее ожидания GPS.
type BannerKey = 'sensor-lost' | 'no-contact' | 'gps-waiting';

const BANNERS: Record<
  BannerKey,
  { tone: BannerTone; title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  'sensor-lost': {
    tone: 'warning',
    title: 'Датчик потерян - переподключаемся…',
    subtitle: 'Убедитесь, что датчик находится в радиусе действия',
    icon: 'warning-outline',
  },
  'no-contact': {
    tone: 'danger',
    title: 'Нет контакта с кожей - пульс не записывается',
    subtitle: 'Поправьте нагрудный ремень',
    icon: 'alert-circle-outline',
  },
  'gps-waiting': {
    tone: 'info',
    title: 'Ожидание GPS-сигнала…',
    subtitle: 'Маршрут начнёт записываться после обнаружения спутников',
    icon: 'location-outline',
  },
};

/**
 * Экран идущей тренировки: крупный пульс и зона, карта (улица) или график пульса
 * (дорожка), плитки показателей, кнопка паузы с удержанием. Держит экран включённым,
 * подаёт вибро-сигнал целевой зоны и показывает баннеры состояний, каждый со своей
 * деградацией содержимого.
 */
export function ActiveWorkoutScreen({ navigation }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useStyles();
  useKeepAwake();
  const workout = useSessionStore((s) => s.activeWorkout);
  const startedAt = workout?.startedAt;
  const sensorMode = workout?.sensorMode;
  const connectionStatus = useSessionStore((s) => s.connectionStatus);
  const sensorContact = useSessionStore((s) => s.sensorContact);
  const connectedDevice = useSessionStore((s) => s.connectedDevice);
  const endWorkout = useSessionStore((s) => s.endWorkout);
  const pauseWorkout = useSessionStore((s) => s.pauseWorkout);
  const resumeWorkout = useSessionStore((s) => s.resumeWorkout);
  const startRest = useSessionStore((s) => s.startRest);
  const stopRest = useSessionStore((s) => s.stopRest);
  const planned = usePlannedRouteStore((s) => s.route);
  const loadPlanned = usePlannedRouteStore((s) => s.load);
  const plannedLoaded = usePlannedRouteStore((s) => s.loaded);

  useEffect(() => {
    if (startedAt === undefined) return;
    void beginWorkoutService();
    const { connectionStatus: status, lastKnownDevice } = useSessionStore.getState();
    if (sensorMode === 'withSensor' && status === 'disconnected' && lastKnownDevice) {
      void connectAndSubscribe(lastKnownDevice.id, lastKnownDevice.name).catch(() => {});
    }
  }, [startedAt, sensorMode]);

  // Тренировку могли восстановить после выгрузки, минуя экран режима: тогда маршрут из
  // базы ещё не прочитан.
  useEffect(() => {
    if (!plannedLoaded) loadPlanned();
  }, [plannedLoaded, loadPlanned]);

  const profile = useProfileStore((s) => s.profile);
  // useState: часы экрана. Тикают раз в секунду и обязаны перерисовывать таймер и
  // пересчитывать зону, поэтому это состояние, а не ref.
  const [now, setNow] = useState(Date.now());
  // useState: пока тренировка завершается, кнопка на оверлее паузы показывает загрузку.
  const [finishing, setFinishing] = useState(false);
  // useRef, а не useState: учёт кулдауна вибро-сигнала, на экране его не видно.
  // Эффект ниже читает и меняет эти значения на каждом тике часов. Будь они
  // состоянием, каждая запись перерисовывала бы экран, на который смотрят на бегу,
  // а эффекту пришлось бы зависеть от них и перезапускаться от собственных записей.
  const outOfRangeRef = useRef(false);
  const lastAlertAtRef = useRef(0);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const durationSec = workout ? workoutElapsedSec(workout, now) : 0;
  const elapsed = formatDuration(durationSec);
  // Часы таймеров: активное время без пауз, как у timerCoach, чтобы экран и сигналы не
  // расходились.
  const activeMs = workout ? workoutElapsedMs(workout, now) : 0;
  const activity = activityOf(workout?.mode ?? 'outdoor');
  const hasGps = !!workout && activity.hasGps;
  const showsSpeed = activity.speed === 'speed';
  const paused = workout?.pausedAt != null;
  const distanceMeters = hasGps ? totalRouteDistanceMeters(workout!.route) : undefined;
  const pace = hasGps ? paceSecPerKm(distanceMeters ?? 0, durationSec) : undefined;
  // useMemo: расчёт идёт по всему маршруту и пульсу, а экран перерисовывается каждую секунду от часов.
  // Активные калории зависят только от записанного, и пересчитываем их, когда оно прибавилось;
  // покой, который к ним добавляется до полных, растёт со временем и считается на каждом кадре.
  const activeCalories = useMemo(() => {
    if (!workout) return undefined;
    return computeActiveCalories({
      mode: workout.mode,
      hrSamples: workout.hrSamples,
      route: workout.route,
      pauses: workout.pauses,
      profile,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.mode, workout?.hrSamples, workout?.route, workout?.pauses, profile]);
  const calories =
    activeCalories !== undefined && profile ? totalCalories(activeCalories, profile.weightKg, durationSec) : undefined;

  const samples = workout?.hrSamples;
  // Средний пульс с начала тренировки. Макеты показывают его на активном экране, а
  // раньше он считался только в итогах.
  const avgBpm = useMemo(() => {
    if (!samples?.length) return null;
    return Math.round(samples.reduce((sum, s) => sum + s.bpm, 0) / samples.length);
  }, [samples]);
  const lastRecordedBpm = samples?.length ? samples[samples.length - 1].bpm : null;

  const maxHr = profile ? profileMaxHr(profile) : null;
  const liveBpm = workout?.currentBpm ?? null;
  const zoneResult = maxHr && liveBpm !== null ? getHrZone(liveBpm, maxHr) : null;
  const zone = zoneResult?.zone;
  const zoneColor = zone
    ? scheme === 'light'
      ? [colors.blue, colors.green, colors.amber, '#8E3B13', colors.danger][zone.index - 1]
      : zone.color
    : zoneResult ? colors.textMuted : colors.accentStart;

  const targetRange = workout?.targetZoneRange ?? null;
  const currentZoneIndex = zoneResult?.zone?.index ?? 0;
  const inTargetRange =
    !targetRange || liveBpm === null || (currentZoneIndex >= targetRange.min && currentZoneIndex <= targetRange.max);
  const targetDirection: 'above' | 'below' | null = !targetRange || inTargetRange
    ? null
    : currentZoneIndex > targetRange.max
      ? 'above'
      : 'below';

  useEffect(() => {
    if (!targetRange || !workout || paused) return;

    if (inTargetRange) {
      outOfRangeRef.current = false;
      return;
    }

    const nowMs = Date.now();
    const justLeftRange = !outOfRangeRef.current;
    const cooldownElapsed = nowMs - lastAlertAtRef.current > ALERT_COOLDOWN_MS;
    if (justLeftRange || cooldownElapsed) {
      Vibration.vibrate(targetDirection === 'above' ? PATTERN_ABOVE : PATTERN_BELOW);
      lastAlertAtRef.current = nowMs;
    }
    outOfRangeRef.current = true;
    // Зависимость `!!workout`, а не `workout`: эффекту важно, идёт ли тренировка, а
    // объект тренировки новый на каждом пакете пульса.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, inTargetRange, targetDirection, targetRange, paused, !!workout]);

  if (!workout) return null;

  const withSensor = workout.sensorMode === 'withSensor';
  const linkDown = withSensor && connectionStatus !== 'connected';
  const noContact = withSensor && !linkDown && sensorContact === 'lost';
  // На улице, а в треке ещё ни одной точки: спутники пока не найдены.
  const gpsWaiting = hasGps && workout.route.length === 0;
  const banner: BannerKey | null = paused
    ? null
    : linkDown
      ? 'sensor-lost'
      : noContact
        ? 'no-contact'
        : gpsWaiting
          ? 'gps-waiting'
          : null;

  const handleFinish = async () => {
    if (finishing) return;
    setFinishing(true);
    try {
      const endedAt = Date.now();
      const session = buildWorkoutSession(generateId(), workout, profile, endedAt);

      await markDraftFinished(workout, session.id, endedAt);
      if (hasGps) await stopOutdoorTracking().catch(() => {});
      endWorkout();
      await endWorkoutService();
      navigation.replace('WorkoutSummary', { session });
    } catch {
      Alert.alert('Не удалось открыть итоги', 'Тренировка остаётся на паузе. Попробуйте завершить её ещё раз.');
    } finally {
      setFinishing(false);
    }
  };

  const gpsBadge = hasGps
    ? gpsWaiting
      ? { label: 'GPS · Поиск', tone: 'warning' as const }
      : { label: 'GPS · Сильный', tone: 'success' as const }
    : undefined;

  return (
    <SafeAreaView style={styles.safe}>
      {banner && <StateBanner {...BANNERS[banner]} />}

      <View style={styles.body}>
        <ScreenHeader hideBack badge={gpsBadge?.label} badgeTone={gpsBadge?.tone} badgeDot={!!gpsBadge} />

        <ScrollView
          contentContainerStyle={[styles.content, !withSensor && !hasGps && styles.indoorContent]}
          showsVerticalScrollIndicator={false}
        >
          {withSensor ? (
            <View style={styles.bpmBlock}>
              {noContact ? (
                <View style={styles.bpmPlaceholder} />
              ) : (
                <Text style={[styles.bpmValue, linkDown && styles.bpmStale]}>
                  {liveBpm ?? lastRecordedBpm ?? '--'}
                </Text>
              )}
              <Text style={styles.bpmUnit}>BPM</Text>

              {noContact ? (
                <View style={[styles.zonePill, styles.zonePillMuted]}>
                  <Text style={styles.zoneTextMuted}>Вне зон интенсивности</Text>
                </View>
              ) : zoneResult ? (
                <View
                  style={[
                    styles.zonePill,
                    { backgroundColor: `${zoneColor}26` },
                    linkDown && styles.zonePillMuted,
                  ]}
                >
                  <View style={[styles.zoneDot, { backgroundColor: linkDown ? colors.textMuted : zoneColor }]} />
                  <Text style={[styles.zoneText, { color: linkDown ? colors.textMuted : zoneColor }]}>
                    {zoneResult.zone ? `Зона ${zoneResult.zone.index} · ${zoneResult.zone.label}` : 'Вне зон интенсивности'}
                  </Text>
                </View>
              ) : null}

              {connectedDevice && !linkDown && (
                <View style={styles.deviceRow}>
                  <Ionicons name="bluetooth" size={13} color={colors.textMuted} />
                  <Text style={styles.deviceText}>{connectedDevice.name} подключён</Text>
                </View>
              )}

              {targetDirection && !noContact && (
                <Text style={styles.targetWarning}>
                  {targetDirection === 'above' ? '↓ Пульс выше цели, сбавь темп' : '↑ Пульс ниже цели, добавь темп'}
                </Text>
              )}
            </View>
          ) : (
            <View style={styles.elapsedBlock}>
              {!hasGps && <Text style={styles.elapsedActivity}>{activity.sessionTitle}</Text>}
              <Text
                style={[styles.elapsedValue, !hasGps && styles.indoorElapsed]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.45}
                accessibilityLabel={`Время тренировки ${elapsed}`}
              >
                {elapsed}
              </Text>
              <Text style={styles.elapsedLabel} accessible={false}>Время тренировки</Text>
            </View>
          )}

          {zoneResult && <ZoneLegend activeIndex={zoneResult.zone?.index ?? null} />}

          {workout.interval && <IntervalPanel interval={workout.interval} activeMs={activeMs} />}
          {activity.timer === 'rest' && (
            <RestPanel
              rest={workout.restTimer}
              activeMs={activeMs}
              onStart={(sec) => startRest(sec, activeMs)}
              onStop={stopRest}
            />
          )}

          {!withSensor && hasGps && (
            <View style={styles.tiles}>
              <StatTile icon="navigate-outline" value={formatDistanceKm(distanceMeters)} label="дистанция, км" />
              {showsSpeed ? (
                <StatTile icon="speedometer-outline" value={formatSpeed(pace, distanceMeters)} label="км/ч" />
              ) : (
                <StatTile icon="speedometer-outline" value={formatPace(pace, distanceMeters)} label="темп /км" />
              )}
            </View>
          )}

          {hasGps ? (
            gpsWaiting && !planned ? (
              // Коротко: что случилось и почему, уже объяснил баннер сверху, а бейдж в
              // шапке повторяет «GPS · Поиск». Длинная фраза здесь была третьим повтором
              // и к тому же переносилась, оставляя «GPS» одиноким у левого края.
              <View style={styles.mapPlaceholder}>
                <Ionicons name="map-outline" size={30} color={colors.textMuted} />
                <Text style={styles.mapPlaceholderText}>Ждём спутники</Text>
              </View>
            ) : (
              <RouteMap
                route={workout.route}
                title={planned ? `${activity.sessionTitle} · ${planned.name}` : activity.sessionTitle}
                height={160}
                planned={planned?.points}
                live
              />
            )
          ) : withSensor ? (
            <HeartRateChart samples={workout.hrSamples} color={zoneColor} maxHr={maxHr} title="Пульс за тренировку" />
          ) : null}

          {withSensor && (
            <View style={styles.tiles}>
              <StatTile icon="time-outline" value={elapsed} label="время" />
              {hasGps ? (
                <StatTile icon="navigate-outline" value={formatDistanceKm(distanceMeters)} label="дистанция, км" />
              ) : (
                <StatTile icon="flame-outline" value={calories !== undefined ? formatKcal(calories) : '—'} label="калории" />
              )}
            </View>
          )}

          {/* Без контакта с кожей производные числа были бы устаревшими, поэтому
              макеты их убирают, а не показывают застывшее значение. */}
          {withSensor && !noContact && (
            <View style={styles.tiles}>
              <StatTile icon="heart-outline" value={avgBpm != null ? String(avgBpm) : '—'} label="ср. пульс" />
              {hasGps ? (
                showsSpeed ? (
                  <StatTile icon="speedometer-outline" value={formatSpeed(pace, distanceMeters)} label="км/ч" />
                ) : (
                  <StatTile icon="speedometer-outline" value={formatPace(pace, distanceMeters)} label="темп /км" />
                )
              ) : (
                <StatTile
                  icon="pulse-outline"
                  value={zoneResult?.zone ? `Зона ${zoneResult.zone.index}` : '—'}
                  label="текущая зона"
                />
              )}
            </View>
          )}

          {/* Виды с GPS показывают дистанцию вместо калорий в первой строке, поэтому калории
              отдельной строкой: по скорости они от пульса не зависят и остаются и без контакта. */}
          {hasGps && (withSensor || calories !== undefined) && (
            <View style={styles.tiles}>
              <StatTile icon="flame-outline" value={calories !== undefined ? formatKcal(calories) : '—'} label="калории" />
              {withSensor && !noContact && (
                <StatTile
                  icon="pulse-outline"
                  value={zoneResult?.zone ? `Зона ${zoneResult.zone.index}` : '—'}
                  label="текущая зона"
                />
              )}
            </View>
          )}
        </ScrollView>

        <HoldButton label="УДЕРЖИВАЙТЕ ДЛЯ ПАУЗЫ" icon="pause" onHold={pauseWorkout} />
      </View>

      {paused && (
        <PauseOverlay
          elapsed={elapsed}
          description={withSensor ? undefined : 'Время на паузе не входит в тренировку.'}
          onResume={resumeWorkout}
          onFinish={handleFinish}
          finishing={finishing}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  content: {
    gap: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  indoorContent: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.xl,
  },
  elapsedBlock: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  elapsedActivity: {
    ...typography.heading,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  bpmBlock: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  elapsedValue: {
    ...typography.hero,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  indoorElapsed: {
    fontSize: 88,
  },
  elapsedLabel: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  bpmValue: {
    ...typography.hero,
    color: colors.textPrimary,
    fontSize: 88,
    lineHeight: 96,
  },
  bpmStale: {
    color: colors.textMuted,
  },
  bpmPlaceholder: {
    width: 120,
    height: 26,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceAlt,
    marginTop: spacing.xxl,
    marginBottom: spacing.lg,
  },
  bpmUnit: {
    color: colors.textSecondary,
    fontFamily: fonts.bold,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: -spacing.sm,
  },
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  zonePillMuted: {
    backgroundColor: colors.surfaceAlt,
  },
  zoneDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  zoneText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
  zoneTextMuted: {
    color: colors.textMuted,
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  deviceText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  targetWarning: {
    color: colors.amber,
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  mapPlaceholder: {
    height: 160,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  // Выравнивание и отступы остаются страховкой: если на узком экране или с крупным
  // системным шрифтом текст всё же перенесётся, строки встанут по центру, а не к краю.
  mapPlaceholderText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
}));
