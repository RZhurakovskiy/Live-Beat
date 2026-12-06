import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { setBackgroundColorAsync } from 'expo-system-ui';
import { Preloader } from './src/components/Preloader';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// Импорты ради побочного эффекта: при запуске, до любого экрана, регистрируют фоновую
// задачу геолокации и foreground-сервис Notifee. Android может поднять их сам, пока
// приложение в фоне, и к этому моменту они уже должны быть объявлены.
import './src/location/backgroundLocation';
import './src/workout/foregroundService';
import { getFlag, initDatabase, recalculateStoredCaloriesOnce, setFlag } from './src/db/database';
import { ONBOARDING_DONE_FLAG, resolveInitialRoute } from './src/onboarding';
import { startTimerCoach } from './src/workout/timerCoach';
import { startVoiceCoach } from './src/workout/voiceCoach';
import { restoreWorkoutDraft, startWorkoutDraftAutosave } from './src/workout/workoutDraft';
import { RootNavigator } from './src/navigation/RootNavigator';
import type { RootStackParamList } from './src/navigation/types';
import { useProfileStore } from './src/store/profileStore';
import { useSessionStore } from './src/store/sessionStore';
import { readThemePreference, THEME_PREFERENCE_FLAG } from './src/theme';
import type { ThemePreference } from './src/theme';
import { ThemeProvider, useTheme } from './src/themeContext';
import type { WorkoutSession } from './src/types';

// Прелоадер держится хотя бы столько, чтобы читаться как экран, а не как мелькание.
const MIN_PRELOADER_MS = 1400;

export default function App() {
  const [preference, setPreference] = useState<ThemePreference>('dark');
  const loadPreference = useCallback(async () => {
    setPreference(readThemePreference(await getFlag(THEME_PREFERENCE_FLAG)));
  }, []);
  const selectPreference = useCallback(async (next: ThemePreference) => {
    await setFlag(THEME_PREFERENCE_FLAG, next);
    setPreference(next);
  }, []);

  return (
    <ThemeProvider preference={preference} selectPreference={selectPreference}>
      <AppContent loadPreference={loadPreference} />
    </ThemeProvider>
  );
}

/**
 * Корень приложения. Пока открывается база, грузятся профиль, известный датчик,
 * черновик тренировки и шрифты, на экране прелоадер; потом навигатор.
 */
function AppContent({ loadPreference }: { loadPreference: () => Promise<void> }) {
  const { colors, scheme } = useTheme();
  const statusBarStyle = scheme === 'dark' ? 'light' : 'dark';
  const navigationTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        primary: colors.accentStart,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
        notification: colors.danger,
      },
    };
  }, [colors, scheme]);

  useEffect(() => {
    setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);
  // useState: от этих флагов зависит, что нарисовано, прелоадер или приложение.
  const [ready, setReady] = useState(false);
  const [minTimePassed, setMinTimePassed] = useState(false);
  /** Маршрут определяется после загрузки профиля и черновика, до монтирования стека. */
  const [launch, setLaunch] = useState<{ routeName: keyof RootStackParamList; session?: WorkoutSession }>({ routeName: 'Tabs' });
  const [fontsLoaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const loadProfile = useProfileStore((s) => s.loadProfile);
  const loadLastKnownDevice = useSessionStore((s) => s.loadLastKnownDevice);

  useEffect(() => {
    initDatabase()
      .then(async () => {
        const [seenWelcome] = await Promise.all([
          getFlag(ONBOARDING_DONE_FLAG).catch(() => null),
          loadProfile().catch(() => {}),
          loadLastKnownDevice().catch(() => {}),
          loadPreference().catch(() => {}),
        ]);
        const [, restored] = await Promise.all([
          recalculateStoredCaloriesOnce().catch(() => 0),
          restoreWorkoutDraft().catch(() => ({ kind: 'none' as const })),
        ]);
        const { profile, profiles, loaded } = useProfileStore.getState();
        setLaunch({
          routeName: resolveInitialRoute({
            profileLoaded: loaded,
            hasProfile: profile !== null,
            profileCount: profiles.length,
            seenWelcome: Boolean(seenWelcome),
            workoutToRestore: restored.kind,
          }),
          session: restored.kind === 'finished' ? restored.session : undefined,
        });
      })
      .catch(() => {})
      .finally(() => {
        startWorkoutDraftAutosave();
        startVoiceCoach();
        startTimerCoach();
        setReady(true);
      });
  }, [loadProfile, loadLastKnownDevice, loadPreference]);

  useEffect(() => {
    const timer = setTimeout(() => setMinTimePassed(true), MIN_PRELOADER_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!ready || !fontsLoaded || !minTimePassed) {
    return (
      <>
        <Preloader fontsReady={fontsLoaded} />
        <StatusBar style={statusBarStyle} />
      </>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <NavigationContainer theme={navigationTheme}>
          <RootNavigator initialRouteName={launch.routeName} restoredSession={launch.session} />
        </NavigationContainer>
        <StatusBar style={statusBarStyle} />
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
