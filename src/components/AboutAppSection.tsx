import { createThemedStyles } from '../themeContext';
import { StyleSheet, Text, View } from 'react-native';
import { appBuildNumber, appVersion } from '../appInfo';
import { spacing, typography } from '../theme';
import { SectionCard } from './SectionCard';

const rows = [
  { label: 'Версия', value: appVersion },
  { label: 'Номер сборки', value: appBuildNumber ?? 'Недоступен в этой сборке' },
  { label: 'Разработчик', value: 'Роман Жураковский' },
];

/** Сведения о версии LiveBeat и хранении данных на устройстве. */
export function AboutAppSection() {
  const styles = useStyles();
  return (
    <SectionCard>
      <Text accessibilityRole="header" style={styles.title}>О приложении</Text>
      <View style={styles.details}>
        {rows.map(({ label, value }) => (
          <View key={label} accessible accessibilityLabel={`${label}, ${value}`} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={styles.storage}>
        <Text accessibilityRole="header" style={styles.value}>Хранение данных</Text>
        <Text style={styles.label}>
          Профиль, история тренировок и настройки хранятся на этом устройстве.
        </Text>
      </View>
    </SectionCard>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  title: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  details: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  label: {
    ...typography.body,
    color: colors.textSecondary,
    maxWidth: '100%',
  },
  value: {
    ...typography.body,
    color: colors.textPrimary,
    maxWidth: '100%',
  },
  storage: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.xs,
  },
}));
