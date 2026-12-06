/**
 * Схема профилей и миграция со старого единственного профиля. Лежит отдельно от
 * `database.ts` и работает через минимальный интерфейс `SqlDb`, чтобы её можно было
 * проверить в Jest на обычной SQLite без React Native.
 */

/** Нужная часть интерфейса базы: ей отвечает и `expo-sqlite`, и тестовая обёртка. */
export interface SqlDb {
  execAsync(sql: string): Promise<void>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  runAsync(sql: string, params?: unknown[]): Promise<{ lastInsertRowId: number; changes: number }>;
}

/** Цвета профилей, по порядку создания. Это цвета акцентов приложения и зон пульса. */
export const PROFILE_COLORS = ['#FF8A3D', '#5AC8FA', '#3DDC97', '#FFD166', '#FF3B5C', '#B58CFF', '#FF8FB1'];

/** Первый цвет палитры, которого нет среди занятых; если свободных нет, цвет по кругу. */
export function nextProfileColor(usedColors: string[]): string {
  const free = PROFILE_COLORS.find((c) => !usedColors.includes(c));
  return free ?? PROFILE_COLORS[usedColors.length % PROFILE_COLORS.length];
}

/** Сколько профилей можно завести на одном устройстве. */
export const MAX_PROFILES = 7;

/** Имя первого профиля, который получает прежний единственный профиль. */
export const DEFAULT_PROFILE_NAME = 'Я';

/** Флаг в `app_flags`: идентификатор активного профиля. */
export const ACTIVE_PROFILE_FLAG = 'active_profile_id';

/** Флаг в `app_flags`: миграция на профили уже выполнена. */
export const PROFILES_MIGRATED_FLAG = 'profiles_v1';

/** Флаг целей недели прежних версий: общий для всех. После миграции цели хранятся по профилям. */
const LEGACY_GOALS_FLAG = 'weekly_goals';

/** Ключ флага, под которым лежат данные конкретного профиля, например цели недели. */
export function profileFlagKey(baseKey: string, profileId: number): string {
  return `${baseKey}:${profileId}`;
}

/** Создаёт таблицу профилей. Старая таблица `profile` не удаляется: миграции только добавляют. */
const CREATE_PROFILES = `
  CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    weight_kg REAL NOT NULL,
    height_cm REAL,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL,
    max_hr INTEGER,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`;

/** Есть ли в таблице колонка. */
async function hasColumn(db: SqlDb, table: string, column: string): Promise<boolean> {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return columns.some((c) => c.name === column);
}

/** Строка прежнего единственного профиля. */
interface LegacyProfileRow {
  weight_kg: number;
  height_cm: number | null;
  age: number;
  gender: string;
  max_hr: number | null;
}

/**
 * Переводит базу на несколько профилей, один раз и целиком, в одной транзакции:
 * - создаёт таблицу `profiles` и колонку `sessions.profile_id`;
 * - прежний единственный профиль становится первым («Я»), он же активный;
 * - все прежние тренировки привязываются к нему, цели недели копируются под его ключ;
 * - ставит флаг, чтобы повторный запуск ничего не менял.
 * На свежей установке профилей нет, и ни один не создаётся: первый появится при заполнении
 * профиля. При сбое транзакция откатывается и база остаётся в прежнем состоянии.
 */
export async function migrateToProfiles(db: SqlDb, now: number = Date.now()): Promise<void> {
  await db.execAsync('BEGIN IMMEDIATE');
  try {
    await db.execAsync(CREATE_PROFILES);
    if (!(await hasColumn(db, 'sessions', 'profile_id'))) {
      await db.execAsync('ALTER TABLE sessions ADD COLUMN profile_id INTEGER');
    }

    const done = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_flags WHERE key = ?', [
      PROFILES_MIGRATED_FLAG,
    ]);
    if (done?.value !== '1') {
      const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM profiles ORDER BY sort_order, id LIMIT 1');
      let profileId = existing?.id ?? null;

      if (profileId === null) {
        const legacy = await db.getFirstAsync<LegacyProfileRow>(
          'SELECT weight_kg, height_cm, age, gender, max_hr FROM profile WHERE id = 1',
        );
        if (legacy) {
          const inserted = await db.runAsync(
            `INSERT INTO profiles (name, weight_kg, height_cm, age, gender, max_hr, color, sort_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
            [DEFAULT_PROFILE_NAME, legacy.weight_kg, legacy.height_cm, legacy.age, legacy.gender, legacy.max_hr, PROFILE_COLORS[0], now],
          );
          profileId = inserted.lastInsertRowId;
        }
      }

      if (profileId !== null) {
        await db.runAsync('UPDATE sessions SET profile_id = ? WHERE profile_id IS NULL', [profileId]);
        await db.runAsync(
          `INSERT INTO app_flags (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          [ACTIVE_PROFILE_FLAG, String(profileId)],
        );
        const goals = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_flags WHERE key = ?', [
          LEGACY_GOALS_FLAG,
        ]);
        if (goals) {
          await db.runAsync(
            `INSERT INTO app_flags (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [profileFlagKey(LEGACY_GOALS_FLAG, profileId), goals.value],
          );
        }
      }

      await db.runAsync(
        `INSERT INTO app_flags (key, value) VALUES (?, '1')
         ON CONFLICT(key) DO UPDATE SET value = '1'`,
        [PROFILES_MIGRATED_FLAG],
      );
    }
    await db.execAsync('COMMIT');
  } catch (error) {
    await db.execAsync('ROLLBACK').catch(() => {});
    throw error;
  }
}
