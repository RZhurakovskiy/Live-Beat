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
