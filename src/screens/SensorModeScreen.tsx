import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appVersion } from '../appInfo';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import type { RootStackScreenProps } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { fonts, radii, spacing } from '../theme';
import type { SensorMode } from '../types';

const OPTIONS = [
  {
    mode: 'withSensor',
    title: 'С пульсометром',
    description: 'Подключите датчик для записи пульса и зон нагрузки.',
    icon: 'heart-outline',
  },
  {
    mode: 'withoutSensor',
    title: 'Без пульсометра',
    description: 'Перейдите к выбору тренировки без датчика.',
    icon: 'timer-outline',
  },
] as const;

/** Позволяет выбрать использование пульсометра перед выбором вида тренировки. */
export function SensorModeScreen({ navigation }: RootStackScreenProps<'SensorMode'>) {
  const { colors } = useTheme();
  const styles = useStyles();
  const setSensorMode = useSessionStore((state) => state.setSensorMode);

  /** Открывает подключение датчика, если оно нужно для выбранного варианта. */
  function chooseMode(mode: SensorMode) {
    setSensorMode(mode);
    if (mode === 'withSensor' && useSessionStore.getState().connectionStatus !== 'connected') {
      navigation.navigate('ScanDevice', { source: 'sensorMode' });
      return;
    }
    navigation.navigate('Tabs', { screen: 'Workout' });
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader dotColor={colors.green} />
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title="Как будем тренироваться?" />
        <View style={styles.screenActions}>
          <Text style={styles.version}>Версия {appVersion}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Настройки"
            style={styles.settingsButton}
            activeOpacity={0.75}
            onPress={() => navigation.navigate('Setup')}
          >
            <Ionicons accessible={false} name="settings-outline" size={18} color={colors.textPrimary} />
            <Text style={styles.settingsLabel}>Настройки</Text>
          </TouchableOpacity>
        </View>
        {OPTIONS.map(({ mode, title, description, icon }) => (
          <TouchableOpacity
            key={mode}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityHint={description}
            style={styles.option}
            onPress={() => chooseMode(mode)}
            activeOpacity={0.75}
          >
            <View style={styles.icon}>
              <Ionicons accessible={false} name={icon} size={22} color={colors.accentStart} />
            </View>
            <View style={styles.optionCopy}>
              <Text style={styles.optionTitle}>{title}</Text>
              <Text style={styles.optionDescription}>{description}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        ))}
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
  },
  content: {
    gap: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  screenActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  version: {
    flexShrink: 1,
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  settingsButton: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.button,
    backgroundColor: colors.surface,
  },
  settingsLabel: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  option: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.button,
    backgroundColor: colors.surfaceAlt,
  },
  optionCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  optionTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  optionDescription: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
  },
}));
