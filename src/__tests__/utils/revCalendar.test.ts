import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addMonths,
  archiveMonthBounds,
  buildMonthGrid,
  clampMonth,
  dayKey,
  groupRevsByDay,
  localeWeekStart,
  monthIndex,
  monthOf,
  monthRange,
  monthTitle,
  newestRevMonth,
  revMonthSummary,
  revsInMonth,
  sameMonth,
  weekdayLabels,
} from '../../utils/revCalendar';

const at = (year: number, month: number, day: number, hour = 12, minute = 0) =>
  new Date(year, month, day, hour, minute).getTime();

const row = (identifier: string, created: number) => ({
  name: 'ann',
  identifier,
  created,
});

describe('dayKey', () => {
  it('names the local day, padded', () => {
    expect(dayKey(at(2026, 2, 3))).toBe('2026-03-03');
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(dayKey(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01');
  });
});

describe('months', () => {
  it('adds months across years', () => {
    expect(addMonths({ year: 2026, month: 0 }, -1)).toEqual({
      year: 2025,
      month: 11,
    });
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({
      year: 2027,
      month: 0,
    });
    expect(addMonths({ year: 2026, month: 5 }, 14)).toEqual({
      year: 2027,
      month: 7,
    });
  });

  it('orders, compares, and clamps months', () => {
    const march = { year: 2026, month: 2 };
    const may = { year: 2026, month: 4 };
    expect(monthIndex(march)).toBeLessThan(monthIndex(may));
    expect(sameMonth(march, { year: 2026, month: 2 })).toBe(true);
    expect(sameMonth(march, may)).toBe(false);
    expect(clampMonth({ year: 2025, month: 1 }, march, may)).toBe(march);
    expect(clampMonth({ year: 2027, month: 1 }, march, may)).toBe(may);
    const april = { year: 2026, month: 3 };
    expect(clampMonth(april, march, may)).toBe(april);
    expect(monthOf(at(2026, 2, 31, 23, 30))).toEqual(march);
  });

  it('gives a month its start and end', () => {
    const { start, end } = monthRange(2026, 1);
    expect(start).toBe(new Date(2026, 1, 1).getTime());
    expect(end).toBe(new Date(2026, 2, 1).getTime());
  });
});

describe('buildMonthGrid', () => {
  it('lays out whole weeks from Monday', () => {
    // 1 March 2026 is a Sunday.
    const weeks = buildMonthGrid(2026, 2, 1, at(2026, 2, 20));
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0].key).toBe('2026-02-23');
    expect(weeks[0][0].inMonth).toBe(false);
    expect(weeks[0][6].key).toBe('2026-03-01');
    expect(weeks[0][6].inMonth).toBe(true);
    expect(weeks[5][1].key).toBe('2026-03-31');
    expect(weeks[5][2].inMonth).toBe(false);
    expect(weeks.flat().filter((day) => day.inMonth)).toHaveLength(31);
  });

  it('lays out whole weeks from Sunday', () => {
    const weeks = buildMonthGrid(2026, 2, 0, at(2026, 2, 20));
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0].key).toBe('2026-03-01');
    expect(weeks[0][0].date.getDay()).toBe(0);
    expect(weeks[4][6].key).toBe('2026-04-04');
  });

  it('fits a February that starts the week in four weeks', () => {
    // 1 February 2026 is a Sunday.
    expect(buildMonthGrid(2026, 1, 0, at(2026, 2, 20))).toHaveLength(4);
  });

  it('marks today and the days still to come', () => {
    const days = buildMonthGrid(2026, 2, 1, at(2026, 2, 20, 9)).flat();
    const day = (key: string) => days.find((item) => item.key === key)!;
    expect(day('2026-03-20').isToday).toBe(true);
    expect(day('2026-03-20').isFuture).toBe(false);
    expect(day('2026-03-19').isFuture).toBe(false);
    expect(day('2026-03-21').isFuture).toBe(true);
    expect(days.filter((item) => item.isToday)).toHaveLength(1);
  });
});

describe('grouping', () => {
  const rows = [
    row('c', at(2026, 2, 10, 20)),
    row('b', at(2026, 2, 3, 22)),
    row('a', at(2026, 2, 3, 8)),
    row('z', at(2026, 1, 14)),
  ];

  it('groups Revs by local day, keeping their order', () => {
    const days = groupRevsByDay(rows);
    expect([...days.keys()]).toEqual([
      '2026-03-10',
      '2026-03-03',
      '2026-02-14',
    ]);
    expect(days.get('2026-03-03')!.map((item) => item.identifier)).toEqual([
      'b',
      'a',
    ]);
  });

  it('picks out one month', () => {
    expect(revsInMonth(rows, 2026, 2).map((item) => item.identifier)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(revsInMonth(rows, 2026, 1).map((item) => item.identifier)).toEqual([
      'z',
    ]);
    expect(revsInMonth(rows, 2026, 0)).toEqual([]);
  });

  it('pages from the first Rev to this month', () => {
    expect(archiveMonthBounds(rows, at(2026, 5, 1))).toEqual({
      first: { year: 2026, month: 1 },
      last: { year: 2026, month: 5 },
    });
    expect(archiveMonthBounds([], at(2026, 5, 1))).toEqual({
      first: { year: 2026, month: 5 },
      last: { year: 2026, month: 5 },
    });
  });

  it('opens on the newest Rev, never a month still to come', () => {
    expect(newestRevMonth(rows, at(2026, 5, 1))).toEqual({
      year: 2026,
      month: 2,
    });
    expect(
      newestRevMonth([row('later', at(2026, 8, 1))], at(2026, 5, 1))
    ).toEqual({ year: 2026, month: 5 });
    expect(newestRevMonth([], at(2026, 5, 1))).toEqual({
      year: 2026,
      month: 5,
    });
  });
});

describe('localeWeekStart', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubLocale(info: object) {
    const RealIntl = Intl;
    vi.stubGlobal('Intl', {
      ...RealIntl,
      Locale: class {
        constructor() {
          Object.assign(this, info);
        }
      },
    });
  }

  it('reads getWeekInfo(), where Sunday is 7', () => {
    stubLocale({ getWeekInfo: () => ({ firstDay: 7 }) });
    expect(localeWeekStart('en-US')).toBe(0);
  });

  it('reads the older weekInfo getter', () => {
    stubLocale({ weekInfo: { firstDay: 6 } });
    expect(localeWeekStart('ar-EG')).toBe(6);
  });

  it('falls back to Monday', () => {
    stubLocale({});
    expect(localeWeekStart('xx')).toBe(1);
    vi.unstubAllGlobals();
    expect(localeWeekStart('not a locale!')).toBe(1);
  });
});

describe('labels', () => {
  it('lists weekdays from the first day of the week', () => {
    expect(weekdayLabels(1, 'short', 'en-US')).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
    expect(weekdayLabels(0, 'narrow', 'en-US')[0]).toBe('S');
  });

  it('titles the month', () => {
    expect(monthTitle(2026, 2, 'en-US')).toEqual({
      month: 'March',
      short: 'Mar',
      year: '2026',
    });
    // French writes month names in lower case.
    expect(monthTitle(2026, 2, 'fr-FR').month).toBe('Mars');
    expect(monthTitle(2026, 10, 'fr-FR').short).toBe('Nov.');
  });

  it('sums up a month', () => {
    expect(revMonthSummary(12, 5)).toBe('12 Revs · 5 days');
    expect(revMonthSummary(1, 1)).toBe('1 Rev · 1 day');
    expect(revMonthSummary(0, 0)).toBe('No Revs this month');
  });
});
