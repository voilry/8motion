import {
  addLocalDays,
  appDayOf,
  appDayEndMs,
  appDayStartMs,
  compareLocalDate,
  isQuietHours,
  localDateOf,
  localDaysBetween,
  localTimeOf,
  minutesSinceMidnight,
  msUntilNextBoundary,
} from './clock';

// The `test` script pins TZ=America/New_York; the DST assertions below also
// adapt to the host zone by deriving day length from local UTC offsets.
const dayMs = (from: Date, to: Date) =>
  (24 - (from.getTimezoneOffset() - to.getTimezoneOffset()) / 60) * 3600 * 1000;

describe('appDayOf (default 04:00 boundary)', () => {
  it('belongs to today at/after the boundary', () => {
    expect(appDayOf(new Date(2026, 2, 15, 4, 0))).toBe('2026-03-15');
    expect(appDayOf(new Date(2026, 2, 15, 12, 30))).toBe('2026-03-15');
    expect(appDayOf(new Date(2026, 2, 15, 23, 59))).toBe('2026-03-15');
  });

  it('belongs to yesterday before the boundary', () => {
    expect(appDayOf(new Date(2026, 2, 15, 3, 59))).toBe('2026-03-14');
    expect(appDayOf(new Date(2026, 2, 15, 0, 30))).toBe('2026-03-14');
  });

  it('respects a custom boundary', () => {
    expect(appDayOf(new Date(2026, 2, 15, 11, 0), 12)).toBe('2026-03-14');
    expect(appDayOf(new Date(2026, 2, 15, 12, 0), 12)).toBe('2026-03-15');
  });
});

describe('localDateOf / addLocalDays / localDaysBetween', () => {
  it('round-trips local dates', () => {
    expect(localDateOf(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('adds days across month and year ends', () => {
    expect(addLocalDays('2026-02-28', 1)).toBe('2026-03-01'); // 2026 not a leap year
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addLocalDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('adds days across DST spring forward without skipping', () => {
    // 2026-03-08 is the US spring-forward.
    expect(addLocalDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addLocalDays('2026-03-08', 1)).toBe('2026-03-09');
  });

  it('computes day differences across DST correctly', () => {
    expect(localDaysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(localDaysBetween('2026-11-01', '2026-11-03')).toBe(2); // fall back
    expect(localDaysBetween('2026-03-15', '2026-03-15')).toBe(0);
    expect(localDaysBetween('2026-03-10', '2026-03-09')).toBe(-1);
  });

  it('compares dates lexically', () => {
    expect(compareLocalDate('2026-01-01', '2026-01-02')).toBeLessThan(0);
    expect(compareLocalDate('2026-01-02', '2026-01-01')).toBeGreaterThan(0);
    expect(compareLocalDate('2026-01-01', '2026-01-01')).toBe(0);
  });
});

describe('appDayStartMs/appDayEndMs', () => {
  it('spans midnight-to-boundary correctly in local time', () => {
    const start = appDayStartMs('2026-03-15', 4);
    const end = appDayEndMs('2026-03-15', 4);
    expect(new Date(start).getHours()).toBe(4);
    expect(new Date(start).getDate()).toBe(15);
    expect(new Date(end).getHours()).toBe(4);
    expect(new Date(end).getDate()).toBe(16);
    expect(end - start).toBe(24 * 3600 * 1000);
  });

  // DST transitions happen at 02:00 local, so they only fall inside an
  // app-day when the boundary is earlier than the transition.
  it('handles the spring-forward day (shorter real day)', () => {
    const startMs = appDayStartMs('2026-03-08', 0);
    const endMs = appDayEndMs('2026-03-08', 0);
    const expected = dayMs(new Date(2026, 2, 8), new Date(2026, 2, 9));
    expect(endMs - startMs).toBe(expected);
  });

  it('handles the fall-back day (longer real day)', () => {
    const startMs = appDayStartMs('2026-11-01', 0);
    const endMs = appDayEndMs('2026-11-01', 0);
    const expected = dayMs(new Date(2026, 10, 1), new Date(2026, 10, 2));
    expect(endMs - startMs).toBe(expected);
  });
});

describe('isQuietHours', () => {
  const overnight = (d: Date) => isQuietHours(d, '22:00', '07:00');

  it('handles overnight windows', () => {
    expect(overnight(new Date(2026, 2, 15, 23, 0))).toBe(true);
    expect(overnight(new Date(2026, 2, 15, 6, 59))).toBe(true);
    expect(overnight(new Date(2026, 2, 15, 7, 0))).toBe(false);
    expect(overnight(new Date(2026, 2, 15, 12, 0))).toBe(false);
    expect(overnight(new Date(2026, 2, 15, 22, 0))).toBe(true);
  });

  it('handles same-day windows', () => {
    expect(isQuietHours(new Date(2026, 2, 15, 13, 0), '12:00', '14:00')).toBe(true);
    expect(isQuietHours(new Date(2026, 2, 15, 14, 0), '12:00', '14:00')).toBe(false);
  });

  it('start === end means never quiet', () => {
    expect(isQuietHours(new Date(2026, 2, 15, 3, 0), '00:00', '00:00')).toBe(false);
  });
});

describe('helpers', () => {
  it('localTimeOf and minutesSinceMidnight format correctly', () => {
    const d = new Date(2026, 2, 15, 7, 5);
    expect(localTimeOf(d)).toBe('07:05');
    expect(minutesSinceMidnight(d)).toBe(425);
  });

  it('msUntilNextBoundary is positive and within 25h', () => {
    const ms = msUntilNextBoundary(new Date(2026, 2, 15, 12, 0), 4);
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(25 * 3600 * 1000);
  });
});
