import { ProfileRecord, UserProfile, WorkoutSession } from '../types';

/**
 * Профиль, по которому надо считать зоны и калории тренировки: её владелец, а не тот, кто
 * сейчас выбран. Если владельца нет (старая запись без профиля) или его удалили, берётся
 * активный профиль.
 */
export function profileForSession(
  session: Pick<WorkoutSession, 'profileId'>,
  profiles: ProfileRecord[],
  active: UserProfile | null,
): UserProfile | null {
  if (session.profileId !== undefined) {
    const owner = profiles.find((p) => p.id === session.profileId);
    if (owner) return owner;
  }
  return active;
}
