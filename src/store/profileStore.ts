import { create } from 'zustand';
import { getProfile, saveProfile } from '../db/database';
import { UserProfile } from '../types';

interface ProfileState {
  profile: UserProfile | null;
  /** Профиль уже прочитан из базы (даже если его там нет). */
  loaded: boolean;
  loadProfile: () => Promise<void>;
  updateProfile: (profile: UserProfile) => Promise<void>;
}

/** Записи идут по очереди, если поля в настройках сохраняются одно за другим. */
let lastProfileWrite = Promise.resolve();

/** Стор локального профиля для настроек, калорий и зон пульса. */
export const useProfileStore = create<ProfileState>((set) => ({
  profile: null,
  loaded: false,

  loadProfile: async () => {
    const profile = await getProfile();
    set({ profile, loaded: true });
  },

  updateProfile: (profile: UserProfile) => {
    const write = lastProfileWrite.then(async () => {
      await saveProfile(profile);
      set({ profile });
    });
    lastProfileWrite = write.catch(() => {});
    return write;
  },
}));
