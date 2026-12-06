import { useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { useSessionStore } from '../store/sessionStore';
import { fonts } from '../theme';
import { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const ICONS: Record<keyof TabParamList, keyof typeof Ionicons.glyphMap> = {
  Workout: 'pulse',
  History: 'time-outline',
  Settings: 'settings-outline',
};

/** Нижние вкладки: «Тренировка», «История», «Настройки». */
export function TabNavigator() {
  const { colors } = useTheme();
  const withoutSensor = useSessionStore((state) => state.sensorMode === 'withoutSensor');
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accentStart,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          // Высоту не задаём: навигатор сам прибавляет системную полосу жестов снизу и
          // растёт под крупный системный шрифт. Жёсткие 64 обрезали подписи вкладок.
          paddingTop: 6,
          paddingBottom: 6,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.semibold,
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarIcon: ({ color, size }) => (
          <Ionicons
            name={route.name === 'Workout' && withoutSensor ? 'stopwatch-outline' : ICONS[route.name]}
            size={size - 2}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Workout" component={HomeScreen} options={{ title: 'Тренировка' }} />
      <Tab.Screen name="History" component={HistoryScreen} options={{ title: 'История' }} />
      <Tab.Screen name="Settings" component={SetupScreen} options={{ title: 'Настройки' }} />
    </Tab.Navigator>
  );
}
