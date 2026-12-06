import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomCta } from '../components/BottomCta';
import { HeartRateChart, zoneLineColor } from '../components/HeartRateChart';
import { ScreenHeader } from '../components/ScreenHeader';
import { setFlag } from '../db/database';
import { ONBOARDING_DONE_FLAG } from '../onboarding';
import { RootStackScreenProps } from '../navigation/types';
import { HrSample } from '../types';
import { ZONES } from '../utils/heartRateZones';
import { fonts, radii, spacing, typography } from '../theme';

type Props = RootStackScreenProps<'Welcome'>;

/** Максимальный пульс демонстрационного графика: границы зон 108, 126, 144 и 162 уд/мин. */
const DEMO_MAX_HR = 180;

/** Идентификатор слайда презентации. */
type SlideId = 'intro' | 'zones' | 'modes' | 'profile';

/** Содержимое слайдов: заголовок и пояснение. Картинка выбирается по `id`. */
const SLIDES: { id: SlideId; title: string; text: string }[] = [
  {
    id: 'intro',
    title: 'Записывай тренировки',
    text: 'Выбирай вид активности и следи за прогрессом. История хранится на этом телефоне.',
  },
  {
    id: 'zones',
    title: 'Пульс по зонам',
    text: 'Цвет линии показывает зону, в которой был пульс: от лёгкой разминки до предела. Зоны считаются от твоего максимального пульса.',
  },
  {
    id: 'modes',
    title: 'С датчиком и без',
    text: 'Подключи нагрудный пульсометр или тренируйся без него. На улице добавится карта и дистанция.',
  },
  {
    id: 'profile',
    title: 'Расскажи о себе',
    text: 'Вес, рост, возраст и пол нужны, чтобы посчитать зоны и калории. Максимальный пульс вводить не обязательно.',
  },
];

/** Пояснение к каждой зоне в подписях под графиком: что это за нагрузка. */
const ZONE_HINTS = ['очень легко', 'лёгкий темп', 'комфортно', 'тяжело', 'предел'];

/** Карточки режимов на слайде «С датчиком и без». */
const MODE_CARDS: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'heart-outline', title: 'С пульсометром', text: 'Пульс, зоны нагрузки и калории' },
  { icon: 'timer-outline', title: 'Без пульсометра', text: 'Время, дистанция и темп' },
];

/** Строки примера профиля на последнем слайде. */
const PROFILE_ROWS: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }[] = [
  { icon: 'scale-outline', label: 'Вес', value: '70 кг' },
  { icon: 'resize-outline', label: 'Рост', value: '175 см' },
  { icon: 'calendar-outline', label: 'Возраст', value: '30 лет' },
  { icon: 'person-outline', label: 'Пол', value: 'Мужской' },
];

/**
 * Демонстрационный пульс тренировки на 35 минут: разминка, три умеренных подъёма
 * с отдыхом между ними и заминка. Мелкая «рябь» и ступеньки
 * на каждом показании делают линию живой. Детерминирован, чтобы график не менялся
 * при перерисовке.
 */
function buildDemoSamples(): HrSample[] {
  /** Опорные точки: доля тренировки и пульс. */
  const key: [number, number][] = [
    [0, 100], [0.06, 122], [0.14, 134], [0.22, 140], [0.28, 156], [0.33, 164], [0.38, 142],
    [0.46, 138], [0.52, 154], [0.57, 160], [0.62, 140], [0.7, 136], [0.76, 152], [0.81, 163],
    [0.86, 140], [0.92, 126], [1, 108],
  ];
  const count = 230;
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  const samples: HrSample[] = [];
  for (let i = 0; i < count; i++) {
    const x = i / (count - 1);
    let j = 0;
    while (j < key.length - 2 && x > key[j + 1][0]) j++;
    const [x0, y0] = key[j];
    const [x1, y1] = key[j + 1];
    const base = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    const drift = Math.sin(i * 0.13) * 2 + Math.sin(i * 0.037) * 3;
    samples.push({ t: i * 9000, bpm: Math.round(base + drift + rand() * 5) });
  }
  return samples;
}

/**
 * Презентация на свежей установке: четыре слайда со свайпом. Последний ведёт к заполнению
 * профиля, «Пропустить» тоже. Просмотр отмечается флагом, повторно не показывается.
 */
export function WelcomeScreen({ navigation }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const listRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);
  const [page, setPage] = useState(0);
  const demoSamples = useMemo(buildDemoSamples, []);
  const pageWidth = width - spacing.lg * 2;
  const isLast = page === SLIDES.length - 1;

  /** Отмечает просмотр презентации и открывает форму профиля. */
  const finish = () => {
    setFlag(ONBOARDING_DONE_FLAG, 'true').catch(() => {});
    navigation.replace('Profile');
  };

  /** «Далее» листает к следующему слайду, на последнем завершает презентацию. */
  const handleNext = () => {
    if (isLast) {
      finish();
      return;
    }
    listRef.current?.scrollToIndex({ index: page + 1, animated: true });
  };

  /** Номер слайда после остановки свайпа. */
  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth));
  };

  /** Картинка слайда: фото, график зон, иконки видов активности или полей профиля. */
  const renderArt = (id: SlideId) => {
    if (id === 'intro') {
      return (
        <View style={styles.hero}>
          <Image
            source={require('../../assets/welcome-runner-forest.png')}
            style={styles.heroImage}
            resizeMode="cover"
            accessible={false}
          />
          <View pointerEvents="none" style={styles.heroOutline} />
        </View>
      );
    }
    if (id === 'zones') {
      return (
        <View style={[styles.hero, styles.artPanel]}>
          <View style={styles.chartWrap}>
            <HeartRateChart samples={demoSamples} maxHr={DEMO_MAX_HR} title="Пульс за тренировку" height={120} />
          </View>
          <View style={styles.legend}>
            {ZONES.map((z) => (
              <View key={z.index} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: zoneLineColor(z.index, scheme, colors, z.color) }]} />
                <Text style={styles.legendText}>
                  {z.index} · {z.label}
                </Text>
                <Text style={styles.legendRange}>{ZONE_HINTS[z.index - 1]}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    }
    if (id === 'modes') {
      return (
        <View style={[styles.hero, styles.artPanel]}>
          {MODE_CARDS.map((card) => (
            <View key={card.title} style={styles.modeCard}>
              <View style={styles.iconBox}>
                <Ionicons name={card.icon} size={26} color={colors.accentStart} />
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{card.title}</Text>
                <Text style={styles.cardSub}>{card.text}</Text>
              </View>
            </View>
          ))}
        </View>
      );
    }
    return (
      <View style={[styles.hero, styles.artPanel]}>
        {PROFILE_ROWS.map((row) => (
          <View key={row.label} style={styles.profileRow}>
            <Ionicons name={row.icon} size={22} color={colors.accentStart} />
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </View>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader dotColor={colors.green} />

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
        style={styles.pager}
        renderItem={({ item }) => (
          <View style={{ width: pageWidth, gap: spacing.xl }}>
            {renderArt(item.id)}
            <View style={styles.copy}>
              <Text style={styles.slogan}>{item.title}</Text>
              <Text style={styles.description}>{item.text}</Text>
            </View>
          </View>
        )}
      />

      <View style={styles.dots} accessibilityLabel={`Слайд ${page + 1} из ${SLIDES.length}`}>
        {SLIDES.map((s, i) => (
          <View key={s.id} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>

      <BottomCta
        label={isLast ? 'Начать' : 'Далее'}
        onPress={handleNext}
        secondaryLabel={isLast ? 'Назад' : 'Пропустить'}
        onSecondaryPress={isLast ? () => listRef.current?.scrollToIndex({ index: page - 1, animated: true }) : finish}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  pager: {
    flex: 1,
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
  heroOutline: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.imageOutline,
  },
  artPanel: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    gap: spacing.md,
  },
  legend: {
    alignSelf: 'stretch',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  legendRange: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  chartWrap: {
    alignSelf: 'stretch',
  },
  modeCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 16,
    fontWeight: '600',
  },
  cardSub: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  profileRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  rowLabel: {
    flex: 1,
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  rowValue: {
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 16,
    fontWeight: '600',
  },
  copy: {
    gap: spacing.sm,
  },
  slogan: {
    ...typography.title,
    color: colors.textPrimary,
  },
  description: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.accentStart,
  },
}));
