import { AppState } from 'react-native';
import { clearWorkoutDraft, loadWorkoutDraft, saveFinishedWorkout, saveWorkoutDraft } from '../db/database';
import { startOutdoorTracking, stopOutdoorTracking } from '../location/backgroundLocation';
import { useProfileStore } from '../store/profileStore';
import { ActiveWorkout, useSessionStore } from '../store/sessionStore';
import type { WorkoutSession } from '../types';
import { generateId } from '../utils/id';
import { decodeWorkoutDraft, encodeWorkoutDraft, WorkoutDraft } from './workoutDraftCodec';
import { activityOf } from './activities';
import { buildWorkoutSession } from './workoutSession';

const SAVE_INTERVAL_MS = 10000;

let lastSavedAt = 0;
let started = false;
let finalized = false;
let lastWrite = Promise.resolve();

/** Записывает состояния по порядку, включая паузу и итог поверх предыдущего автосохранения. */
function enqueueDraftWrite(write: () => Promise<void>): Promise<void> {
  const next = lastWrite.then(write);
  lastWrite = next.catch(() => {});
  return next;
}

/** Идущая тренировка в формате черновика. */
function toDraft(workout: ActiveWorkout): WorkoutDraft {
  const profileId = useProfileStore.getState().activeId;
  return {
    mode: workout.mode,
    sensorMode: workout.sensorMode,
    startedAt: workout.startedAt,
    hrSamples: workout.hrSamples,
    route: workout.route,
    targetZoneRange: workout.targetZoneRange,
    pausedMs: workout.pausedMs,
    pausedAt: workout.pausedAt,
    pauses: workout.pauses,
    interval: workout.interval,
    status: 'active',
    finishedAt: null,
    ...(profileId !== null ? { profileId } : {}),
  };
}

/** Ставит актуальный снимок тренировки в очередь автосохранения. */
function saveNow(): void {
  const workout = useSessionStore.getState().activeWorkout;
  if (!workout || finalized) return;
  const draft = encodeWorkoutDraft(toDraft(workout));
  lastSavedAt = Date.now();
  void enqueueDraftWrite(() => saveWorkoutDraft(draft)).catch(() => { lastSavedAt = 0; });
}

/**
 * Пишет черновик при старте, смене состояния паузы и уходе в фон. Во время записи
 * сохраняет новые показания примерно раз в десять секунд.
 */
export function startWorkoutDraftAutosave(): void {
  if (started) return;
  started = true;

  useSessionStore.subscribe((state, previous) => {
    const workout = state.activeWorkout;
    if (!workout || workout === previous.activeWorkout) return;
    const isNew = !previous.activeWorkout || previous.activeWorkout.startedAt !== workout.startedAt;
    if (isNew) finalized = false;
    if (isNew || workout.pausedAt !== previous.activeWorkout?.pausedAt || Date.now() - lastSavedAt >= SAVE_INTERVAL_MS) {
      saveNow();
    }
  });

  AppState.addEventListener('change', (next) => {
    if (next !== 'active') saveNow();
  });
}

/**
 * Вызывается, когда тренировка закончена. В базе её ещё нет (сохраняют или
 * отбрасывают её на экране итогов), поэтому до тех пор черновик остаётся
 * единственной копией.
 */
export async function markDraftFinished(workout: ActiveWorkout, sessionId: string, finishedAt: number): Promise<void> {
  finalized = true;
  const draft = encodeWorkoutDraft({ ...toDraft(workout), status: 'finished', finishedAt, sessionId });
  try {
    await enqueueDraftWrite(() => saveWorkoutDraft(draft));
  } catch (error) {
    finalized = false;
    throw error;
  }
}

/**
 * Что нашлось при старте: ничего, недоконченная тренировка (`active`) или
 * законченная, но ещё не сохранённая (`finished`).
 */
export type DraftRestore = { kind: 'none' } | { kind: 'active' } | { kind: 'finished'; session: WorkoutSession };

/**
 * При старте приложения возвращает тренировку, посреди которой приложение
 * выгрузили, а если она уже была закончена, то тренировку, ждущую сохранения на
 * экране итогов. Уличной тренировке заново запускает запись маршрута.
 */
export async function restoreWorkoutDraft(): Promise<DraftRestore> {
  if (useSessionStore.getState().activeWorkout) return { kind: 'active' };
  const json = await loadWorkoutDraft().catch(() => null);
  if (!json) return { kind: 'none' };

  const draft = decodeWorkoutDraft(json, Date.now());
  if (!draft) {
    await clearWorkoutDraft().catch(() => {});
    return { kind: 'none' };
  }

  // Черновик принадлежит профилю, под которым шла тренировка: выбираем его до сборки итогов,
  // чтобы зоны, калории и запись в историю были у владельца.
  const profileState = useProfileStore.getState();
  if (
    draft.profileId !== undefined &&
    draft.profileId !== profileState.activeId &&
    profileState.profiles.some((p) => p.id === draft.profileId)
  ) {
    await profileState.switchProfile(draft.profileId).catch(() => {});
  }

  if (draft.status === 'finished' && draft.finishedAt !== null) {
    finalized = true;
    const session = buildWorkoutSession(
      draft.sessionId ?? generateId(),
      draft,
      useProfileStore.getState().profile,
      draft.finishedAt,
    );
    useSessionStore.getState().setSensorMode(draft.sensorMode);
    if (activityOf(draft.mode).hasGps) void stopOutdoorTracking().catch(() => {});
    return { kind: 'finished', session };
  }

  useSessionStore.getState().restoreWorkout(draft);
  if (activityOf(draft.mode).hasGps) startOutdoorTracking().catch(() => {});
  return { kind: 'active' };
}

/** Сохраняет итоги и освобождает черновик после последней записи в очереди. */
export async function saveWorkoutToHistory(session: WorkoutSession): Promise<void> {
  await enqueueDraftWrite(() => saveFinishedWorkout(session));
  finalized = false;
}

/** Удаляет черновик, когда пользователь подтверждает отказ от сохранения. */
export async function discardWorkoutDraft(): Promise<void> {
  await enqueueDraftWrite(clearWorkoutDraft);
  finalized = false;
}
