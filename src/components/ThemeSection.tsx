import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, radii, spacing } from '../theme';
import type { ThemePreference } from '../theme';
import { createThemedStyles, useTheme } from '../themeContext';
import { SectionCard } from './SectionCard';

const OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'dark', label: 'Тёмная', icon: 'moon-outline' },
  { value: 'light', label: 'Светлая', icon: 'sunny-outline' },
  { value: 'system', label: 'Системная', icon: 'phone-portrait-outline' },
];

/** Выбор оформления с сохранением на устройстве. */
export function ThemeSection() {
  const { colors, preference, selectPreference } = useTheme();
  const styles = useStyles();
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);

  async function select(value: ThemePreference) {
    if (value === preference || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await selectPreference(value);
    } catch {
      Alert.alert('Не удалось сохранить тему', 'Попробуйте выбрать её ещё раз.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <SectionCard label="Тема оформления">
      <View accessibilityRole="radiogroup" style={styles.options}>
        {OPTIONS.map(({ value, label, icon }) => {
          const checked = preference === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled: busy }}
              disabled={busy}
              onPress={() => select(value)}
              style={({ pressed }) => [styles.option, checked && styles.selected, pressed && styles.pressed]}
            >
              <Ionicons accessible={false} name={icon} size={19} color={checked ? colors.accentStart : colors.textSecondary} />
              <Text style={styles.label}>{label}</Text>
              {checked && <Ionicons accessible={false} name="checkmark" size={19} color={colors.accentStart} />}
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>Системная тема следует настройкам телефона.</Text>
    </SectionCard>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  options: { gap: spacing.xs },
  option: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  selected: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.accentStart,
  },
  pressed: { opacity: 0.75 },
  label: { flex: 1, color: colors.textPrimary, fontFamily: fonts.semibold, fontSize: 15 },
  hint: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 12, marginTop: spacing.sm },
}));
