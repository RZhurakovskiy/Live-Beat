import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { createThemedStyles, useTheme } from '../themeContext';

interface Props {
  onPress: () => void;
}

/**
 * Кнопка «назад»: одна на всё приложение, живёт в шапке `ScreenHeader` слева от логотипа.
 * Область нажатия 44 на 44, шеврон 26: ровно как в Android-приложениях.
 */
export function BackButton({ onPress }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Назад"
      style={styles.button}
      activeOpacity={0.6}
      onPress={onPress}
    >
      <Ionicons accessible={false} name="chevron-back" size={26} color={colors.textPrimary} />
    </TouchableOpacity>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    marginLeft: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
