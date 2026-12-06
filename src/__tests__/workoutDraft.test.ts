jest.mock('react-native', () => ({ AppState: { addEventListener: jest.fn() } }));
jest.mock('../db/database', () => ({
  clearWorkoutDraft: jest.fn(),
  loadWorkoutDraft: jest.fn(),
  saveFinishedWorkout: jest.fn(),
  saveWorkoutDraft: jest.fn(),
}));
jest.mock('../location/backgroundLocation', () => ({
  startOutdoorTracking: jest.fn().mockResolvedValue(undefined),
  stopOutdoorTracking: jest.fn().mockResolvedValue(undefined),
}));

const START = 1_800_000_000_000;

function modules() {
  const db = jest.mocked(require('../db/database') as typeof import('../db/database'));
  const draft = require('../workout/workoutDraft') as typeof import('../workout/workoutDraft');
  const { useSessionStore } = require('../store/sessionStore') as typeof import('../store/sessionStore');
  const location = jest.mocked(require('../location/backgroundLocation') as typeof import('../location/backgroundLocation'));
  return { db, draft, location, useSessionStore };
}

beforeEach(() => {
  jest.resetModules();
  jest.spyOn(Date, 'now').mockReturnValue(START + 60_000);
});

afterEach(() => jest.restoreAllMocks());

it('restores a legacy active draft in sensor mode with its existing pause and route', async () => {
  const { db, draft, location, useSessionStore } = modules();
  const route = [{ lat: 60, lng: 30, t: START + 10_000 }];
  db.loadWorkoutDraft.mockResolvedValue(JSON.stringify({ mode: 'outdoor', startedAt: START, pausedAt: START + 40_000, route }));

  expect(await draft.restoreWorkoutDraft()).toEqual({ kind: 'active' });
  expect(useSessionStore.getState().activeWorkout).toMatchObject({ sensorMode: 'withSensor', pausedAt: START + 40_000, route });
  expect(location.startOutdoorTracking).toHaveBeenCalledTimes(1);
});

it('returns unsaved results with the same session ID and restores the sensor choice', async () => {
  const { db, draft, location, useSessionStore } = modules();
  db.loadWorkoutDraft.mockResolvedValue(JSON.stringify({
    mode: 'outdoor', sensorMode: 'withoutSensor', startedAt: START,
    status: 'finished', finishedAt: START + 40_000, sessionId: 'original-workout',
  }));

  expect(await draft.restoreWorkoutDraft()).toMatchObject({
    kind: 'finished', session: { id: 'original-workout', durationSec: 40, avgHr: 0 },
  });
  expect(useSessionStore.getState().sensorMode).toBe('withoutSensor');
  expect(useSessionStore.getState().activeWorkout).toBeNull();
  expect(location.startOutdoorTracking).not.toHaveBeenCalled();
  expect(location.stopOutdoorTracking).toHaveBeenCalledTimes(1);
});

it('queues pause, resume and finish behind an in-flight autosave in that order', async () => {
  const { db, draft, useSessionStore } = modules();
  let releaseFirstWrite = () => {};
  db.saveWorkoutDraft.mockImplementationOnce(() => new Promise<void>((resolve) => { releaseFirstWrite = resolve; }));
  db.saveWorkoutDraft.mockResolvedValue(undefined);
  draft.startWorkoutDraftAutosave();
  const session = useSessionStore.getState();
  session.setSensorMode('withoutSensor');
  session.startWorkout('treadmill', null);
  await Promise.resolve();
  session.pauseWorkout();
  session.resumeWorkout();
  const finishing = draft.markDraftFinished(useSessionStore.getState().activeWorkout!, 'original-workout', Date.now());

  expect(db.saveWorkoutDraft).toHaveBeenCalledTimes(1);
  releaseFirstWrite();
  await finishing;
  const writes = db.saveWorkoutDraft.mock.calls.map(([json]) => JSON.parse(json));
  expect(writes).toMatchObject([
    { status: 'active', pausedAt: null },
    { status: 'active', pausedAt: Date.now() },
    { status: 'active', pausedAt: null },
    { status: 'finished', sessionId: 'original-workout', sensorMode: 'withoutSensor' },
  ]);
});

const profileRecord = (id: number, name: string) => ({
  id, name, color: '#FF8A3D', sortOrder: id, weightKg: 60, age: 30, gender: 'female' as const,
});

it('switches to the profile that owns the draft before restoring the workout', async () => {
  const { db, draft } = modules();
  const { useProfileStore } = require('../store/profileStore') as typeof import('../store/profileStore');
  const switchProfile = jest.fn().mockResolvedValue(undefined);
  useProfileStore.setState({ profiles: [profileRecord(3, 'А'), profileRecord(4, 'Б')], activeId: 3, switchProfile });
  db.loadWorkoutDraft.mockResolvedValue(JSON.stringify({ mode: 'outdoor', startedAt: START, profileId: 4 }));

  await draft.restoreWorkoutDraft();
  expect(switchProfile).toHaveBeenCalledWith(4);
});

it('does not switch when the owner is already selected, gone, or unknown', async () => {
  const { db, draft } = modules();
  const { useProfileStore } = require('../store/profileStore') as typeof import('../store/profileStore');
  const switchProfile = jest.fn().mockResolvedValue(undefined);
  useProfileStore.setState({ profiles: [profileRecord(3, 'А')], activeId: 3, switchProfile });

  for (const profileId of [3, 9, undefined]) {
    db.loadWorkoutDraft.mockResolvedValue(JSON.stringify({ mode: 'outdoor', startedAt: START, profileId }));
    await draft.restoreWorkoutDraft();
    useSessionStoreReset();
  }
  expect(switchProfile).not.toHaveBeenCalled();

  function useSessionStoreReset() {
    const { useSessionStore } = require('../store/sessionStore') as typeof import('../store/sessionStore');
    useSessionStore.setState({ activeWorkout: null });
  }
});

it('stores the selected profile in the draft it writes', async () => {
  const { db, draft, useSessionStore } = modules();
  const { useProfileStore } = require('../store/profileStore') as typeof import('../store/profileStore');
  useProfileStore.setState({ profiles: [profileRecord(4, 'Б')], activeId: 4 });
  db.saveWorkoutDraft.mockResolvedValue(undefined);
  draft.startWorkoutDraftAutosave();
  useSessionStore.getState().startWorkout('treadmill', null);
  await Promise.resolve();
  expect(JSON.parse(db.saveWorkoutDraft.mock.calls[0][0])).toMatchObject({ profileId: 4 });
});
