import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActiveWorkoutScreen } from '../screens/ActiveWorkoutScreen';
import { ChooseProfileScreen } from '../screens/ChooseProfileScreen';
import { BleLogScreen } from '../screens/BleLogScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { ScanDeviceScreen } from '../screens/ScanDeviceScreen';
import { SensorModeScreen } from '../screens/SensorModeScreen';
import { SessionDetailsScreen } from '../screens/SessionDetailsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { WorkoutSummaryScreen } from '../screens/WorkoutSummaryScreen';
import type { WorkoutSession } from '../types';
import { TabNavigator } from './TabNavigator';
import { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

interface Props {
  /** Стартовый экран после загрузки профиля и проверки черновика тренировки. */
  initialRouteName: keyof RootStackParamList;
  restoredSession?: WorkoutSession;
}

/** Корневой стек: интро, вкладки и всё, что открывается поверх них. У всех экранов свои шапки. */
export function RootNavigator({ initialRouteName, restoredSession }: Props) {
  return (
    <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="ChooseProfile" component={ChooseProfileScreen} />
      <Stack.Screen name="SensorMode" component={SensorModeScreen} />
      <Stack.Screen name="Setup">
        {({ navigation }) => <SetupScreen onBack={navigation.goBack} />}
      </Stack.Screen>
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen name="ScanDevice" component={ScanDeviceScreen} options={{ presentation: 'modal' }} />
      {/* Идущая тренировка накрывает вкладки: уйти от неё жестом или вкладкой нельзя. */}
      <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen
        name="WorkoutSummary"
        component={WorkoutSummaryScreen}
        initialParams={restoredSession ? { session: restoredSession } : undefined}
        options={{ gestureEnabled: false }}
      />
      <Stack.Screen name="SessionDetails" component={SessionDetailsScreen} />
      <Stack.Screen name="Stats" component={StatsScreen} />
      <Stack.Screen name="BleLog" component={BleLogScreen} />
    </Stack.Navigator>
  );
}
