import { DatabaseSync } from 'node:sqlite';
import {
  ACTIVE_PROFILE_FLAG,
  DEFAULT_PROFILE_NAME,
  migrateToProfiles,
  nextProfileColor,
  PROFILE_COLORS,
  PROFILES_MIGRATED_FLAG,
  profileFlagKey,
  SqlDb,
} from '../db/profileMigration';

/** Обёртка над встроенной SQLite Node с тем же набором методов, что у `expo-sqlite`. */
function wrap(raw: DatabaseSync): SqlDb {
  return {
    execAsync: async (sql) => {
      raw.exec(sql);
    },
    getAllAsync: async <T>(sql: string, params: unknown[] = []) => raw.prepare(sql).all(...(params as never[])) as T[],
    getFirstAsync: async <T>(sql: string, params: unknown[] = []) =>
      ((raw.prepare(sql).get(...(params as never[])) as T | undefined) ?? null),
    runAsync: async (sql, params = []) => {
      const r = raw.prepare(sql).run(...(params as never[]));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
  };
}

/** База в том виде, какой её оставила версия приложения `d83cc5b`: один профиль и общая история. */
function legacyDb(options: { profile: boolean; withFlagsTable?: boolean } = { profile: true }) {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY NOT NULL, mode TEXT NOT NULL, started_at INTEGER NOT NULL);
    CREATE TABLE profile (
      id INTEGER PRIMARY KEY CHECK (id = 1), weight_kg REAL NOT NULL, age INTEGER NOT NULL, gender TEXT NOT NULL,
      max_hr INTEGER, height_cm REAL
    );
  `);
  if (options.withFlagsTable !== false) raw.exec('CREATE TABLE app_flags (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  if (options.profile) raw.exec("INSERT INTO profile VALUES (1, 55, 35, 'female', 172, 162)");
  raw.exec("INSERT INTO sessions VALUES ('a', 'treadmill', 1), ('b', 'outdoor', 2)");
  return raw;
}

const flag = (raw: DatabaseSync, key: string) =>
  (raw.prepare('SELECT value FROM app_flags WHERE key = ?').get(key) as { value: string } | undefined)?.value;

describe('миграция на несколько профилей', () => {
  it('переносит единственный профиль первым и привязывает к нему тренировки', async () => {
    const raw = legacyDb();
    raw.exec("INSERT INTO app_flags VALUES ('weekly_goals', '{\"workouts\":3}'), ('theme_preference', 'dark')");

    await migrateToProfiles(wrap(raw), 1_700_000_000_000);

    const profiles = raw.prepare('SELECT * FROM profiles').all() as Record<string, unknown>[];
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      name: DEFAULT_PROFILE_NAME,
      weight_kg: 55,
      height_cm: 162,
      age: 35,
      gender: 'female',
      max_hr: 172,
      color: PROFILE_COLORS[0],
      sort_order: 0,
      created_at: 1_700_000_000_000,
    });
    const id = Number(profiles[0].id);
    expect(raw.prepare('SELECT id, profile_id FROM sessions ORDER BY id').all()).toEqual([
      { id: 'a', profile_id: id },
      { id: 'b', profile_id: id },
    ]);
    expect(flag(raw, ACTIVE_PROFILE_FLAG)).toBe(String(id));
    expect(flag(raw, PROFILES_MIGRATED_FLAG)).toBe('1');
    expect(flag(raw, profileFlagKey('weekly_goals', id))).toBe('{"workouts":3}');
    expect(flag(raw, 'weekly_goals')).toBe('{"workouts":3}');
    expect(flag(raw, 'theme_preference')).toBe('dark');
    expect(raw.prepare('SELECT weight_kg FROM profile').all()).toEqual([{ weight_kg: 55 }]);
  });

  it('при повторном запуске ничего не меняет и не создаёт второй профиль', async () => {
    const raw = legacyDb();
    await migrateToProfiles(wrap(raw));
    raw.exec("UPDATE profiles SET name = 'Настя'");
    await migrateToProfiles(wrap(raw));
    expect(raw.prepare('SELECT name FROM profiles').all()).toEqual([{ name: 'Настя' }]);
  });

  it('на свежей установке не создаёт профилей и не привязывает тренировки', async () => {
    const raw = legacyDb({ profile: false });
    await migrateToProfiles(wrap(raw));
    expect(raw.prepare('SELECT count(*) AS n FROM profiles').get()).toEqual({ n: 0 });
    expect(raw.prepare('SELECT profile_id FROM sessions').all()).toEqual([{ profile_id: null }, { profile_id: null }]);
    expect(flag(raw, ACTIVE_PROFILE_FLAG)).toBeUndefined();
    expect(flag(raw, PROFILES_MIGRATED_FLAG)).toBe('1');
  });

  it('при сбое откатывает всё и оставляет базу прежней', async () => {
    const raw = legacyDb({ profile: true, withFlagsTable: false });
    await expect(migrateToProfiles(wrap(raw))).rejects.toThrow();
    const tables = (raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).not.toContain('profiles');
    const columns = (raw.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).not.toContain('profile_id');
  });
});

describe('цвет нового профиля', () => {
  it('берёт первый свободный цвет палитры', () => {
    expect(nextProfileColor([])).toBe(PROFILE_COLORS[0]);
    expect(nextProfileColor([PROFILE_COLORS[0], PROFILE_COLORS[2]])).toBe(PROFILE_COLORS[1]);
  });

  it('когда палитра занята, идёт по кругу', () => {
    expect(nextProfileColor([...PROFILE_COLORS])).toBe(PROFILE_COLORS[0]);
  });
});
