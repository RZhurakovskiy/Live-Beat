import * as SQLite from 'expo-sqlite';
import { ProfileRecord, UserProfile, WorkoutSession, WorkoutSessionSummary } from '../types';
import { computeWorkoutCalories } from '../utils/calories';
import { ACTIVE_PROFILE_FLAG, DEFAULT_PROFILE_NAME, MAX_PROFILES, migrateToProfiles, PROFILE_COLORS, SqlDb } from './profileMigration';
import { deleteProfileData, resetLastProfileData } from './profileOps';

// Всё хранение приложения: SQLite-база на устройстве. Имя pulse.db осталось от
// прежнего названия приложения и не меняется намеренно: иначе на уже установленных
// телефонах открылась бы новая пустая база (conventions-and-status.md).

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Открывает базу один раз и дальше отдаёт то же соединение. */
function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('pulse.db');
  }
  return dbPromise;
}

/**
 * Создаёт таблицы и докатывает миграции, вызывается один раз при старте. Миграции
 * только добавляют: колонки дописываются через ALTER TABLE, а ненужное не удаляется,
 * чтобы на уже установленных телефонах ничего записанного не пропало.
 */
export async function initDatabase(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      mode TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER NOT NULL,
      duration_sec INTEGER NOT NULL,
      avg_hr INTEGER NOT NULL,
      max_hr INTEGER NOT NULL,
      min_hr INTEGER NOT NULL,
      distance_meters REAL,
      avg_pace_sec_per_km REAL,
      hr_samples TEXT NOT NULL,
      route TEXT
    );
    CREATE TABLE IF NOT EXISTS profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      weight_kg REAL NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS known_device (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workout_draft (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_flags (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  try {
    await db.execAsync('ALTER TABLE sessions ADD COLUMN calories_kcal REAL;');
  } catch {
    // колонка уже есть
  }
  // Модель датчика из Device Information Service: NULL, пока не читали; пустая
  // строка, если ремень её не отдаёт; иначе название вроде «Magene H64».
  try {
    await db.execAsync('ALTER TABLE known_device ADD COLUMN model_name TEXT;');
  } catch {
    // колонка уже есть
  }
  // Максимальный пульс, введённый пользователем: NULL значит «не указан, считать по формуле».
  try {
    await db.execAsync('ALTER TABLE profile ADD COLUMN max_hr INTEGER;');
  } catch {
    // колонка уже есть
  }
  /** Рост добавляется с NULL, чтобы сохранённые профили не требовали повторного ввода. */
  try {
    await db.execAsync('ALTER TABLE profile ADD COLUMN height_cm REAL;');
  } catch (error) {
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(profile)');
    if (!columns.some((column) => column.name === 'height_cm')) throw error;
  }
  // Паузы тренировки JSON-массивом (для сплитов без пауз) и пульс восстановления.
  // У тренировок, записанных раньше, все три NULL.
  // Настройка интервального таймера JSON-объектом (кроссфит).
  for (const column of ['pauses TEXT', 'recovery_from_bpm INTEGER', 'recovery_to_bpm INTEGER', 'interval_config TEXT']) {
    try {
      await db.execAsync(`ALTER TABLE sessions ADD COLUMN ${column};`);
    } catch {
      // колонка уже есть
    }
  }
  // Несколько профилей: таблица profiles, sessions.profile_id и перенос прежнего профиля.
  await migrateToProfiles(db as unknown as SqlDb);
}

/** Значение флага приложения (например, «интро пройдено») или `null`, если его нет. */
export async function getFlag(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_flags WHERE key = ?', [key]);
  return row?.value ?? null;
}

/** Записывает флаг приложения, перезаписывая прежнее значение. */
export async function setFlag(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO app_flags (key, value) VALUES ($key, $value) ON CONFLICT(key) DO UPDATE SET value = $value',
    { $key: key, $value: value },
  );
}

/**
 * Черновик идущей тренировки. Перезаписывается каждые несколько секунд, чтобы
 * выгруженное приложение могло её продолжить. Строка одна, id всегда 1.
 */
export async function saveWorkoutDraft(data: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO workout_draft (id, data, updated_at) VALUES (1, $data, $now)
     ON CONFLICT(id) DO UPDATE SET data = $data, updated_at = $now`,
    { $data: data, $now: Date.now() },
  );
}

/** Черновик тренировки строкой или `null`, если его нет. */
export async function loadWorkoutDraft(): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM workout_draft WHERE id = 1');
  return row?.data ?? null;
}

/** Стирает черновик тренировки. */
export async function clearWorkoutDraft(): Promise<void> {
  const db = await getDb();
  await deleteDraft(db);
}

/** Удаляет черновик на переданном соединении, в том числе внутри транзакции. */
async function deleteDraft(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM workout_draft WHERE id = 1');
}

/** Датчик, к которому подключались последним: ID (на Android MAC-адрес) и имя для показа. */
export interface KnownDeviceRecord {
  id: string;
  name: string;
}

/**
 * Последний подключённый датчик. Имя для показа: модель, если её уже прочитали,
 * иначе то, как ремень называет себя в эфире.
 */
export async function getKnownDevice(): Promise<KnownDeviceRecord | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ device_id: string; device_name: string }>(
    `SELECT device_id, COALESCE(NULLIF(model_name, ''), device_name) AS device_name
     FROM known_device WHERE id = 1`,
  );
  return row ? { id: row.device_id, name: row.device_name } : null;
}

/**
 * Запоминает датчик. Прочитанная модель сохраняется, пока это тот же ремень, и
 * сбрасывается, когда сопрягли другой: у него её надо читать заново. Выражения в
 * SET видят строку до обновления, поэтому `device_id` в CASE это старый ID.
 */
export async function saveKnownDevice(device: KnownDeviceRecord): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO known_device (id, device_id, device_name) VALUES (1, $deviceId, $deviceName)
     ON CONFLICT(id) DO UPDATE SET
       device_id = $deviceId,
       device_name = $deviceName,
       model_name = CASE WHEN device_id = $deviceId THEN model_name ELSE NULL END`,
    { $deviceId: device.id, $deviceName: device.name },
  );
}

/** Модель этого датчика уже известна или известно, что ремень её не отдаёт: повторять не нужно. */
export async function isDeviceModelRead(deviceId: string): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ model_name: string | null }>(
    'SELECT model_name FROM known_device WHERE id = 1 AND device_id = ?',
    [deviceId],
  );
  return row != null && row.model_name != null;
}

/** Запоминает модель датчика. Пустая строка значит «ремень модель не отдаёт». */
export async function saveDeviceModel(deviceId: string, model: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE known_device SET model_name = ? WHERE id = 1 AND device_id = ?', [model, deviceId]);
}

/** Идентификатор активного профиля или `null`, если профилей ещё нет. */
export async function getActiveProfileId(): Promise<number | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT p.id FROM profiles p
     WHERE p.id = (SELECT CAST(value AS INTEGER) FROM app_flags WHERE key = ?)`,
    [ACTIVE_PROFILE_FLAG],
  );
  return row?.id ?? null;
}

/** Профиль активного пользователя или `null`, если его ещё не заполняли. */
export async function getProfile(): Promise<UserProfile | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    weight_kg: number;
    height_cm: number | null;
    age: number;
    gender: string;
    max_hr: number | null;
  }>(
    `SELECT weight_kg, height_cm, age, gender, max_hr FROM profiles
     WHERE id = (SELECT CAST(value AS INTEGER) FROM app_flags WHERE key = ?)`,
    [ACTIVE_PROFILE_FLAG],
  );
  if (!row) return null;
  return {
    weightKg: row.weight_kg,
    heightCm: row.height_cm ?? undefined,
    age: row.age,
    gender: row.gender as UserProfile['gender'],
    maxHrBpm: row.max_hr ?? undefined,
  };
}

/**
 * Сохраняет параметры активного профиля. Если профилей ещё нет (первый запуск), создаёт
 * первый и делает его активным.
 */
export async function saveProfile(profile: UserProfile): Promise<void> {
  const db = await getDb();
  const activeId = await getActiveProfileId();
  if (activeId !== null) {
    await db.runAsync(
      `UPDATE profiles SET weight_kg = $weightKg, height_cm = $heightCm, age = $age, gender = $gender, max_hr = $maxHr
       WHERE id = $id`,
      {
        $id: activeId,
        $weightKg: profile.weightKg,
        $heightCm: profile.heightCm ?? null,
        $age: profile.age,
        $gender: profile.gender,
        $maxHr: profile.maxHrBpm ?? null,
      },
    );
    return;
  }
  const inserted = await db.runAsync(
    `INSERT INTO profiles (name, weight_kg, height_cm, age, gender, max_hr, color, sort_order, created_at)
     VALUES ($name, $weightKg, $heightCm, $age, $gender, $maxHr, $color, 0, $now)`,
    {
      $name: DEFAULT_PROFILE_NAME,
      $weightKg: profile.weightKg,
      $heightCm: profile.heightCm ?? null,
      $age: profile.age,
      $gender: profile.gender,
      $maxHr: profile.maxHrBpm ?? null,
      $color: PROFILE_COLORS[0],
      $now: Date.now(),
    },
  );
  await setFlag(ACTIVE_PROFILE_FLAG, String(inserted.lastInsertRowId));
  // Тренировки без владельца (профиль был сброшен, а история осталась) достаются первому профилю.
  await db.runAsync('UPDATE sessions SET profile_id = ? WHERE profile_id IS NULL', [inserted.lastInsertRowId]);
}

/** Строка таблицы профилей. */
interface ProfileRow {
  id: number;
  name: string;
  weight_kg: number;
  height_cm: number | null;
  age: number;
  gender: string;
  max_hr: number | null;
  color: string;
  sort_order: number;
}

/** Строка таблицы в профиль для приложения. */
function rowToProfile(row: ProfileRow): ProfileRecord {
  return {
    id: row.id,
    name: row.name,
    weightKg: row.weight_kg,
    heightCm: row.height_cm ?? undefined,
    age: row.age,
    gender: row.gender as UserProfile['gender'],
    maxHrBpm: row.max_hr ?? undefined,
    color: row.color,
    sortOrder: row.sort_order,
  };
}

/** Все профили устройства в порядке списка. */
export async function listProfiles(): Promise<ProfileRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ProfileRow>('SELECT * FROM profiles ORDER BY sort_order, id');
  return rows.map(rowToProfile);
}

/** Данные нового профиля: всё, кроме идентификатора и порядка. */
export type NewProfile = Omit<ProfileRecord, 'id' | 'sortOrder'>;

/** Создаёт профиль в конце списка и возвращает его. Больше `MAX_PROFILES` не даёт. */
export async function createProfile(input: NewProfile): Promise<ProfileRecord> {
  const db = await getDb();
  const count = await db.getFirstAsync<{ n: number; next: number }>(
    'SELECT COUNT(*) AS n, COALESCE(MAX(sort_order) + 1, 0) AS next FROM profiles',
  );
  if ((count?.n ?? 0) >= MAX_PROFILES) throw new Error(`Больше ${MAX_PROFILES} профилей завести нельзя`);
  const sortOrder = count?.next ?? 0;
  const inserted = await db.runAsync(
    `INSERT INTO profiles (name, weight_kg, height_cm, age, gender, max_hr, color, sort_order, created_at)
     VALUES ($name, $weightKg, $heightCm, $age, $gender, $maxHr, $color, $sortOrder, $now)`,
    {
      $name: input.name,
      $weightKg: input.weightKg,
      $heightCm: input.heightCm ?? null,
      $age: input.age,
      $gender: input.gender,
      $maxHr: input.maxHrBpm ?? null,
      $color: input.color,
      $sortOrder: sortOrder,
      $now: Date.now(),
    },
  );
  // Первый профиль забирает тренировки без владельца (профиль был сброшен, а история осталась).
  if ((count?.n ?? 0) === 0) {
    await db.runAsync('UPDATE sessions SET profile_id = ? WHERE profile_id IS NULL', [inserted.lastInsertRowId]);
  }
  return { ...input, id: inserted.lastInsertRowId, sortOrder };
}

/** Обновляет имя, цвет и параметры профиля по идентификатору. */
export async function updateProfileRecord(profile: ProfileRecord): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE profiles SET name = $name, weight_kg = $weightKg, height_cm = $heightCm, age = $age,
       gender = $gender, max_hr = $maxHr, color = $color WHERE id = $id`,
    {
      $id: profile.id,
      $name: profile.name,
      $weightKg: profile.weightKg,
      $heightCm: profile.heightCm ?? null,
      $age: profile.age,
      $gender: profile.gender,
      $maxHr: profile.maxHrBpm ?? null,
      $color: profile.color,
    },
  );
}

/** Делает профиль активным. Несуществующий идентификатор игнорируется. */
export async function setActiveProfileId(id: number): Promise<void> {
  const db = await getDb();
  const exists = await db.getFirstAsync<{ id: number }>('SELECT id FROM profiles WHERE id = ?', [id]);
  if (exists) await setFlag(ACTIVE_PROFILE_FLAG, String(id));
}

/**
 * Удаляет профиль и его цели одной транзакцией. Тренировки либо отдаются профилю
 * `moveSessionsTo`, либо удаляются вместе с профилем. Последний профиль удалить нельзя. Если
 * удалён активный, активным становится первый из оставшихся.
 */
export async function deleteProfileRecord(id: number, moveSessionsTo?: number): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (tx) => {
    await deleteProfileData(tx as unknown as SqlDb, id, moveSessionsTo);
  });
}

/** Сбрасывает последний профиль: тренировки остаются без владельца, активного профиля нет. */
export async function resetLastProfile(): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (tx) => {
    await resetLastProfileData(tx as unknown as SqlDb);
  });
}

/** Сколько тренировок записано под профилем. */
export async function countProfileSessions(profileId: number): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sessions WHERE profile_id = ?', [
    profileId,
  ]);
  return row?.n ?? 0;
}

/** Сохраняет законченную тренировку. Пульс и маршрут лежат в колонках JSON-строками. */
export async function insertSession(session: WorkoutSession): Promise<void> {
  await writeSession(await getDb(), session);
}

/** Добавляет тренировку в историю и удаляет её черновик одной транзакцией. */
export async function saveFinishedWorkout(session: WorkoutSession): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await writeSession(transaction, session);
    await deleteDraft(transaction);
  });
}

/** Общая запись тренировки для импорта и обычного сохранения. */
async function writeSession(db: SQLite.SQLiteDatabase, session: WorkoutSession): Promise<void> {
  await db.runAsync(
    `INSERT INTO sessions (id, mode, started_at, ended_at, duration_sec, avg_hr, max_hr, min_hr, distance_meters, avg_pace_sec_per_km, hr_samples, route, calories_kcal, pauses, recovery_from_bpm, recovery_to_bpm, interval_config, profile_id)
     VALUES ($id, $mode, $startedAt, $endedAt, $durationSec, $avgHr, $maxHr, $minHr, $distanceMeters, $avgPaceSecPerKm, $hrSamples, $route, $caloriesKcal, $pauses, $recoveryFrom, $recoveryTo, $interval,
       COALESCE($profileId, (SELECT CAST(value AS INTEGER) FROM app_flags WHERE key = '${ACTIVE_PROFILE_FLAG}')))`,
    {
      $id: session.id,
      $profileId: session.profileId ?? null,
      $mode: session.mode,
      $startedAt: session.startedAt,
      $endedAt: session.endedAt,
      $durationSec: session.durationSec,
      $avgHr: session.avgHr,
      $maxHr: session.maxHr,
      $minHr: session.minHr,
      $distanceMeters: session.distanceMeters ?? null,
      $avgPaceSecPerKm: session.avgPaceSecPerKm ?? null,
      $hrSamples: JSON.stringify(session.hrSamples),
      $route: session.route ? JSON.stringify(session.route) : null,
      $caloriesKcal: session.caloriesKcal ?? null,
      $pauses: session.pauses?.length ? JSON.stringify(session.pauses) : null,
      $recoveryFrom: session.recovery?.fromBpm ?? null,
      $recoveryTo: session.recovery?.toBpm ?? null,
      $interval: session.interval ? JSON.stringify(session.interval) : null,
    },
  );
}

interface SessionRow {
  id: string;
  profile_id: number | null;
  mode: string;
  started_at: number;
  ended_at: number;
  duration_sec: number;
  avg_hr: number;
  max_hr: number;
  min_hr: number;
  distance_meters: number | null;
  avg_pace_sec_per_km: number | null;
  hr_samples: string;
  route: string | null;
  calories_kcal: number | null;
  pauses: string | null;
  recovery_from_bpm: number | null;
  recovery_to_bpm: number | null;
  interval_config: string | null;
}

/** Строка таблицы в краткую сводку для списка, без пульса и маршрута. */
function rowToSummary(row: SessionRow): WorkoutSessionSummary {
  return {
    id: row.id,
    mode: row.mode as WorkoutSession['mode'],
    startedAt: row.started_at,
    durationSec: row.duration_sec,
    avgHr: row.avg_hr,
    distanceMeters: row.distance_meters ?? undefined,
    avgPaceSecPerKm: row.avg_pace_sec_per_km ?? undefined,
    caloriesKcal: row.calories_kcal ?? undefined,
  };
}

/** Строка таблицы в полную тренировку, с разобранными пульсом и маршрутом. */
function rowToSession(row: SessionRow): WorkoutSession {
  return {
    id: row.id,
    profileId: row.profile_id ?? undefined,
    mode: row.mode as WorkoutSession['mode'],
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSec: row.duration_sec,
    avgHr: row.avg_hr,
    maxHr: row.max_hr,
    minHr: row.min_hr,
    distanceMeters: row.distance_meters ?? undefined,
    avgPaceSecPerKm: row.avg_pace_sec_per_km ?? undefined,
    hrSamples: JSON.parse(row.hr_samples),
    route: row.route ? JSON.parse(row.route) : undefined,
    caloriesKcal: row.calories_kcal ?? undefined,
    pauses: row.pauses ? JSON.parse(row.pauses) : undefined,
    recovery:
      row.recovery_from_bpm != null && row.recovery_to_bpm != null
        ? { fromBpm: row.recovery_from_bpm, toBpm: row.recovery_to_bpm }
        : undefined,
    interval: row.interval_config ? JSON.parse(row.interval_config) : undefined,
  };
}

/** Условие «тренировка активного профиля»: история, статистика и виджет показывают только свои записи. */
const OF_ACTIVE_PROFILE = `profile_id = (SELECT CAST(value AS INTEGER) FROM app_flags WHERE key = '${ACTIVE_PROFILE_FLAG}')`;

/** Тренировки активного профиля кратко, от новых к старым: для истории. */
export async function listSessionSummaries(): Promise<WorkoutSessionSummary[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>(
    `SELECT * FROM sessions WHERE ${OF_ACTIVE_PROFILE} ORDER BY started_at DESC`,
  );
  return rows.map(rowToSummary);
}

/**
 * Удаляет сохранённую тренировку насовсем.
 *
 * Раньше удалить тренировку было нельзя вообще, ни кнопкой, ни в коде. Мусорная сессия
 * (случайный старт, забег с датчиком не на груди) оставалась навсегда: занимала личный
 * рекорд и искажала недельную карточку и статистику. Отбросить на экране итогов можно
 * только до сохранения, эта функция закрывает случай «уже сохранил».
 *
 * Защита от случайного нажатия лежит на вызывающем экране: диалог подтверждения, без
 * отпечатка и пин-кода (решение владельца).
 */
export async function deleteSession(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM sessions WHERE id = ?', [id]);
}

/** Идентификаторы всех сохранённых тренировок: импорт по ним пропускает то, что уже есть. */
export async function listSessionIds(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM sessions');
  return rows.map((r) => r.id);
}

/** Все тренировки всех профилей целиком, от новых к старым: для выгрузки всей семьи в файл. */
export async function listAllSessions(): Promise<WorkoutSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>('SELECT * FROM sessions ORDER BY started_at DESC');
  return rows.map(rowToSession);
}

/** Одна тренировка целиком или `null`, если её нет (например, уже удалили). */
export async function getSessionById(id: string): Promise<WorkoutSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
  return row ? rowToSession(row) : null;
}

/** Тренировки активного профиля целиком, начатые не раньше `sinceMs`, от новых к старым: для статистики. */
export async function listSessionsSince(sinceMs: number): Promise<WorkoutSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>(
    `SELECT * FROM sessions WHERE started_at >= ? AND ${OF_ACTIVE_PROFILE} ORDER BY started_at DESC`,
    [sinceMs],
  );
  return rows.map(rowToSession);
}

/**
 * Флаг: калории пересчитаны нынешним методом (по скорости, полные, границы MET для зала). Версию
 * поднимали, когда метод менялся: v2 считал активные, v3 полные. Телефоны, где стоит v2,
 * пересчитаются ещё раз.
 */
const CALORIES_FLAG = 'calories_v3';

/**
 * Один раз пересчитывает калории уже сохранённых тренировок нынешним методом: раньше они
 * считались только по пульсу и на ходьбе и беге были завышены вдвое. Пересчёт идёт по
 * записанным пульсу и маршруту с нынешним весом из профиля, так что в истории не лежат числа
 * по двум разным методам. Без профиля (веса) не делает ничего и флаг не ставит: пересчитается,
 * когда профиль появится. Возвращает число обновлённых тренировок.
 */
export async function recalculateStoredCaloriesOnce(): Promise<number> {
  if ((await getFlag(CALORIES_FLAG)) === '1') return 0;
  const profile = await getProfile();
  if (!profile) return 0;
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>('SELECT * FROM sessions');
  let updated = 0;
  for (const row of rows) {
    const session = rowToSession(row);
    const kcal = computeWorkoutCalories({
      mode: session.mode,
      hrSamples: session.hrSamples,
      route: session.route,
      pauses: session.pauses,
      durationSec: session.durationSec,
      profile,
    });
    if (kcal === undefined || kcal === session.caloriesKcal) continue;
    await db.runAsync('UPDATE sessions SET calories_kcal = ? WHERE id = ?', [kcal, session.id]);
    updated += 1;
  }
  await setFlag(CALORIES_FLAG, '1');
  return updated;
}

// Суточный мониторинг и сон удалены, а вместе с ними таблицы monitoring_minutes и
// monitoring_sessions (в них же лежали колонки ВСР). Их больше не создают, но и не
// удаляют: миграции здесь только добавляют, так что на телефонах, где приложение
// уже стоит, записанное остаётся. Никто их больше не читает и не пишет. Возвращать
// ни мониторинг, ни ВСР не надо (conventions-and-status.md, правила 8 и 9).
