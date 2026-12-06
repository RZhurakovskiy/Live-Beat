import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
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
      <View style={styles.header}>
        {isNew ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={styles.backButton}
            onPress={navigation.goBack}
          >
            <Ionicons accessible={false} name="chevron-back" size={26} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.headerContent}>
          {/* Метка активного профиля здесь только сбивала бы: форма пустая и создаёт другого человека. */}
          <ScreenHeader hideProfile />
        </View>
      </View>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerContent: { flex: 1 },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: {
    gap: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
}));
