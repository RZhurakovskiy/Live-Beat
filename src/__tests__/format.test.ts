import { formatPace, formatRelativeDate, formatSpeed, formatTotalTime, pluralRu, startOfWeekMs } from '../utils/format';

it('omits pace and speed for a route that rounds to zero kilometers', () => {
  expect(formatPace(8000, 4)).toBe('—');
  expect(formatSpeed(8000, 4)).toBe('—');
  expect(formatPace(400, 50)).toBe('6:40');
  expect(formatSpeed(400, 50)).toBe('9.0');
});

// Пользователь видит местное время, поэтому данные для тестов строятся местным
// конструктором Date, а не строками в UTC.
function at(year: number, month: number, day: number, hour = 12, minute = 0): number {
  return new Date(year, month, day, hour, minute, 0, 0).getTime();
}

describe('startOfWeekMs', () => {
  it('returns Monday 00:00 of the same week', () => {
    // 30.09.2026 это среда.
    const start = new Date(startOfWeekMs(at(2026, 8, 30, 15, 42)));
    expect(start.getDay()).toBe(1);
    expect(start.getDate()).toBe(28);
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
  });

  it('treats Sunday as the end of the week, not the start', () => {
    // 04.10.2026 это воскресенье: его неделя всё ещё начинается с понедельника 28-го.
    const start = new Date(startOfWeekMs(at(2026, 9, 4, 23, 59)));
    expect(start.getDate()).toBe(28);
    expect(start.getMonth()).toBe(8);
  });

  it('is idempotent on a Monday at midnight', () => {
    const monday = at(2026, 8, 28, 0, 0);
    expect(startOfWeekMs(monday)).toBe(monday);
  });
});

describe('formatRelativeDate', () => {
  const now = at(2026, 8, 30, 12, 0);

  it('says «Сегодня» for any time of the same day', () => {
    expect(formatRelativeDate(at(2026, 8, 30, 6, 15), now)).toBe('Сегодня');
    expect(formatRelativeDate(at(2026, 8, 30, 23, 50), now)).toBe('Сегодня');
  });

  it('says «Вчера» for the previous day', () => {
    expect(formatRelativeDate(at(2026, 8, 29, 22, 0), now)).toBe('Вчера');
  });

  it('falls back to the date further back', () => {
    expect(formatRelativeDate(at(2026, 8, 22, 19, 40), now)).toBe('22 сентября');
  });

  it('crosses a month boundary without calling it yesterday', () => {
    const firstOfOctober = at(2026, 9, 1, 9, 0);
    expect(formatRelativeDate(at(2026, 8, 30, 9, 0), firstOfOctober)).toBe('Вчера');
    expect(formatRelativeDate(at(2026, 8, 29, 9, 0), firstOfOctober)).toBe('29 сентября');
  });
});

describe('formatTotalTime', () => {
  it('drops the hours when there are none', () => {
    expect(formatTotalTime(48 * 60)).toBe('48 мин');
  });

  it('reads as hours and minutes', () => {
    expect(formatTotalTime(2 * 3600 + 48 * 60)).toBe('2 ч 48 мин');
  });

  it('handles zero', () => {
    expect(formatTotalTime(0)).toBe('0 мин');
  });
});

describe('pluralRu', () => {
  const w = (n: number) => pluralRu(n, 'тренировка', 'тренировки', 'тренировок');
  it('picks the right form', () => {
    expect(w(1)).toBe('1 тренировка');
    expect(w(3)).toBe('3 тренировки');
    expect(w(5)).toBe('5 тренировок');
    expect(w(0)).toBe('0 тренировок');
    expect(w(21)).toBe('21 тренировка');
    expect(w(104)).toBe('104 тренировки');
  });
  it('treats 11 to 14 as many', () => {
    expect(w(11)).toBe('11 тренировок');
    expect(w(12)).toBe('12 тренировок');
    expect(w(114)).toBe('114 тренировок');
  });
});
