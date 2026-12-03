import type { WorkoutSession } from '../types';
import { aggregateSessions } from '../utils/statsAggregation';

const treadmill: WorkoutSession = {
  id: 'treadmill',
  mode: 'treadmill',
  startedAt: 0,
  endedAt: 60_000,
  durationSec: 60,
  avgHr: 0,
  maxHr: 0,
  minHr: 0,
  hrSamples: [],
};

it('counts all GPS and indoor activity but weights average pulse by measured sessions only', () => {
  const sessions: WorkoutSession[] = [
    treadmill,
    { ...treadmill, id: 'walk', mode: 'outdoor', distanceMeters: 200 },
    { ...treadmill, id: 'measured-short', avgHr: 120, minHr: 100, maxHr: 130, durationSec: 30 },
    { ...treadmill, id: 'measured-long', avgHr: 160, minHr: 150, maxHr: 170, durationSec: 90 },
  ];

  expect(aggregateSessions(sessions, null)).toMatchObject({
    sessionCount: 4,
    totalDurationSec: 240,
    totalDistanceMeters: 200,
    avgHr: 150,
  });
  expect(aggregateSessions([treadmill], null).avgHr).toBe(0);
  expect(aggregateSessions([treadmill], null).totalCalories).toBeNull();
});
