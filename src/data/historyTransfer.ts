import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { insertSession, listAllSessions, listSessionIds, listSessionsSince } from '../db/database';
import { MAX_PROFILES } from '../db/profileMigration';
import { useProfileStore } from '../store/profileStore';
import { computeWorkoutCalories } from '../utils/calories';
import {
  buildHistoryFile,
  historyFileName,
  historyParseErrorText,
  parseHistoryFile,
  planImport,
  resolveImportProfiles,
} from '../utils/historyFile';
import { refreshWeekWidget } from '../widget/widgetTaskHandler';

// Выгрузка и загрузка истории файлом. Формат и его проверка лежат в чистом
// `utils/historyFile.ts` с тестами, здесь только работа с файлами, базой и «Поделиться».

/** Итог выгрузки: сколько тренировок ушло в файл, или почему выгрузить не вышло. */
export type ExportResult = { ok: true; count: number } | { ok: false; message: string };

/** Что выгружать: профиль, выбранный сейчас, или все профили устройства. */
export type ExportScope = 'active' | 'all';

/**
 * Выгружает тренировки и параметры профилей в файл и открывает системное «Поделиться»:
 * файл можно отправить себе в мессенджер, сохранить на диск или в облако.
 */
export async function exportHistory(scope: ExportScope = 'active'): Promise<ExportResult> {
  if (!(await Sharing.isAvailableAsync())) {
    return { ok: false, message: 'На этом телефоне недоступно «Поделиться».' };
  }
  const now = Date.now();
  const { profiles, activeId } = useProfileStore.getState();
  const sessions = scope === 'all' ? await listAllSessions() : await listSessionsSince(0);
  const exported = scope === 'all' ? profiles : profiles.filter((p) => p.id === activeId);

  const file = new File(Paths.cache, historyFileName(now));
  file.create({ overwrite: true });
  file.write(buildHistoryFile(sessions, exported, now));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Сохранить историю' });
  return { ok: true, count: sessions.length };
}

/**
 * Итог загрузки. `canceled`: файл не выбрали, говорить ничего не надо.
 */
export type ImportResult =
  | {
      ok: true;
      added: number;
      duplicates: number;
      skipped: number;
      profileRestored: boolean;
      /** Сколько профилей заведено из файла. */
      profilesCreated: number;
    }
  | { ok: false; canceled: true }
  | { ok: false; canceled: false; message: string };

/**
 * Даёт выбрать файл истории и добавляет из него тренировки. Уже известные пропускаются,
 * ничего существующего не перезаписывается.
 *
 * Файл версии 1 (профилей в нём нет) целиком уходит в активный профиль, а его профиль
 * берётся, только если своего на телефоне ещё нет: иначе загрузка старого бэкапа молча
 * откатила бы вес и возраст, а с ними зоны всей истории. Файл версии 2 раскладывает
 * тренировки по профилям: см. `resolveImportProfiles`.
 */
export async function importHistory(): Promise<ImportResult> {
  // Любой тип файла: мессенджеры и облака часто отдают JSON как
  // application/octet-stream, и фильтр по типу спрятал бы нужный файл. Что это
  // действительно файл истории, проверяет разбор.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled) return { ok: false, canceled: true };

  let text: string;
  try {
    text = await picked.result.text();
  } catch {
    return { ok: false, canceled: false, message: 'Не удалось прочитать файл.' };
  }

  const parsed = parseHistoryFile(text);
  if (!parsed.ok) return { ok: false, canceled: false, message: historyParseErrorText(parsed.error) };

  const store = useProfileStore.getState();

  // Владельцы тренировок файла: номер профиля в файле → профиль на телефоне.
  const owners = new Map<number, number>();
  let profilesCreated = 0;
  if (parsed.profiles.length > 0) {
    const targets = resolveImportProfiles(parsed.profiles, store.profiles, store.activeId, MAX_PROFILES);
    for (const [fileId, target] of targets) {
      if (target.kind === 'existing') {
        owners.set(fileId, target.profileId);
      } else if (target.kind === 'create') {
        const { id: _fileId, ...data } = target.profile;
        const created = await useProfileStore.getState().createProfile(data);
        owners.set(fileId, created.id);
        profilesCreated++;
      }
    }
    // Телефон был пуст: первый заведённый профиль становится выбранным.
    const after = useProfileStore.getState();
    if (after.activeId === null && after.profiles.length > 0) await after.switchProfile(after.profiles[0].id);
  }

  const now = useProfileStore.getState();
  const plan = planImport(await listSessionIds(), parsed.sessions);
  for (const session of plan.toInsert) {
    // Номер профиля из файла чужой: подставляем свой, а неизвестный отдаём активному.
    const ownerId = (session.profileId !== undefined ? owners.get(session.profileId) : undefined) ?? now.activeId ?? undefined;
    const owner = now.profiles.find((p) => p.id === ownerId) ?? now.profile;
    // Файл мог быть выгружен до перехода на расчёт по скорости: считаем калории заново,
    // чтобы в истории не оказалось чисел по двум методам. Без профиля остаётся записанное.
    const kcal = computeWorkoutCalories({
      mode: session.mode,
      hrSamples: session.hrSamples,
      route: session.route,
      pauses: session.pauses,
      durationSec: session.durationSec,
      profile: owner,
    });
    await insertSession({ ...session, profileId: ownerId, ...(kcal === undefined ? {} : { caloriesKcal: kcal }) });
  }
  if (plan.toInsert.length > 0) refreshWeekWidget();

  const profileRestored = !now.profile && parsed.legacyProfile !== null;
  if (profileRestored && parsed.legacyProfile) await now.updateProfile(parsed.legacyProfile);

  return {
    ok: true,
    added: plan.toInsert.length,
    duplicates: plan.duplicates,
    skipped: parsed.skipped,
    profileRestored,
    profilesCreated,
  };
}
