import { resolveInitialRoute } from '../onboarding';

const freshLaunch = {
  profileLoaded: true,
  hasProfile: false,
  seenWelcome: false,
  hasWorkoutToRestore: false,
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

  it('lets the workout tab restore existing work before offering a new sensor choice', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, hasWorkoutToRestore: true })).toBe('Tabs');
    expect(resolveInitialRoute({ ...freshLaunch, hasWorkoutToRestore: true })).toBe('Tabs');
  });

  it('uses the normal tabs if the profile could not be read', () => {
    expect(resolveInitialRoute({ ...freshLaunch, profileLoaded: false })).toBe('Tabs');
  });
});
