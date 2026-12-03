import notifee from '@notifee/react-native';
import { checkBlePermissions } from '../ble/heartRate';
import { updateWorkoutNotification } from '../workout/foregroundService';

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 } }));
jest.mock('../ble/heartRate', () => ({ checkBlePermissions: jest.fn() }));
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  AndroidImportance: { LOW: 2 },
  default: {
    createChannel: jest.fn(),
    displayNotification: jest.fn(),
    registerForegroundService: jest.fn(),
  },
}));

beforeEach(() => jest.clearAllMocks());

it.each([false, true])('проверяет доступ к датчику перед запуском сервиса (разрешено: %s)', async (granted) => {
  jest.mocked(checkBlePermissions).mockResolvedValue(granted);

  await updateWorkoutNotification('Тренировка', 'Пауза', true);

  expect(notifee.displayNotification).toHaveBeenCalledWith(expect.objectContaining({
    android: expect.objectContaining({ asForegroundService: granted }),
  }));
});

it('показывает обычное уведомление без проверки Bluetooth в режиме без датчика', async () => {
  await updateWorkoutNotification('Тренировка', 'Пауза', false);

  expect(checkBlePermissions).not.toHaveBeenCalled();
  expect(notifee.displayNotification).toHaveBeenCalledWith(expect.objectContaining({
    android: expect.objectContaining({ asForegroundService: false }),
  }));
});
