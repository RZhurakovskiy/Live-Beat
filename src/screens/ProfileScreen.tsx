import { createThemedStyles, useTheme } from '../themeContext';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileForm } from '../components/ProfileForm';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme';

/**
 * Первый профиль после приветствия или ещё один профиль из выбора «Кто тренируется?».
 * Данные записываются локально на телефоне.
 */
export function ProfileScreen({ navigation, route }: RootStackScreenProps<'Profile'>) {
  const isNew = route.params?.mode === 'new';
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.safe}>
      {/* Метка активного профиля здесь только сбивала бы: форма пустая и создаёт другого человека. */}
      <ScreenHeader hideProfile />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenTitle
          title={isNew ? 'Новый профиль' : 'Ваш профиль'}
          subtitle="Данные профиля хранятся на этом телефоне."
        />
        <ProfileForm
          createNew={isNew}
          onComplete={() => (route.params?.from === 'setup' ? navigation.goBack() : navigation.replace('SensorMode'))}
        />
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
    gap: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
}));
