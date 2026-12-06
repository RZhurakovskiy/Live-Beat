import { create } from 'zustand';
import {
  createProfile as dbCreateProfile,
  deleteProfileRecord,
  resetLastProfile,
  getActiveProfileId,
  listProfiles,
  NewProfile,
  saveProfile,
  setActiveProfileId,
  updateProfileRecord,
} from '../db/database';
import { ProfileRecord, UserProfile } from '../types';
import { profileForSession } from '../utils/profileLookup';

interface ProfileState {
  /** Параметры активного профиля: по ним считаются зоны и калории. `null`, пока профиля нет. */
  profile: UserProfile | null;
  /** Все профили устройства в порядке списка. */
  profiles: ProfileRecord[];
  /** Идентификатор активного профиля. */
  activeId: number | null;
  /** Профили уже прочитаны из базы (даже если их там нет). */
  loaded: boolean;
  loadProfile: () => Promise<void>;
  /** Сохраняет параметры активного профиля (создаёт первый, если профилей нет). */
  updateProfile: (profile: UserProfile) => Promise<void>;
  /** Добавляет профиль. Активным он не становится. */
  createProfile: (input: NewProfile) => Promise<ProfileRecord>;
  /** Правит имя, цвет и параметры любого профиля. */
  updateProfileById: (profile: ProfileRecord) => Promise<void>;
  /** Делает профиль активным. */
  switchProfile: (id: number) => Promise<void>;
  /** Удаляет профиль; тренировки удаляются или передаются профилю `moveSessionsTo`. */
  deleteProfile: (id: number, moveSessionsTo?: number) => Promise<void>;
  /** Сбрасывает последний профиль: после этого в приложении нет ни одного. */
  resetProfile: () => Promise<void>;
}

/** Записи идут по очереди, если поля в настройках сохраняются одно за другим. */
let lastProfileWrite = Promise.resolve();

/** Ставит операцию в общую очередь записей и возвращает её результат. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const write = lastProfileWrite.then(task);
  lastProfileWrite = write.then(
    () => {},
    () => {},
  );
  return write;
}

/** Сводка состояния по списку и активному идентификатору. */
function snapshot(profiles: ProfileRecord[], activeId: number | null) {
  const active = profiles.find((p) => p.id === activeId) ?? null;
  return { profiles, activeId: active?.id ?? null, profile: active };
}

/** Стор профилей устройства: список, активный профиль, создание, правка, удаление, переключение. */
export const useProfileStore = create<ProfileState>((set) => {
  /** Перечитывает список и активный профиль из базы. */
  const reload = async () => {
    const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
    set({ ...snapshot(profiles, activeId), loaded: true });
  };

  return {
    profile: null,
    profiles: [],
    activeId: null,
    loaded: false,

    loadProfile: reload,

    updateProfile: (profile) =>
      enqueue(async () => {
        await saveProfile(profile);
        await reload();
      }),

    createProfile: (input) =>
      enqueue(async () => {
        const created = await dbCreateProfile(input);
        await reload();
        return created;
      }),

    updateProfileById: (profile) =>
      enqueue(async () => {
        await updateProfileRecord(profile);
        await reload();
      }),

    switchProfile: (id) =>
      enqueue(async () => {
        await setActiveProfileId(id);
        await reload();
      }),

    deleteProfile: (id, moveSessionsTo) =>
      enqueue(async () => {
        await deleteProfileRecord(id, moveSessionsTo);
        await reload();
      }),

    resetProfile: () =>
      enqueue(async () => {
        await resetLastProfile();
        await reload();
      }),
  };
});

/**
 * Профиль владельца тренировки по его идентификатору: зоны и калории чужой записи считаются
 * по её владельцу, а не по тому, кто выбран сейчас. Без владельца отдаёт активный профиль.
 */
export function useSessionProfile(profileId: number | undefined): UserProfile | null {
  const profiles = useProfileStore((s) => s.profiles);
  const active = useProfileStore((s) => s.profile);
  return profileForSession({ profileId }, profiles, active);
}
