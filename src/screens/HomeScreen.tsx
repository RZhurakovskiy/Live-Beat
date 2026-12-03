import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BLUETOOTH_OFF_FOOTER } from '../ble/bluetoothState';
import { connectAndSubscribe } from '../ble/connectionManager';
import { requestEnableBluetooth, subscribeBluetoothReadiness } from '../ble/heartRate';
import { BottomCta } from '../components/BottomCta';
import { ActivityGrid } from '../components/ActivityGrid';
import { IntervalCard } from '../components/IntervalCard';
import { ModeCard } from '../components/ModeCard';
import { PlannedRouteCard } from '../components/PlannedRouteCard';
import { SensorBattery } from '../components/SensorBattery';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import { TargetZoneCard } from '../components/TargetZoneCard';
import { TargetZoneRange } from '../components/TargetZonePicker';
import {
  checkLocationReadiness,
  LocationReadiness,
  requestEnableLocation,
  requestLocationPermissions,
  startOutdoorTracking,
} from '../location/backgroundLocation';
import { TabScreenProps } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { colors, fonts, spacing } from '../theme';
import { IntervalSettings, WorkoutMode } from '../types';
import { isValidConfig, presetConfig } from '../utils/intervals';
import { activityOf } from '../workout/activities';
import { beginWorkoutService } from '../workout/workoutService';

type Props = TabScreenProps<'Workout'>;

const OUTDOOR_FOOTER: Record<LocationReadiness, { text: string; tone: 'ok' | 'warning' }> = {
  'no-permission': { text: 'Нужно разрешение на геолокацию', tone: 'warning' },
  'services-off': { text: 'Геолокация на телефоне выключена', tone: 'warning' },
  ready: { text: 'GPS включён', tone: 'ok' },
};

/**
 * Вкладка «Тренировка»: выбор режима, целевая зона и старт. Без подключённого
 * датчика старт недоступен; строка внизу ведёт к подключению. После выгрузки
 * приложения возвращает на недоконченную тренировку или на её итоги.
 */
export function HomeScreen({ navigation }: Props) {
  // useState: всё это видно на экране (выбранный режим, зона, загрузка на кнопке,
  // строка датчика, футер карточки вида с GPS), смена обязана его перерисовать.
  const [mode, setMode] = useState<WorkoutMode>('treadmill');
  const [targetZoneRange, setTargetZoneRange] = useState<TargetZoneRange | null>(null);
  const [intervalConfig, setIntervalConfig] = useState<IntervalSettings>(() => presetConfig('tabata'));
  const [starting, setStarting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [locationState, setLocationState] = useState<LocationReadiness>('no-permission');
  // useState: подпись про датчик и бейдж вверху зависят от того, включён ли Bluetooth.
  const [bluetoothOff, setBluetoothOff] = useState(false);
  const withoutSensor = useSessionStore((s) => s.sensorMode === 'withoutSensor');
  const connectionStatus = useSessionStore((s) => s.connectionStatus);
  const connectedDevice = useSessionStore((s) => s.connectedDevice);
  const batteryPercent = useSessionStore((s) => s.batteryPercent);
  const lastKnownDevice = useSessionStore((s) => s.lastKnownDevice);
  const hasActiveWorkout = useSessionStore((s) => s.activeWorkout !== null);
  const startWorkout = useSessionStore((s) => s.startWorkout);

  const isConnected = connectionStatus === 'connected';
  const activity = activityOf(mode);

  /** Статус Bluetooth относится только к варианту с пульсометром. */
  useEffect(() => {
    if (withoutSensor) return;
    return subscribeBluetoothReadiness((readiness) => setBluetoothOff(readiness === 'off'));
  }, [withoutSensor]);

  // useRef, а не useState: одноразовый предохранитель «уже пробовали подключиться».
  // На экране он не виден. Состояние дало бы лишнюю перерисовку, а попав в
  // зависимости эффекта, перезапускало бы его от собственной записи.
  const attemptedAutoReconnect = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const refresh = () => {
        checkLocationReadiness().then(setLocationState);
      };
      refresh();
      // Геолокацию включают в шторке или в системных настройках, не уходя с экрана.
      // `focus` приходит, когда закрыли шторку, `change` при возврате из настроек.
      const focusSub = AppState.addEventListener('focus', refresh);
      const changeSub = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => {
        focusSub.remove();
        changeSub.remove();
      };
    }, []),
  );

  /** Пробует подключить последний ремень после выбора режима с пульсометром. */
  useEffect(() => {
    if (withoutSensor || attemptedAutoReconnect.current) return;
    if (connectionStatus === 'disconnected' && lastKnownDevice) {
      attemptedAutoReconnect.current = true;
      connectAndSubscribe(lastKnownDevice.id, lastKnownDevice.name).catch(() => {});
    }
  }, [withoutSensor, connectionStatus, lastKnownDevice]);

  /** Возвращает на экран восстановленной тренировки. */
  useEffect(() => {
    if (!hasActiveWorkout) return;
    beginWorkoutService();
    navigation.navigate('ActiveWorkout');
  }, [hasActiveWorkout, navigation]);

  // Приложение выгрузили, пока были открыты итоги: тренировка закончена, но не
  // сохранена. Возвращаем тот экран, а не теряем её молча.
  const pendingSession = useSessionStore((s) => s.pendingSession);
  useEffect(() => {
    if (!pendingSession) return;
    navigation.navigate('WorkoutSummary', { session: pendingSession });
  }, [pendingSession, navigation]);

  // Строка внизу заодно путь обратно к датчику: есть знакомый ремень, подключаемся к
  // нему, нет, открываем сопряжение.
  const handleSensorTap = async () => {
    if (isConnected) return;
    // Выключенный Bluetooth сначала просим включить: без него подключаться не к чему.
    if (bluetoothOff) {
      requestEnableBluetooth();
      return;
    }
    if (!lastKnownDevice) {
      navigation.navigate('ScanDevice');
      return;
    }
    setReconnecting(true);
    try {
      await connectAndSubscribe(lastKnownDevice.id, lastKnownDevice.name);
    } catch {
      navigation.navigate('ScanDevice');
    } finally {
      setReconnecting(false);
    }
  };

  const handleStart = async () => {
    if (activity.timer === 'interval' && !isValidConfig(intervalConfig)) {
      Alert.alert('Проверьте интервалы', 'Работа от 5 секунд, раундов от 1 до 100.');
      return;
    }
    setStarting(true);
    try {
      if (activity.hasGps) {
        const granted = await requestLocationPermissions();
        const readiness = granted ? await checkLocationReadiness() : 'no-permission';
        setLocationState(readiness);
        if (readiness === 'no-permission') {
          Alert.alert(
            'Нет доступа к геолокации',
            'Без него маршрут не запишется. Разрешите доступ к местоположению в настройках приложения, в любом режиме.',
            [
              { text: 'Отмена', style: 'cancel' },
              { text: 'Открыть настройки', onPress: () => Linking.openSettings().catch(() => {}) },
            ],
          );
          return;
        }
        if (readiness === 'services-off') {
          // Просим включить окном в один тап. Если оно сработало, тренировка стартует сразу,
          // без второго нажатия. Если нет, открылись настройки (или человек отказался):
          // дальше пусть включит и начнёт заново, молча стартовать после возврата неожиданно.
          const outcome = await requestEnableLocation();
          if (outcome !== 'enabled') {
            if (outcome === 'declined') {
              Alert.alert('Геолокация выключена', 'Без неё маршрут не запишется. Включите геолокацию и начните тренировку.');
            }
            return;
          }
          setLocationState('ready');
        }
        await startOutdoorTracking();
      }
      await beginWorkoutService();
      startWorkout(mode, targetZoneRange, activity.timer === 'interval' ? intervalConfig : null);
      navigation.navigate('ActiveWorkout');
    } finally {
      setStarting(false);
    }
  };

  const sensorFooter = isConnected
    ? 'Трансляция пульса включена'
    : bluetoothOff
      ? BLUETOOTH_OFF_FOOTER
      : reconnecting
        ? 'Подключаемся к датчику…'
        : lastKnownDevice
          ? `Нажмите, чтобы подключить ${lastKnownDevice.name}`
          : 'Датчик не подключён - нажмите, чтобы выбрать';

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        badge={withoutSensor ? 'БЕЗ ПУЛЬСОМЕТРА' : isConnected ? 'ГОТОВ К СТАРТУ' : 'НЕТ ДАТЧИКА'}
        badgeTone={withoutSensor || isConnected ? 'neutral' : 'warning'}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenTitle
          title="Режим тренировки"
          subtitle="Выберите тип активности."
        />

        {!withoutSensor && <TargetZoneCard value={targetZoneRange} onChange={setTargetZoneRange} />}

        <ActivityGrid selected={mode} onSelect={setMode} />
        <ModeCard
          activity={activity}
          footer={activity.hasGps ? OUTDOOR_FOOTER[locationState].text : 'Без GPS'}
          footerTone={activity.hasGps ? OUTDOOR_FOOTER[locationState].tone : 'muted'}
        />
        {activity.timer === 'interval' && <IntervalCard value={intervalConfig} onChange={setIntervalConfig} />}
        {activity.hasGps && <PlannedRouteCard />}
      </ScrollView>

      <BottomCta
        label="Начать тренировку"
        onPress={handleStart}
        disabled={withoutSensor || !isConnected}
        loading={starting}
      />
      {!withoutSensor && (
        <>
          <TouchableOpacity
            style={styles.sensorLine}
            activeOpacity={isConnected ? 1 : 0.7}
            onPress={handleSensorTap}
            disabled={isConnected || reconnecting}
          >
            <View style={[styles.sensorDot, isConnected ? styles.dotOn : styles.dotOff]} />
            <Text style={styles.sensorText}>
              {sensorFooter}
              {isConnected && connectedDevice ? ` · ${connectedDevice.name}` : ''}
            </Text>
          </TouchableOpacity>
          {isConnected && <SensorBattery percent={batteryPercent} />}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  content: {
    gap: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  sensorLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  sensorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotOn: {
    backgroundColor: colors.green,
  },
  dotOff: {
    backgroundColor: colors.amber,
  },
  sensorText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
});
