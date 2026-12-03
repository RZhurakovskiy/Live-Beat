import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileForm } from '../components/ProfileForm';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenTitle } from '../components/ScreenTitle';
import type { RootStackScreenProps } from '../navigation/types';
import { colors, spacing } from '../theme';

/** Первый профиль после приветствия. Данные записываются локально на телефоне. */
export function ProfileScreen({ navigation }: RootStackScreenProps<'Profile'>) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader dotColor={colors.green} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenTitle title="Ваш профиль" subtitle="Данные профиля хранятся на этом телефоне." />
        <ProfileForm onComplete={() => navigation.replace('SensorMode')} />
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
    gap: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
});
