import { resolveInitialRoute } from '../onboarding';

const freshLaunch = {
  profileLoaded: true,
  hasProfile: false,
  seenWelcome: false,
  workoutToRestore: 'none' as const,
};

describe('resolveInitialRoute', () => {
  it('starts fresh installations with the welcome screen', () => {
    expect(resolveInitialRoute(freshLaunch)).toBe('Welcome');
  });

  it('resumes profile entry if the welcome screen was already seen', () => {
    expect(resolveInitialRoute({ ...freshLaunch, seenWelcome: true })).toBe('Profile');
  });

  it('opens the sensor choice on a normal launch with a saved profile', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, seenWelcome: true })).toBe('SensorMode');
  });

  it('asks who is training when the device has several profiles', () => {
    const several = { ...freshLaunch, hasProfile: true, seenWelcome: true, profileCount: 2 };
    expect(resolveInitialRoute(several)).toBe('ChooseProfile');
    expect(resolveInitialRoute({ ...several, profileCount: 1 })).toBe('SensorMode');
  });

  it('restores a workout before asking who is training', () => {
    const several = { ...freshLaunch, hasProfile: true, seenWelcome: true, profileCount: 3 };
    expect(resolveInitialRoute({ ...several, workoutToRestore: 'active' })).toBe('ActiveWorkout');
    expect(resolveInitialRoute({ ...several, workoutToRestore: 'finished' })).toBe('WorkoutSummary');
  });

  it('opens the active workout directly when a draft exists', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, workoutToRestore: 'active' })).toBe('ActiveWorkout');
    expect(resolveInitialRoute({ ...freshLaunch, workoutToRestore: 'active' })).toBe('ActiveWorkout');
  });

  it('opens unsaved results before the regular sensor choice', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, workoutToRestore: 'finished' })).toBe('WorkoutSummary');
  });

  it('uses the normal tabs if the profile could not be read', () => {
    expect(resolveInitialRoute({ ...freshLaunch, profileLoaded: false })).toBe('Tabs');
  });
});
