import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomCta } from '../components/BottomCta';
import { ScreenHeader } from '../components/ScreenHeader';
import { setFlag } from '../db/database';
import { ONBOARDING_DONE_FLAG } from '../onboarding';
import { RootStackScreenProps } from '../navigation/types';
import { colors, fonts, radii, spacing, typography } from '../theme';

type Props = RootStackScreenProps<'Welcome'>;

/** Интро на свежей установке. «Начать» ведёт к заполнению профиля. */
export function WelcomeScreen({ navigation }: Props) {
  /** Отмечает просмотр приветствия перед переходом к профилю. */
  const handleStart = () => {
    setFlag(ONBOARDING_DONE_FLAG, 'true').catch(() => {});
    navigation.replace('Profile');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader dotColor={colors.green} />

      <View style={styles.hero}>
        <Image
          source={require('../../assets/welcome-trail-runner.jpg')}
          style={styles.heroImage}
          resizeMode="cover"
          accessible={false}
        />
      </View>

      <View style={styles.copy}>
        <Text style={styles.brand}>LIVEBEAT</Text>
        <Text style={styles.slogan}>Записывай тренировки</Text>
        <Text style={styles.description}>
          Выбирай вид активности и следи за прогрессом. История хранится на этом телефоне.
        </Text>
      </View>

      <BottomCta label="Начать" onPress={handleStart} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.xl,
  },
  hero: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    aspectRatio: 1,
    marginTop: spacing.sm,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  copy: {
    flex: 1,
    gap: spacing.sm,
  },
  brand: {
    ...typography.title,
    color: colors.textPrimary,
    fontSize: 32,
    letterSpacing: 0.5,
  },
  slogan: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
  },
  description: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
  },
});
