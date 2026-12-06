import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { createThemedStyles, useTheme } from '../themeContext';
import { fonts, spacing } from '../theme';

/** Полосы знака: центр по x и высота в системе 64 × 64, как в логотипе ролика. */
export const BRAND_BARS: [number, number][] = [[6, 22], [18, 38], [30, 54], [42, 32], [54, 16]];

/**
 * Знак логотипа строкой SVG для виджета рабочего стола: там рисует система, а не React Native,
 * поэтому компонент ниже использовать нельзя. Полосы и градиент берутся из тех же данных.
 */
export function brandMarkSvg(size: number, start: string, end: string): string {
  const rects = BRAND_BARS.map(([x, h]) => `<rect x="${x - 4}" y="${32 - h / 2}" width="8" height="${h}" rx="4" fill="url(#g)"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs>${rects}</svg>`;
}

interface Props {
  /** Размер текста в dp, знак чуть выше текста. */
  size?: number;
}

/**
 * Единственное место логотипа LiveBeat в приложении (шапка, заставка, карточка тренировки,
 * виджет). Знак из пяти полос ритма с градиентом приложения и слово слитно,
 * LIVE цветом акцента, BEAT основным цветом текста. Градиент на тексте в React Native
 * без дополнительной библиотеки недоступен, поэтому LIVE красится одним цветом.
 */
export function BrandLogo({ size = 13 }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const mark = Math.round(size * 1.7);
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="LiveBeat">
      <Svg width={mark} height={mark} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id="brandBars" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.accentStart} />
            <Stop offset="1" stopColor={colors.accentEnd} />
          </LinearGradient>
        </Defs>
        {BRAND_BARS.map(([x, h]) => (
          <Rect key={x} x={x - 4} y={32 - h / 2} width={8} height={h} rx={4} fill="url(#brandBars)" />
        ))}
      </Svg>
      <Text style={[styles.word, { fontSize: size }]}>
        <Text style={{ color: colors.accentStart }}>LIVE</Text>
        <Text style={{ color: colors.textPrimary }}>BEAT</Text>
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  word: {
    fontFamily: fonts.extrabold,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
}));
