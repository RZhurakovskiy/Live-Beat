import { ProfileRecord } from '../types';
import { computeWorkoutCalories } from '../utils/calories';
import { profileMaxHr } from '../utils/heartRateZones';
import { profileForSession } from '../utils/profileLookup';

const mom: ProfileRecord = { id: 1, name: 'Мама', weightKg: 55, heightCm: 162, age: 35, gender: 'female', color: '#FF8A3D', sortOrder: 0 };
const dad: ProfileRecord = { id: 2, name: 'Папа', weightKg: 90, heightCm: 182, age: 50, gender: 'male', color: '#5AC8FA', sortOrder: 1 };

describe('профиль тренировки', () => {
  it('берёт владельца записи, а не активный профиль', () => {
    expect(profileForSession({ profileId: 1 }, [mom, dad], dad)).toBe(mom);
  });

  it('без владельца или при удалённом владельце отдаёт активный профиль', () => {
    expect(profileForSession({}, [mom, dad], dad)).toBe(dad);
    expect(profileForSession({ profileId: 99 }, [mom, dad], dad)).toBe(dad);
    expect(profileForSession({}, [], null)).toBeNull();
  });

  it('смена активного профиля не меняет зоны и калории чужой записи', () => {
    const input = {
      mode: 'treadmill' as const,
      hrSamples: Array.from({ length: 600 }, (_, i) => ({ t: i * 1000, bpm: 140 })),
      durationSec: 600,
    };
    const owner = profileForSession({ profileId: 1 }, [mom, dad], dad)!;
    const kcalAsMom = computeWorkoutCalories({ ...input, profile: owner });
    const kcalAsDad = computeWorkoutCalories({ ...input, profile: dad });
    expect(kcalAsMom).toBeDefined();
    expect(kcalAsDad).toBeGreaterThan(kcalAsMom!);
    expect(profileMaxHr(owner)).not.toBe(profileMaxHr(dad));
    // активным был папа, а запись мамина: расчёт идёт по маме
    expect(computeWorkoutCalories({ ...input, profile: owner })).toBe(kcalAsMom);
  });
});
