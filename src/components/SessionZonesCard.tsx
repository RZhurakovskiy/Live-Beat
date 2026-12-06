import { createThemedStyles } from '../themeContext';
import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useSessionProfile } from '../store/profileStore';
import { fonts } from '../theme';
import { HrSample } from '../types';
import { profileMaxHr } from '../utils/heartRateZones';
import { zoneBreakdown } from '../utils/zoneTime';
import { SectionCard } from './SectionCard';
import { ZoneTimeRow } from './ZoneTimeRow';

interface Props {
  samples: HrSample[];
  /** Владелец тренировки: по его профилю считаются зоны. */
  profileId?: number;
}

/**
 * Карточка «Зоны пульса» одной тренировки. Общая для итогов сразу после финиша и для
 * деталей сохранённой тренировки из истории, чтобы оба экрана считали и показывали
 * одинаково.
 *
 * Максимальный пульс берётся из профиля владельца тренировки (если его удалили, из активного).
 */
export function SessionZonesCard({ samples, profileId }: Props) {
  const styles = useStyles();
  const profile = useSessionProfile(profileId);
  const maxHr = profile ? profileMaxHr(profile) : null;
  const zones = useMemo(() => zoneBreakdown(samples, maxHr), [samples, maxHr]);
  const hasZoneData = zones.some((z) => z.seconds > 0);

  return (
    <SectionCard label="ЗОНЫ ПУЛЬСА">
      {hasZoneData ? (
        zones.map((row) => (
          <ZoneTimeRow
            key={row.zone.index}
            index={row.zone.index}
            label={row.zone.label}
            color={row.zone.color}
            seconds={row.seconds}
            percent={row.percent}
          />
        ))
      ) : (
        <Text style={styles.empty}>
          {profile
            ? 'Слишком мало данных пульса, чтобы разложить по зонам.'
            : 'Заполните профиль в настройках - зоны считаются от максимального пульса.'}
        </Text>
      )}
    </SectionCard>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  empty: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
  },
}));
