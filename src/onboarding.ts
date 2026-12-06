/**
 * Ключ флага в app_flags: «интро уже показано». Лежит в отдельном модуле, чтобы
 * App.tsx мог прочитать его при старте, не подтягивая за собой экран.
 */
export const ONBOARDING_DONE_FLAG = 'onboarding_done';

interface LaunchState {
  profileLoaded: boolean;
  hasProfile: boolean;
  /** Сколько профилей на устройстве: при нескольких перед выбором режима спрашивается, кто тренируется. */
  profileCount?: number;
  seenWelcome: boolean;
  workoutToRestore: 'none' | 'active' | 'finished';
}

/** Выбирает экран запуска с учётом профиля, приветствия и незавершённой тренировки. */
export function resolveInitialRoute({
  profileLoaded,
  hasProfile,
  profileCount = hasProfile ? 1 : 0,
  seenWelcome,
  workoutToRestore,
}: LaunchState) {
  if (workoutToRestore === 'active') return 'ActiveWorkout';
  if (workoutToRestore === 'finished') return 'WorkoutSummary';
  if (!profileLoaded) return 'Tabs';
  if (hasProfile) return profileCount > 1 ? 'ChooseProfile' : 'SensorMode';
  return seenWelcome ? 'Profile' : 'Welcome';
}
