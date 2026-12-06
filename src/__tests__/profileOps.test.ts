import { DatabaseSync } from 'node:sqlite';
import { ACTIVE_PROFILE_FLAG, SqlDb } from '../db/profileMigration';
import { deleteProfileData, resetLastProfileData } from '../db/profileOps';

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

/** База с тремя профилями, по две тренировки у первых двух и целями у каждого. Активен второй. */
function familyDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY NOT NULL, profile_id INTEGER);
    CREATE TABLE profiles (id INTEGER PRIMARY KEY, name TEXT, sort_order INTEGER);
    CREATE TABLE app_flags (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    INSERT INTO profiles VALUES (1, 'A', 0), (2, 'B', 1), (3, 'C', 2);
    INSERT INTO sessions VALUES ('a1', 1), ('a2', 1), ('b1', 2), ('b2', 2);
    INSERT INTO app_flags VALUES ('weekly_goals:1', 'g1'), ('weekly_goals:2', 'g2'), ('weekly_goals:3', 'g3'),
      ('weekly_goals', 'old'), ('theme_preference', 'dark'), ('${ACTIVE_PROFILE_FLAG}', '2');
  `);
  return raw;
}

const ids = (raw: DatabaseSync, sql: string) => (raw.prepare(sql).all() as Record<string, unknown>[]).map((r) => Object.values(r)[0]);

describe('удаление профиля', () => {
  it('вместе с тренировками: чужое не трогает, цели профиля стираются', async () => {
    const raw = familyDb();
    await deleteProfileData(wrap(raw), 1);
    expect(ids(raw, 'SELECT id FROM profiles ORDER BY id')).toEqual([2, 3]);
    expect(ids(raw, 'SELECT id FROM sessions ORDER BY id')).toEqual(['b1', 'b2']);
    expect(ids(raw, 'SELECT key FROM app_flags ORDER BY key')).toEqual([
      ACTIVE_PROFILE_FLAG,
      'theme_preference',
      'weekly_goals',
      'weekly_goals:2',
      'weekly_goals:3',
    ]);
  });

  it('с передачей: тренировки уходят выбранному профилю', async () => {
    const raw = familyDb();
    await deleteProfileData(wrap(raw), 1, 3);
    expect(raw.prepare('SELECT id, profile_id FROM sessions ORDER BY id').all()).toEqual([
      { id: 'a1', profile_id: 3 },
      { id: 'a2', profile_id: 3 },
      { id: 'b1', profile_id: 2 },
      { id: 'b2', profile_id: 2 },
    ]);
  });

  it('удаление активного делает активным первый из оставшихся', async () => {
    const raw = familyDb();
    await deleteProfileData(wrap(raw), 2, 1);
    expect(ids(raw, `SELECT value FROM app_flags WHERE key = '${ACTIVE_PROFILE_FLAG}'`)).toEqual(['1']);
  });

  it('удаление неактивного оставляет активный прежним', async () => {
    const raw = familyDb();
    await deleteProfileData(wrap(raw), 3);
    expect(ids(raw, `SELECT value FROM app_flags WHERE key = '${ACTIVE_PROFILE_FLAG}'`)).toEqual(['2']);
  });

  it('не отдаёт тренировки несуществующему профилю и не удаляет последний', async () => {
    const raw = familyDb();
    await expect(deleteProfileData(wrap(raw), 1, 99)).rejects.toThrow();
    raw.exec('DELETE FROM profiles WHERE id IN (2, 3)');
    await expect(deleteProfileData(wrap(raw), 1)).rejects.toThrow('Последний');
  });
});

describe('сброс последнего профиля', () => {
  it('оставляет тренировки без владельца и убирает активный профиль и цели', async () => {
    const raw = familyDb();
    raw.exec('DELETE FROM profiles WHERE id IN (2, 3); DELETE FROM sessions WHERE profile_id = 2');
    await resetLastProfileData(wrap(raw));
    expect(ids(raw, 'SELECT id FROM profiles')).toEqual([]);
    expect(raw.prepare('SELECT id, profile_id FROM sessions ORDER BY id').all()).toEqual([
      { id: 'a1', profile_id: null },
      { id: 'a2', profile_id: null },
    ]);
    expect(ids(raw, 'SELECT key FROM app_flags ORDER BY key')).toEqual([
      'theme_preference',
      'weekly_goals',
      'weekly_goals:2',
      'weekly_goals:3',
    ]);
  });

  it('отказывается, если профилей больше одного', async () => {
    await expect(resetLastProfileData(wrap(familyDb()))).rejects.toThrow();
  });
});
