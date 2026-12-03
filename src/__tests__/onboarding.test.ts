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

  it('opens the workout tab on a normal launch with a saved profile', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, seenWelcome: true })).toBe('Tabs');
  });

  it('uses the workout tab when restoring a draft', () => {
    expect(resolveInitialRoute({ ...freshLaunch, hasProfile: true, hasWorkoutToRestore: true })).toBe('Tabs');
    expect(resolveInitialRoute({ ...freshLaunch, hasWorkoutToRestore: true })).toBe('Tabs');
  });

  it('uses the normal tabs if the profile could not be read', () => {
    expect(resolveInitialRoute({ ...freshLaunch, profileLoaded: false })).toBe('Tabs');
  });
});
