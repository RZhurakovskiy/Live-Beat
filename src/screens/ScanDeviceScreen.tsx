import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Device } from 'react-native-ble-plx';
import { connectAndSubscribe } from '../ble/connectionManager';
import { pickAdvertisedName } from '../ble/deviceInfo';
import {
  openBluetoothSettings,
  requestBlePermissions,
  requestEnableBluetooth,
  scanForHeartRateDevices,
  subscribeBluetoothReadiness,
} from '../ble/heartRate';
import { BottomCta } from '../components/BottomCta';
import { ScanPulse } from '../components/ScanPulse';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import { SignalBars } from '../components/SignalBars';
import { RootStackScreenProps } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { fonts, radii, spacing } from '../theme';

type Props = RootStackScreenProps<'ScanDevice'>;

// Ремень, которым пользуется владелец. Макет помечает его как рекомендуемый.
const RECOMMENDED = /magene/i;

interface Found {
  id: string;
  name: string;
  rssi: number | null;
}

type Phase = 'scanning' | 'found' | 'error' | 'bluetooth-off' | 'permission' | 'reconnecting';

/**
 * Подключает известный датчик или ищет новый после выдачи разрешений и включения Bluetooth.
 * При входе с экрана выбора режима после подключения открывает вкладку «Тренировка».
 */
export function ScanDeviceScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // useState: список, выбор, загрузка и ошибка рисуются на экране.
  const [devices, setDevices] = useState<Found[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [knownName, setKnownName] = useState<string | null>(null);
  const [search, setSearch] = useState(() => ({ tryKnown: route.params !== undefined }));
  // useState: от него зависит, показывать ли «Bluetooth выключен» вместо радара.
  const [bluetoothOff, setBluetoothOff] = useState(false);
  // useRef, а не useState: флаг «экран ещё открыт» читает асинхронный `startScan` после ожидания
  // включения Bluetooth, где состояние осталось бы таким, каким было в момент вызова. Перерисовки
  // он не требует. Без него поиск стартовал бы уже после ухода с экрана и не остановился.
  const alive = useRef(true);
  // useRef, а не useState: здесь хранится функция остановки сканирования, а не
  // данные для отрисовки. Её читает `stop`, созданный один раз через useCallback без
  // зависимостей; состояние он видел бы таким, каким оно было в первом рендере, то
  // есть null, и остановить сканирование не смог бы.
  const stopScan = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    stopScan.current?.();
    stopScan.current = null;
  }, []);

  const fromModeSelection = route.params?.source === 'sensorMode';
  const finish = useCallback(() => {
    if (!navigation.isFocused()) return;
    if (fromModeSelection) navigation.replace('Tabs', { screen: 'Workout' });
    else navigation.goBack();
  }, [fromModeSelection, navigation]);

  useEffect(() => {
    alive.current = true;
    let active = true;
    let started = false;
    let unsubscribe: (() => void) | undefined;
    setError(null);
    setPermissionDenied(false);
    setBluetoothOff(false);
    setKnownName(null);

    /** Ищет новые датчики или подхватывает уже известный ремень. */
    async function connectOrScan() {
      const known = search.tryKnown ? useSessionStore.getState().lastKnownDevice : null;
      if (known) {
        setKnownName(known.name);
        try {
          await connectAndSubscribe(known.id, known.name);
          if (active) finish();
          return;
        } catch {
          if (!active) return;
        } finally {
          if (active) setKnownName(null);
        }
      }

      stopScan.current = scanForHeartRateDevices(
        (device: Device) => {
          if (!active) return;
          const saved = useSessionStore.getState().lastKnownDevice;
          const name =
            saved?.id === device.id ? saved.name : (pickAdvertisedName(device.name, device.localName) ?? 'Пульсометр');
          setDevices((prev) => {
            const entry: Found = { id: device.id, name, rssi: device.rssi };
            const index = prev.findIndex((d) => d.id === device.id);
            if (index === -1) return [...prev, entry];
            const next = [...prev];
            next[index] = entry;
            return next;
          });
        },
        () => { if (active) setError('Ошибка сканирования Bluetooth'); },
      );
    }

    /** Проверяет разрешение и начинает подключение только на включённом адаптере. */
    async function prepareBluetooth() {
      const permitted = await requestBlePermissions();
      if (!active) return;
      if (!permitted) {
        setPermissionDenied(true);
        return;
      }
      unsubscribe = subscribeBluetoothReadiness((state) => {
        if (!active || started) return;
        setPermissionDenied(state === 'unauthorized');
        setBluetoothOff(state === 'off');
        if (state === 'unsupported') setError('Bluetooth недоступен на этом устройстве');
        if (state !== 'ready') return;
        started = true;
        setError(null);
        void connectOrScan().catch(() => {
          if (active) setError('Не удалось начать поиск датчиков');
        });
      });
    }

    void prepareBluetooth().catch(() => {
      if (active) setError('Не удалось проверить Bluetooth');
    });
    return () => {
      active = false;
      alive.current = false;
      unsubscribe?.();
      stop();
    };
  }, [finish, search, stop]);

  // Первый найденный ремень выбирается сам, чтобы кнопка подключения работала сразу.
  // Рекомендуемый перехватывает выбор, если появится позже.
  useEffect(() => {
    if (devices.length === 0) return;
    const recommended = devices.find((d) => RECOMMENDED.test(d.name));
    setSelectedId((current) => {
      if (recommended) return recommended.id;
      return current ?? devices[0].id;
    });
  }, [devices]);

  const handleConnect = async () => {
    const device = devices.find((d) => d.id === selectedId);
    if (!device || connecting) return;
    // Сначала останавливаем сканирование: на Android идущий поиск делает
    // подключение медленнее и ненадёжнее.
    stop();
    setConnecting(true);
    setError(null);
    try {
      await connectAndSubscribe(device.id, device.name);
      if (alive.current) finish();
    } catch {
      if (alive.current) setError('Не удалось подключиться');
    } finally {
      if (alive.current) setConnecting(false);
    }
  };

  const handleRetry = () => {
    setSearch({ tryKnown: search.tryKnown });
  };

  const handlePickAnother = () => {
    setDevices([]);
    setSelectedId(null);
    setSearch({ tryKnown: false });
  };

  let phase: Phase = devices.length > 0 ? 'found' : 'scanning';
  if (knownName) phase = 'reconnecting';
  if (error) phase = 'error';
  if (bluetoothOff) phase = 'bluetooth-off';
  if (permissionDenied) phase = 'permission';

  const SUBTITLE: Record<Phase, string> = {
    scanning: 'Ищем пульсометры в радиусе действия Bluetooth. Поднесите датчик ближе.',
    found: 'Выберите датчик для подключения. Мы рекомендуем использовать Magene H64 для максимальной точности.',
    error: 'Возникла проблема при установлении связи с пульсометром.',
    'bluetooth-off': 'Чтобы найти датчик, нужен включённый Bluetooth.',
    permission: 'Разрешите LiveBeat искать устройства поблизости.',
    reconnecting: 'Пробуем подключить последний использованный датчик.',
  };

  const BADGE: Record<Phase, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }> = {
    scanning: { label: 'ПОИСК', tone: 'neutral' },
    found: { label: 'НАЙДЕНО', tone: 'success' },
    error: { label: 'ОШИБКА', tone: 'danger' },
    'bluetooth-off': { label: 'BLUETOOTH ВЫКЛ', tone: 'warning' },
    permission: { label: 'НУЖЕН ДОСТУП', tone: 'warning' },
    reconnecting: { label: 'ПОДКЛЮЧЕНИЕ', tone: 'neutral' },
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader dotColor={colors.green} badge={BADGE[phase].label} badgeTone={BADGE[phase].tone} />

      <View style={styles.titleWrap}>
        <ScreenTitle title={phase === 'reconnecting' ? 'Подключение датчика' : 'Поиск датчика'} subtitle={SUBTITLE[phase]} />
      </View>

      {phase === 'scanning' && (
        <View style={styles.center}>
          <ScanPulse />
          <Text style={styles.centerTitle}>Поиск устройств поблизости…</Text>
          <Text style={styles.centerHint}>Убедитесь, что датчик включён и находится рядом</Text>
        </View>
      )}

      {phase === 'reconnecting' && (
        <View style={styles.center}>
          <ScanPulse />
          <Text style={styles.centerTitle} accessibilityLiveRegion="polite">{knownName}</Text>
          <Text style={styles.centerHint}>Если датчик недоступен, откроется поиск.</Text>
        </View>
      )}

      {phase === 'permission' && (
        <View style={styles.center}>
          <Text style={styles.centerTitle}>Разрешите доступ к Bluetooth</Text>
          <Text style={styles.centerHint}>Если Android больше не показывает запрос, откройте настройки приложения.</Text>
        </View>
      )}

      {phase === 'bluetooth-off' && (
        <View style={styles.center}>
          <View style={[styles.errorCircle, { borderColor: colors.amber }]}>
            <Ionicons name="bluetooth" size={34} color={colors.iconAmber} />
          </View>
          <Text style={styles.errorTitle}>Bluetooth выключен</Text>
          <Text style={styles.centerHint}>
            Включите его в шторке Android или кнопкой ниже. Поиск начнётся сам, как только Bluetooth включится.
          </Text>
        </View>
      )}

      {phase === 'error' && (
        <View style={styles.center}>
          <View style={styles.errorCircle}>
            <Ionicons name="alert" size={34} color={colors.iconDanger} />
          </View>
          <Text style={styles.errorTitle}>{error}</Text>
          <Text style={styles.centerHint}>
            Проверьте, что датчик включён, находится близко к телефону, и попробуйте снова.
          </Text>
        </View>
      )}

      {phase === 'found' && (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {devices.map((device) => {
            const selected = device.id === selectedId;
            return (
              <TouchableOpacity
                key={device.id}
                style={[styles.row, selected && styles.rowSelected]}
                activeOpacity={0.85}
                onPress={() => setSelectedId(device.id)}
              >
                <View style={styles.rowIcon}>
                  <Ionicons name="heart" size={18} color={selected ? colors.green : colors.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowName, selected && styles.rowNameSelected]}>{device.name}</Text>
                  <Text style={styles.rowId}>ID: {device.id}</Text>
                </View>
                <SignalBars rssi={device.rssi} color={selected ? colors.green : colors.textSecondary} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {(phase === 'scanning' || phase === 'reconnecting') && (
        <BottomCta label="Отмена" variant="outline" onPress={() => navigation.goBack()} />
      )}

      {phase === 'permission' && (
        <BottomCta
          label="Повторить"
          onPress={handleRetry}
          secondaryLabel="Открыть настройки"
          onSecondaryPress={() => { Linking.openSettings().catch(() => {}); }}
        />
      )}

      {phase === 'bluetooth-off' && (
        <BottomCta
          label="Включить Bluetooth"
          onPress={() => requestEnableBluetooth()}
          secondaryLabel="Открыть настройки"
          onSecondaryPress={() => openBluetoothSettings()}
        />
      )}

      {phase === 'found' && (
        <BottomCta
          label="Подключить"
          onPress={handleConnect}
          disabled={selectedId === null}
          loading={connecting}
        />
      )}

      {phase === 'error' && (
        <BottomCta
          label="Повторить"
          onPress={handleRetry}
          secondaryLabel="Выбрать другой датчик"
          onSecondaryPress={handlePickAnother}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  titleWrap: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  centerTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 16,
    fontWeight: '700',
    marginTop: spacing.xl,
    textAlign: 'center',
  },
  centerHint: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  errorCircle: {
    width: 72,
    height: 72,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  errorTitle: {
    color: colors.danger,
    fontFamily: fonts.bold,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  list: {
    flexGrow: 1,
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    padding: spacing.md,
  },
  rowSelected: {
    borderColor: colors.green,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 15,
    fontWeight: '700',
  },
  rowNameSelected: {
    color: colors.green,
  },
  rowId: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
  },
}));
