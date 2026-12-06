import { createThemedStyles, useTheme } from '../themeContext';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { HrSample } from '../types';
import { fonts, radii, spacing } from '../theme';
import { getHrZone } from '../utils/heartRateZones';

interface Props {
  samples: HrSample[];
  title?: string;
  height?: number;
  color?: string;
  /**
   * Максимальный пульс. Если задан, каждый отрезок линии красится в цвет зоны, в которой
   * был пульс в тот момент; `color` тогда не используется.
   */
  maxHr?: number | null;
  /**
   * Отрезки времени, подсвеченные полосами под линией: работа интервального таймера.
   * Настенное время, как у показаний.
   */
  bands?: { from: number; to: number }[];
}

const VIEW_WIDTH = 300;

/**
 * Цвет зоны пульса для линий и подписей. В светлой теме цвета темнее, чтобы читались
 * на белом; в тёмной это цвет самой зоны.
 */
export function zoneLineColor(
  zoneIndex: number,
  scheme: 'dark' | 'light',
  colors: { blue: string; green: string; amber: string; danger: string },
  darkColor: string,
): string {
  if (scheme !== 'light') return darkColor;
  return [colors.blue, colors.green, colors.amber, '#8E3B13', colors.danger][zoneIndex - 1];
}

/** Линия пульса и заливка под ней в координатах SVG. Меньше двух точек: `null`. */
function buildPaths(samples: HrSample[], width: number, height: number) {
  if (samples.length < 2) return null;

  const bpmValues = samples.map((s) => s.bpm);
  const minBpm = Math.min(...bpmValues);
  const maxBpm = Math.max(...bpmValues);
  const range = Math.max(maxBpm - minBpm, 1);
  const padding = 6;

  const points = samples.map((sample, i) => {
    const x = (i / (samples.length - 1)) * width;
    const y = padding + (1 - (sample.bpm - minBpm) / range) * (height - padding * 2);
    return { x, y };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height} L 0 ${height} Z`;

  return { linePath, areaPath };
}

/** Участок линии одного цвета: путь и заливка под ним. */
interface ColoredRun {
  color: string;
  linePath: string;
  areaPath: string;
}

/**
 * Режет линию на участки по зонам пульса. Отрезок между двумя показаниями берёт зону
 * второго, соседние участки делят общую точку, поэтому линия остаётся сплошной.
 */
function buildZoneRuns(
  samples: HrSample[],
  width: number,
  height: number,
  colorOf: (bpm: number) => string,
): ColoredRun[] {
  if (samples.length < 2) return [];
  const bpmValues = samples.map((s) => s.bpm);
  const minBpm = Math.min(...bpmValues);
  const range = Math.max(Math.max(...bpmValues) - minBpm, 1);
  const padding = 6;
  const pts = samples.map((sample, i) => ({
    x: (i / (samples.length - 1)) * width,
    y: padding + (1 - (sample.bpm - minBpm) / range) * (height - padding * 2),
  }));
  const fmt = (p: { x: number; y: number }) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

  const runs: ColoredRun[] = [];
  let start = 0;
  let color = colorOf(samples[1].bpm);
  const close = (from: number, to: number, c: string) => {
    const slice = pts.slice(from, to + 1);
    const line = slice.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p)}`).join(' ');
    const area = `${line} L ${slice[slice.length - 1].x.toFixed(1)} ${height} L ${slice[0].x.toFixed(1)} ${height} Z`;
    runs.push({ color: c, linePath: line, areaPath: area });
  };
  for (let i = 2; i < samples.length; i++) {
    const c = colorOf(samples[i].bpm);
    if (c !== color) {
      close(start, i - 1, color);
      start = i - 1;
      color = c;
    }
  }
  close(start, samples.length - 1, color);
  return runs;
}

/**
 * Координата x момента `t`. По оси x график идёт по номеру показания, а не по времени,
 * поэтому момент переводится в номер первого показания не раньше него.
 */
function xForTime(samples: HrSample[], t: number, width: number): number {
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return (lo / (samples.length - 1)) * width;
}

/**
 * График пульса: линия с градиентной заливкой, по высоте растянут от минимума до
 * максимума. Самописный SVG, а не react-native-gifted-charts: у той подтверждённый
 * баг бесконечной перерисовки на часто обновляемых живых данных (tech-stack.md).
 */
export function HeartRateChart({
  samples,
  title = 'Пульс за тренировку',
  height = 120,
  color: customColor,
  maxHr,
  bands,
}: Props) {
  const { colors, scheme } = useTheme();
  const color = customColor ?? colors.accentStart;
  const styles = useStyles();
  const paths = useMemo(() => buildPaths(samples, VIEW_WIDTH, height), [samples, height]);
  const zoneRuns = useMemo(() => {
    if (!maxHr) return null;
    const colorOf = (bpm: number) => {
      const { zone } = getHrZone(bpm, maxHr);
      return zone ? zoneLineColor(zone.index, scheme, colors, zone.color) : colors.textMuted;
    };
    return buildZoneRuns(samples, VIEW_WIDTH, height, colorOf);
  }, [maxHr, samples, height, colors, scheme]);
  const bandRects = useMemo(() => {
    if (!bands?.length || samples.length < 2) return [];
    return bands
      .map((b) => {
        const x1 = xForTime(samples, b.from, VIEW_WIDTH);
        const x2 = xForTime(samples, b.to, VIEW_WIDTH);
        return { x: x1, width: Math.max(0, x2 - x1) };
      })
      .filter((r) => r.width > 0);
  }, [bands, samples]);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <View style={{ height }}>
        {paths ? (
          <Svg width="100%" height={height} viewBox={`0 0 ${VIEW_WIDTH} ${height}`} preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="hrFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.35} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {bandRects.map((r, i) => (
              <Rect key={i} x={r.x} y={0} width={r.width} height={height} fill={colors.danger} opacity={0.12} />
            ))}
            {zoneRuns ? (
              <>
                {zoneRuns.map((r, i) => (
                  <Path key={`a${i}`} d={r.areaPath} fill={r.color} fillOpacity={0.16} stroke="none" />
                ))}
                {zoneRuns.map((r, i) => (
                  <Path key={`l${i}`} d={r.linePath} fill="none" stroke={r.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                ))}
              </>
            ) : (
              <>
                <Path d={paths.areaPath} fill="url(#hrFill)" stroke="none" />
                <Path d={paths.linePath} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
          </Svg>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Собираем данные…</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  title: {
    color: colors.textSecondary,
    fontFamily: fonts.semibold,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
}));
