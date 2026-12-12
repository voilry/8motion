/**
 * Clock and day-boundary logic (agent.md 7.2).
 *
 * The app day starts at `boundaryHour` local time (default 04:00), so a
 * session at 02:00 belongs to the previous calendar day. All "which day is
 * it" logic goes through this module. Everything takes explicit dates or an
 * injectable `now` so it is unit-testable; nothing here reads a global clock
 * implicitly except the convenience `nowMs()`.
 */
import type { LocalDate, LocalTime } from './types';

export const DEFAULT_BOUNDARY_HOUR = 4;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function assertLocalDate(s: string): asserts s is LocalDate {
  const m = DATE_RE.exec(s);
  if (!m) throw new Error(`Invalid local date: ${s}`);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Invalid local date: ${s}`);
  }
}

export function assertLocalTime(s: string): asserts s is LocalTime {
  if (!TIME_RE.test(s)) throw new Error(`Invalid local time: ${s}`);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar (non-boundary-aware) local date of an instant. */
export function localDateOf(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Add `days` calendar days to a local date string (DST-safe). */
export function addLocalDays(date: LocalDate, days: number): LocalDate {
  assertLocalDate(date);
  const [y, m, d] = date.split('-').map(Number);
  // Noon avoids any midnight/DST edge when adding days.
  const base = new Date(y, m - 1, d, 12, 0, 0, 0);
  base.setDate(base.getDate() + days);
  return localDateOf(base);
}

/** Compare two local dates: <0, 0, >0. */
export function compareLocalDate(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function localDaysBetween(a: LocalDate, b: LocalDate): number {
  assertLocalDate(a);
  assertLocalDate(b);
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  // UTC noon arithmetic: whole days, immune to DST.
  const ams = Date.UTC(ay, am - 1, ad, 12);
  const bms = Date.UTC(by, bm - 1, bd, 12);
  return Math.round((bms - ams) / 86_400_000);
}

/**
 * The app day (boundary-aware) an instant belongs to.
 * At 03:59 with boundary 04:00 → yesterday; at 04:00 sharp → today.
 */
export function appDayOf(instant: Date, boundaryHour: number = DEFAULT_BOUNDARY_HOUR): LocalDate {
  const cal = localDateOf(instant);
  if (instant.getHours() < boundaryHour) {
    return addLocalDays(cal, -1);
  }
  return cal;
}

/** Current app day. */
export function todayLocal(now: Date = new Date(), boundaryHour: number = DEFAULT_BOUNDARY_HOUR): LocalDate {
  return appDayOf(now, boundaryHour);
}

/** Instant the app day `date` starts at (local time, boundaryHour o'clock). */
export function appDayStartMs(date: LocalDate, boundaryHour: number = DEFAULT_BOUNDARY_HOUR): number {
  assertLocalDate(date);
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, boundaryHour, 0, 0, 0).getTime();
}

/** Instant the app day `date` ends (exclusive) and the next begins. */
export function appDayEndMs(date: LocalDate, boundaryHour: number = DEFAULT_BOUNDARY_HOUR): number {
  return appDayStartMs(addLocalDays(date, 1), boundaryHour);
}

/** Local time as HH:mm. */
export function localTimeOf(d: Date): LocalTime {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function minutesSinceMidnight(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

function parseTime(t: LocalTime): number {
  assertLocalTime(t);
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Quiet hours, possibly overnight (e.g. 22:00→07:00).
 * A window with start === end means "never quiet".
 */
export function isQuietHours(now: Date, start: LocalTime, end: LocalTime): boolean {
  const s = parseTime(start);
  const e = parseTime(end);
  if (s === e) return false;
  const mins = minutesSinceMidnight(now);
  if (s < e) return mins >= s && mins < e;
  return mins >= s || mins < e;
}

/** Milliseconds from `now` until the next boundary crossing. */
export function msUntilNextBoundary(now: Date, boundaryHour: number = DEFAULT_BOUNDARY_HOUR): number {
  const today = appDayOf(now, boundaryHour);
  const end = appDayEndMs(today, boundaryHour);
  return Math.max(0, end - now.getTime());
}

export const nowMs = (): number => Date.now();
