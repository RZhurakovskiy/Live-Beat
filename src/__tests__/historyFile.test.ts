import { WorkoutSession } from '../types';
import {
  buildHistoryFile,
  decodeProfile,
  decodeSession,
  HISTORY_FORMAT,
  HISTORY_VERSION,
  historyFileName,
  parseHistoryFile,
  planImport,
  resolveImportProfiles,
  type HistoryProfile,
} from '../utils/historyFile';

const T0 = 1_700_000_000_000;

function session(id: string, extra: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id,
    mode: 'outdoor',
    startedAt: T0,
    endedAt: T0 + 600_000,
    durationSec: 600,
    avgHr: 140,
    maxHr: 170,
    minHr: 100,
    hrSamples: [
      { t: T0, bpm: 120 },
      { t: T0 + 1000, bpm: 125 },
    ],
    distanceMeters: 1500,
    avgPaceSecPerKm: 400,
    route: [
      { lat: 55.7, lng: 37.6, t: T0 },
      { lat: 55.71, lng: 37.61, t: T0 + 1000 },
    ],
    caloriesKcal: 120,
    ...extra,
  };
}

const PROFILE = { weightKg: 80, age: 35, gender: 'male' as const };
const REC = { ...PROFILE, id: 3, name: 'Роман', color: '#FF8A3D', sortOrder: 0 };

describe('buildHistoryFile / parseHistoryFile', () => {
  it('round-trips sessions and profile unchanged', () => {
    const sessions = [session('a'), session('b', { mode: 'treadmill', route: undefined, distanceMeters: undefined })];
    const parsed = parseHistoryFile(buildHistoryFile(sessions, [REC], T0));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sessions).toEqual(sessions);
    expect(parsed.profiles).toEqual([{ id: 3, name: 'Роман', color: '#FF8A3D', ...PROFILE }]);
    expect(parsed.legacyProfile).toBeNull();
    expect(parsed.skipped).toBe(0);
  });

  it('writes the format tag and version', () => {
    const raw = JSON.parse(buildHistoryFile([], [], T0));
    expect(raw.format).toBe(HISTORY_FORMAT);
    expect(raw.version).toBe(HISTORY_VERSION);
    expect(raw.exportedAt).toBe(T0);
  });

  it('rejects text that is not JSON', () => {
    expect(parseHistoryFile('<gpx>')).toEqual({ ok: false, error: 'not-json' });
  });

  it('rejects JSON that is not a history file', () => {
    expect(parseHistoryFile(JSON.stringify({ sessions: [] }))).toEqual({ ok: false, error: 'wrong-format' });
    expect(parseHistoryFile('[]')).toEqual({ ok: false, error: 'wrong-format' });
    expect(parseHistoryFile('null')).toEqual({ ok: false, error: 'wrong-format' });
  });

  it('refuses a file from a newer app version instead of misreading it', () => {
    const json = JSON.stringify({ format: HISTORY_FORMAT, version: HISTORY_VERSION + 1, sessions: [] });
    expect(parseHistoryFile(json)).toEqual({ ok: false, error: 'newer-version' });
  });

  it('skips broken sessions one by one and keeps the rest', () => {
    const json = JSON.stringify({
      format: HISTORY_FORMAT,
      version: HISTORY_VERSION,
      profiles: [],
      sessions: [session('good'), { id: 'broken' }, null, session('bad-mode', { mode: 'swimming' as never })],
    });
    const parsed = parseHistoryFile(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sessions.map((s) => s.id)).toEqual(['good']);
    expect(parsed.skipped).toBe(3);
  });
});

describe('decodeSession', () => {
  it('drops broken samples and route points but keeps the session', () => {
    const raw = {
      ...session('x'),
      hrSamples: [{ t: T0, bpm: 120 }, { t: 'x', bpm: 1 }, null],
      route: [{ lat: 1, lng: 2, t: T0 }, { lat: 'a' }],
    };
    const decoded = decodeSession(raw)!;
    expect(decoded.hrSamples).toHaveLength(1);
    expect(decoded.route).toHaveLength(1);
  });

  it('rejects a session that ends before it starts', () => {
    expect(decodeSession(session('x', { endedAt: T0 - 1 }))).toBeNull();
  });

  it('rejects a session without samples array or id', () => {
    expect(decodeSession({ ...session('x'), hrSamples: 'nope' })).toBeNull();
    expect(decodeSession({ ...session('x'), id: '' })).toBeNull();
  });

  it('turns an empty route into no route', () => {
    expect(decodeSession(session('x', { route: [] }))!.route).toBeUndefined();
  });

  it('ignores fields it does not know', () => {
    const decoded = decodeSession({ ...session('x'), somethingNew: 42 })!;
    expect('somethingNew' in decoded).toBe(false);
  });
});

describe('decodeSession, fields added after version 1', () => {
  it('carries pauses and pulse recovery through the file', () => {
    const withExtras = session('x', {
      pauses: [{ start: T0 + 10_000, end: T0 + 20_000 }],
      recovery: { fromBpm: 160, toBpm: 128 },
    });
    const parsed = parseHistoryFile(buildHistoryFile([withExtras], [], T0));
    expect(parsed.ok && parsed.sessions[0]).toEqual(withExtras);
  });

  it('carries the interval timer of a crossfit workout', () => {
    const crossfit = session('c', {
      mode: 'crossfit',
      route: undefined,
      distanceMeters: undefined,
      avgPaceSecPerKm: undefined,
      interval: { preset: 'custom', workSec: 40, restSec: 20, rounds: 5 },
    });
    const parsed = parseHistoryFile(buildHistoryFile([crossfit], [], T0));
    expect(parsed.ok && parsed.sessions[0]).toEqual(crossfit);
  });

  it('drops a pause outside the workout and a half-filled recovery', () => {
    const decoded = decodeSession({
      ...session('x'),
      pauses: [{ start: T0 - 5, end: T0 + 1 }],
      recovery: { fromBpm: 150 },
    })!;
    expect(decoded.pauses).toBeUndefined();
    expect(decoded.recovery).toBeUndefined();
  });
});

describe('decodeProfile', () => {
  it('accepts a plausible profile', () => {
    expect(decodeProfile(PROFILE)).toEqual(PROFILE);
  });

  it('rejects implausible values', () => {
    expect(decodeProfile({ ...PROFILE, weightKg: 0 })).toBeNull();
    expect(decodeProfile({ ...PROFILE, age: 200 })).toBeNull();
    expect(decodeProfile({ ...PROFILE, gender: 'x' })).toBeNull();
    expect(decodeProfile(null)).toBeNull();
  });

  it('keeps a plausible maximum pulse the user entered', () => {
    expect(decodeProfile({ ...PROFILE, maxHrBpm: 192 })).toEqual({ ...PROFILE, maxHrBpm: 192 });
  });

  it('drops an implausible maximum pulse but keeps the profile, so zones fall back to the formula', () => {
    expect(decodeProfile({ ...PROFILE, maxHrBpm: 19 })).toEqual(PROFILE);
    expect(decodeProfile({ ...PROFILE, maxHrBpm: 400 })).toEqual(PROFILE);
    expect(decodeProfile({ ...PROFILE, maxHrBpm: '190' })).toEqual(PROFILE);
  });

  it('reads a profile from a file written before the field existed', () => {
    // Файлы прежних версий максимума не содержат: профиль читается как раньше.
    expect(decodeProfile(PROFILE)).not.toHaveProperty('maxHrBpm');
  });

  it('ignores a malformed optional height without dropping the profile', () => {
    expect(decodeProfile({ ...PROFILE, heightCm: '178' })).toEqual(PROFILE);
    expect(decodeProfile({ ...PROFILE, heightCm: 0 })).toEqual(PROFILE);
  });
});

describe('round trip of optional profile fields', () => {
  it('preserves height and maximum pulse through export and import', () => {
    const profile = { ...PROFILE, heightCm: 178.5, maxHrBpm: 188 };
    const parsed = parseHistoryFile(buildHistoryFile([], [{ ...REC, ...profile }], 1_700_000_000_000));
    if (!parsed.ok) throw new Error('file should parse');
    expect(parsed.profiles[0]).toMatchObject(profile);
  });
});

describe('planImport', () => {
  it('skips sessions the phone already has, without overwriting', () => {
    const plan = planImport(['a'], [session('a', { avgHr: 999 }), session('b')]);
    expect(plan.toInsert.map((s) => s.id)).toEqual(['b']);
    expect(plan.duplicates).toBe(1);
  });

  it('counts duplicates inside the file once', () => {
    const plan = planImport([], [session('a'), session('a'), session('b')]);
    expect(plan.toInsert.map((s) => s.id)).toEqual(['a', 'b']);
    expect(plan.duplicates).toBe(1);
  });

  it('importing the same file twice adds nothing the second time', () => {
    const first = planImport([], [session('a'), session('b')]);
    const second = planImport(first.toInsert.map((s) => s.id), [session('a'), session('b')]);
    expect(second.toInsert).toHaveLength(0);
    expect(second.duplicates).toBe(2);
  });
});

describe('historyFileName', () => {
  it('puts the local date into the name', () => {
    const name = historyFileName(new Date(2026, 8, 30, 21, 0).getTime());
    expect(name).toBe('livebeat-history-2026-09-30.json');
  });
});

describe('format versions', () => {
  const v1 = (extra: object = {}) =>
    JSON.stringify({ format: HISTORY_FORMAT, version: 1, exportedAt: T0, profile: PROFILE, sessions: [session('a')], ...extra });

  it('reads an old v1 file: one anonymous profile, sessions without owners', () => {
    const parsed = parseHistoryFile(v1());
    if (!parsed.ok) throw new Error('file should parse');
    expect(parsed.profiles).toEqual([]);
    expect(parsed.legacyProfile).toEqual(PROFILE);
    expect(parsed.sessions.map((s) => s.id)).toEqual(['a']);
    expect(parsed.sessions[0].profileId).toBeUndefined();
  });

  it('v1 file without a profile still parses', () => {
    const parsed = parseHistoryFile(v1({ profile: null }));
    if (!parsed.ok) throw new Error('file should parse');
    expect(parsed.legacyProfile).toBeNull();
  });

  it('keeps the owner of each session in a v2 file', () => {
    const json = buildHistoryFile([session('a', { profileId: 3 }), session('b', { profileId: 4 })], [REC], T0);
    const parsed = parseHistoryFile(json);
    if (!parsed.ok) throw new Error('file should parse');
    expect(parsed.sessions.map((s) => s.profileId)).toEqual([3, 4]);
  });

  it('writes the current version and refuses the next one', () => {
    expect(HISTORY_VERSION).toBe(2);
    const next = JSON.stringify({ format: HISTORY_FORMAT, version: 3, profiles: [], sessions: [] });
    expect(parseHistoryFile(next)).toEqual({ ok: false, error: 'newer-version' });
  });

  it('drops file profiles without a name or id and duplicates of an id', () => {
    const json = JSON.stringify({
      format: HISTORY_FORMAT,
      version: 2,
      profiles: [
        { ...PROFILE, id: 1, name: 'Настя', color: '#5AC8FA' },
        { ...PROFILE, id: 1, name: 'Двойник' },
        { ...PROFILE, id: 2, name: '  ' },
        { ...PROFILE, name: 'Без номера' },
        { ...PROFILE, id: 5, name: 'Лиза', color: 'red' },
      ],
      sessions: [],
    });
    const parsed = parseHistoryFile(json);
    if (!parsed.ok) throw new Error('file should parse');
    expect(parsed.profiles.map((p) => p.name)).toEqual(['Настя', 'Лиза']);
    expect(parsed.profiles[1].color).toBe('#FF8A3D');
  });
});

describe('resolveImportProfiles', () => {
  const hp = (id: number, name: string): HistoryProfile => ({ ...PROFILE, id, name, color: '#FF8A3D' });

  it('merges a profile with the same name, ignoring case', () => {
    const map = resolveImportProfiles([hp(1, 'настя')], [{ id: 9, name: 'Настя' }, { id: 8, name: 'Я' }], 8, 7);
    expect(map.get(1)).toEqual({ kind: 'existing', profileId: 9 });
  });

  it('sends a single unmatched profile into the active one', () => {
    const map = resolveImportProfiles([hp(1, 'Лиза')], [{ id: 8, name: 'Я' }], 8, 7);
    expect(map.get(1)).toEqual({ kind: 'active' });
  });

  it('creates profiles for several unmatched ones', () => {
    const map = resolveImportProfiles([hp(1, 'Лиза'), hp(2, 'Настя')], [{ id: 8, name: 'Я' }], 8, 7);
    expect(map.get(1)?.kind).toBe('create');
    expect(map.get(2)?.kind).toBe('create');
  });

  it('creates even a single profile on a phone without profiles', () => {
    const map = resolveImportProfiles([hp(1, 'Роман')], [], null, 7);
    expect(map.get(1)?.kind).toBe('create');
  });

  it('falls back to the active profile when the limit is reached', () => {
    const local = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: 'П' + i }));
    const map = resolveImportProfiles([hp(1, 'А'), hp(2, 'Б')], local, 1, 7);
    expect(map.get(1)?.kind).toBe('create');
    expect(map.get(2)).toEqual({ kind: 'active' });
  });
});
