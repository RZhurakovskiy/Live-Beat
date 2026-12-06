import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  checkBlePermissions,
  requestBlePermissions,
  requestEnableBluetooth,
  subscribeBluetoothReadiness,
} from '../ble/heartRate';
import { AboutAppSection } from '../components/AboutAppSection';
import { GoalsSection } from '../components/GoalsSection';
import { HistoryDataSection } from '../components/HistoryDataSection';
import { ProfileForm } from '../components/ProfileForm';
import { ProfilesSection } from '../components/ProfilesSection';
import { useProfileStore } from '../store/profileStore';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import { SectionCard } from '../components/SectionCard';
import { ThemeSection } from '../components/ThemeSection';
import { VoiceSection } from '../components/VoiceSection';
import {
  checkLocationPermission,
  checkLocationReadiness,
  requestEnableLocation,
  requestLocationPermissions,
} from '../location/backgroundLocation';
import { RootStackParamList } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { fonts, radii, spacing } from '../theme';
import { checkNotificationPermission, requestNotificationPermission } from '../workout/foregroundService';

type PermissionKey = 'bluetooth' | 'notifications' | 'location';

/**
 * Состояние строки разрешения.
 * - `granted`: выдано, строка без действия;
 * - `missing`: не выдано, по тапу системный запрос;
 * - `refused`: запросили, а разрешения так и нет. Повторный запрос Android может уже
 *   не показать, и кнопка «Разрешить» ничего бы не делала, поэтому она ведёт в
 *   настройки приложения.
 */
type PermissionState = 'granted' | 'missing' | 'refused';

interface PermissionRow {
  key: PermissionKey;
  title: string;
  description: string;
  /** Подпись вместо описания после отказа: где именно это разрешение искать. */
  refusedHint: string;
  /**
   * Что показать, когда разрешение есть, а сама функция выключена на телефоне. Разрешение и
   * включённый Bluetooth или геолокация это разные вещи, а включить их за пользователя
   * приложение молча не может. Зелёное «Разрешено» читалось бы как «всё готово», и потом
   * пульсометр не находился бы, а маршрут не записывался без видимой причины.
   */
  off?: { hint: string; action: string; run: () => void | Promise<unknown> };
  check: () => Promise<boolean>;
  request: () => Promise<boolean>;
}

const PERMISSIONS: PermissionRow[] = [
  {
    key: 'bluetooth',
    title: 'Bluetooth',
    description: 'Необходим для сопряжения со спортивными датчиками.',
    // С Android 12 это разрешение в настройках называется «Устройства поблизости».
    refusedHint:
      Platform.OS === 'android' && Platform.Version >= 31
        ? 'Не выдано. В настройках Android это «Устройства поблизости».'
        : 'Не выдано. Разрешить можно в настройках Android.',
    off: {
      hint: 'Разрешено, но Bluetooth выключен. Включите его в шторке Android.',
      action: 'Включить',
      // Системное окно «Включить Bluetooth?». Разрешение на Bluetooth здесь уже выдано,
      // а без него на Android 12+ это окно могло бы не показаться.
      run: () => {
        requestEnableBluetooth();
      },
    },
    check: checkBlePermissions,
    request: requestBlePermissions,
  },
  {
    key: 'notifications',
    title: 'Уведомления',
    description: 'Держит вас в курсе зон интенсивности пульса.',
    refusedHint: 'Не выдано. Разрешить можно в настройках Android.',
    check: checkNotificationPermission,
    request: requestNotificationPermission,
  },
  {
    key: 'location',
    title: 'Геолокация GPS',
    description: 'Требуется для точной записи маршрутов пробежек.',
    refusedHint: 'Не выдано. В настройках Android разрешите геолокацию в любом режиме.',
    off: {
      hint: 'Разрешено, но геолокация выключена. Включите её в шторке Android.',
      action: 'Включить',
      // Окно «Включить геолокацию?» в один тап, если на телефоне есть сервисы Google. Если нет,
      // откроются настройки геолокации: проект от Google не зависит, окно только удобство
      // (`location/enableLocationFlow.ts`).
      run: () => requestEnableLocation(),
    },
    check: checkLocationPermission,
    request: requestLocationPermissions,
  },
];

interface Props {
  onBack?: () => void;
}

/** Настройки профиля, разрешений, датчика и истории. */
export function SetupScreen({ onBack }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const connectedDevice = useSessionStore((s) => s.connectedDevice);
  const liveBpm = useSessionStore((s) => s.liveBpm);
  const activeProfileId = useProfileStore((s) => s.activeId);

  // useState: статусы рисуются в строках разрешений и решают, что делает кнопка.
  const [permissions, setPermissions] = useState<Record<PermissionKey, PermissionState>>({
    bluetooth: 'missing',
    notifications: 'missing',
    location: 'missing',
  });
  // useState: подпись у строк «Bluetooth» и «Геолокация» зависит не только от разрешения, но и
  // от того, включены ли они на телефоне. Их меняют в шторке, и строка должна перерисоваться.
  const [bluetoothOff, setBluetoothOff] = useState(false);
  const [locationOff, setLocationOff] = useState(false);

  // Bluetooth включают и выключают в шторке, не уходя с экрана: подпись следит за ним сама.
  useEffect(() => subscribeBluetoothReadiness((readiness) => setBluetoothOff(readiness === 'off')), []);

  // Разрешения меняют и в системных настройках, поэтому состояние перечитывается
  // при каждом фокусе экрана и при возврате в приложение: из настроек пользователь
  // возвращается на этот же экран, и фокус навигации при этом не меняется. Заодно
  // проверяется, включена ли геолокация: событий об этом нет, остаётся перечитывать.
  const refreshPermissions = useCallback(() => {
    checkLocationReadiness().then((readiness) => setLocationOff(readiness === 'services-off'));
    Promise.all(PERMISSIONS.map((p) => p.check().catch(() => false))).then((results) =>
      setPermissions((prev) => {
        const next = { ...prev };
        PERMISSIONS.forEach((p, i) => {
          // Отказ помним, пока жив экран: иначе кнопка снова стала бы «Разрешить»
          // и снова ничего бы не делала.
          next[p.key] = results[i] ? 'granted' : prev[p.key] === 'refused' ? 'refused' : 'missing';
        });
        return next;
      }),
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshPermissions();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshPermissions();
      });
      return () => sub.remove();
    }, [refreshPermissions]),
  );

  const permissionsDone = PERMISSIONS.every((p) => permissions[p.key] === 'granted');
  // Какие из выданных разрешений на деле не работают, потому что функция выключена.
  const radioOff: Record<PermissionKey, boolean> = {
    bluetooth: bluetoothOff,
    notifications: false,
    location: locationOff,
  };
  const anyRadioOff = permissionsDone && (bluetoothOff || locationOff);
  const sensorDone = connectedDevice !== null;

  const handlePermission = async (row: PermissionRow) => {
    if (permissions[row.key] === 'refused') {
      Linking.openSettings().catch(() => {});
      return;
    }
    const ok = await row.request().catch(() => false);
    setPermissions((prev) => ({ ...prev, [row.key]: ok ? 'granted' : 'refused' }));
    // Только что выданное разрешение ещё не значит, что функция включена: проверяем сразу,
    // чтобы строка не показала зелёное «Разрешено» там, где геолокация выключена.
    refreshPermissions();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        {onBack ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Назад" style={styles.backButton} onPress={onBack}>
            <Ionicons accessible={false} name="chevron-back" size={26} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.headerContent}>
          <ScreenHeader />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <ScreenTitle title="Настройка" />

        <ThemeSection />

        <ProfilesSection />

        <ProfileForm key={activeProfileId ?? 'none'} />

        <SectionCard
          label="2. РАЗРЕШЕНИЯ СИСТЕМЫ"
          variant={permissionsDone && !anyRadioOff ? 'complete' : 'plain'}
        >
          {/* Статус вместо тумблера: действие одностороннее. Приложение может только
              попросить разрешение, отозвать его можно лишь в настройках Android, а
              тумблер обещал бы, что его можно выключить. Зелёная рамка и галочка секции
              тоже только когда всё реально включено, а не просто разрешено. */}
          {PERMISSIONS.map((row, index) => {
            const state = permissions[row.key];
            const off = state === 'granted' && radioOff[row.key] ? row.off : undefined;
            return (
              <View key={row.key} style={[styles.permission, index > 0 && styles.permissionDivider]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permissionTitle}>{row.title}</Text>
                  <Text style={[styles.permissionDescription, off && styles.permissionDescriptionOff]}>
                    {state === 'refused' ? row.refusedHint : off ? off.hint : row.description}
                  </Text>
                </View>
                {off ? (
                  <TouchableOpacity hitSlop={12} activeOpacity={0.7} style={styles.permissionOff} onPress={() => {
                      // После окна приложение не уходило в фон, значит событие возврата в него не
                      // придёт: перечитываем сами, иначе подпись осталась бы жёлтой при включённом GPS.
                      Promise.resolve(off.run()).finally(refreshPermissions);
                    }}>
                    <Ionicons name="alert-circle" size={16} color={colors.iconAmber} />
                    <Text style={styles.permissionAction}>{off.action}</Text>
                  </TouchableOpacity>
                ) : state === 'granted' ? (
                  <View style={styles.permissionGranted}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.green} />
                    <Text style={styles.permissionGrantedLabel}>Разрешено</Text>
                  </View>
                ) : (
                  <TouchableOpacity hitSlop={12} activeOpacity={0.7} onPress={() => handlePermission(row)}>
                    <Text style={styles.permissionAction}>{state === 'refused' ? 'Настройки' : 'Разрешить'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
          <Text style={styles.permissionNote}>Отозвать разрешение можно только в настройках Android.</Text>
        </SectionCard>

        <SectionCard
          label="3. МОНИТОРИНГ ЧСС"
          variant={sensorDone ? 'complete' : 'plain'}
          badge={sensorDone ? 'АКТИВЕН' : 'НЕАКТИВЕН'}
          badgeTone={sensorDone ? 'success' : 'danger'}
        >
          <TouchableOpacity
            style={styles.sensorRow}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('ScanDevice')}
          >
            <View style={styles.sensorIcon}>
              <Ionicons
                name={sensorDone ? 'heart' : 'heart-outline'}
                size={20}
                color={sensorDone ? colors.green : colors.textSecondary}
              />
            </View>
            {connectedDevice ? (
              <>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sensorName}>{connectedDevice.name}</Text>
                  <Text style={styles.sensorId}>ID: {connectedDevice.id}</Text>
                </View>
                <Text style={styles.sensorBpm}>{liveBpm != null ? `${liveBpm} bpm` : '—'}</Text>
              </>
            ) : (
              <>
                <Text style={styles.sensorConnect}>Подключить пульсометр</Text>
                <Ionicons name="arrow-forward" size={18} color={colors.textSecondary} />
              </>
            )}
          </TouchableOpacity>
          {/* Диагностика этого датчика, поэтому она стоит рядом с датчиком, а не в
              общей куче несвязанных ссылок. */}
          <TouchableOpacity
            style={styles.extraRow}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('BleLog')}
          >
            <Ionicons name="document-text-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.extraLabel}>Журнал датчика</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </SectionCard>

        <VoiceSection />

        <GoalsSection />

        <HistoryDataSection />

        <AboutAppSection />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerContent: {
    flex: 1,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    gap: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  permission: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  permissionDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  permissionTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontWeight: '600',
  },
  permissionDescription: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  // Описание, когда разрешение есть, а функция выключена: янтарным, чтобы бросалось в глаза.
  permissionDescriptionOff: {
    color: colors.amber,
  },
  permissionOff: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  permissionGranted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  permissionGrantedLabel: {
    color: colors.green,
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontWeight: '600',
  },
  permissionAction: {
    color: colors.accentStart,
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
  permissionNote: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  sensorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  sensorIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sensorName: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 15,
    fontWeight: '700',
  },
  sensorId: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
  },
  sensorBpm: {
    color: colors.green,
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
  sensorConnect: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontWeight: '600',
  },
  extraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  extraLabel: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontWeight: '600',
  },
}));
