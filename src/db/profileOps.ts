import { ACTIVE_PROFILE_FLAG, SqlDb } from './profileMigration';

/**
 * Удаление и сброс профилей на минимальном интерфейсе `SqlDb`: так их можно проверить в Jest на
 * обычной SQLite. Вызывающий код оборачивает вызов в транзакцию.
 */

/** Ключи флагов профиля (цели недели и прочее) заканчиваются на `:<идентификатор>`. */
function profileFlagPattern(id: number): string {
  return `%:${id}`;
}

/**
 * Удаляет профиль вместе с его целями. Тренировки либо отдаются профилю `moveSessionsTo`, либо
 * удаляются. Последний профиль удалить нельзя (для него есть сброс). Если удалён активный,
 * активным становится первый из оставшихся.
 */
export async function deleteProfileData(db: SqlDb, id: number, moveSessionsTo?: number): Promise<void> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM profiles ORDER BY sort_order, id');
  if (!rows.some((r) => r.id === id)) return;
  if (rows.length <= 1) throw new Error('Последний профиль удалить нельзя');
  const rest = rows.filter((r) => r.id !== id);
  if (moveSessionsTo !== undefined) {
    if (!rest.some((r) => r.id === moveSessionsTo)) throw new Error('Профиль для передачи тренировок не найден');
    await db.runAsync('UPDATE sessions SET profile_id = ? WHERE profile_id = ?', [moveSessionsTo, id]);
  } else {
    await db.runAsync('DELETE FROM sessions WHERE profile_id = ?', [id]);
  }
  await db.runAsync('DELETE FROM app_flags WHERE key LIKE ?', [profileFlagPattern(id)]);
  await db.runAsync('DELETE FROM profiles WHERE id = ?', [id]);
  const active = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_flags WHERE key = ?', [
    ACTIVE_PROFILE_FLAG,
  ]);
  if (Number(active?.value) === id) {
    await db.runAsync('UPDATE app_flags SET value = ? WHERE key = ?', [String(rest[0].id), ACTIVE_PROFILE_FLAG]);
  }
}

/**
 * Сбрасывает единственный профиль: удаляет его и цели, снимает «активный». Тренировки остаются
 * без владельца и достанутся профилю, который заведут следующим.
 */
export async function resetLastProfileData(db: SqlDb): Promise<void> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM profiles');
  if (rows.length !== 1) throw new Error('Сбросить можно только последний профиль');
  const id = rows[0].id;
  await db.runAsync('UPDATE sessions SET profile_id = NULL WHERE profile_id = ?', [id]);
  await db.runAsync('DELETE FROM app_flags WHERE key LIKE ?', [profileFlagPattern(id)]);
  await db.runAsync('DELETE FROM profiles WHERE id = ?', [id]);
  await db.runAsync('DELETE FROM app_flags WHERE key = ?', [ACTIVE_PROFILE_FLAG]);
}
