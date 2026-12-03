import { useSessionStore } from '../store/sessionStore';

jest.mock('../db/database', () => ({ getKnownDevice: jest.fn() }));

afterEach(() => useSessionStore.setState(useSessionStore.getInitialState(), true));

it('keeps samples from an already connected strap out of a workout without a sensor', () => {
  const store = useSessionStore.getState();
  store.setConnectionStatus('connected');
  store.setSensorMode('withoutSensor');
  store.startWorkout('treadmill', { min: 2, max: 3 });
  store.addHrSample(145);
  store.pauseWorkout();

  expect(useSessionStore.getState()).toMatchObject({
    activeWorkout: { sensorMode: 'withoutSensor', hrSamples: [], currentBpm: null, targetZoneRange: null },
    recoveryProbe: null,
  });
});
