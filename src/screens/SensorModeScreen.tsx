import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import type { RootStackScreenProps } from '../navigation/types';
import { useSessionStore } from '../store/sessionStore';
import { colors, fonts, radii, spacing } from '../theme';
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

const styles = StyleSheet.create({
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
});
