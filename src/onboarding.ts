/**
 * Ключ флага в app_flags: «интро уже показано». Лежит в отдельном модуле, чтобы
 * App.tsx мог прочитать его при старте, не подтягивая за собой экран.
 */
export const ONBOARDING_DONE_FLAG = 'onboarding_done';

interface LaunchState {
  profileLoaded: boolean;
  hasProfile: boolean;
  seenWelcome: boolean;
  hasWorkoutToRestore: boolean;
}

/** Выбирает экран запуска с учётом профиля, приветствия и незавершённой тренировки. */
export function resolveInitialRoute({ profileLoaded, hasProfile, seenWelcome, hasWorkoutToRestore }: LaunchState) {
  if (!profileLoaded || hasWorkoutToRestore) return 'Tabs';
  if (hasProfile) return 'SensorMode';
  return seenWelcome ? 'Profile' : 'Welcome';
}
