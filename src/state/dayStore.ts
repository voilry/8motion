import { create } from 'zustand';
import type { DayState } from '../engine/types';
import type { DayRow } from '../data/repositories/days';

export interface DayStateSlice {
  /** App-boundary-aware local date the session is on, e.g. 2026-12-13. */
  today: string | null;
  state: DayState | null;
  planId: string | null;
  openedAt: number | null;
  closedAt: number | null;
  daysMissedBefore: number;
  hydrated: boolean;
  setDay(date: string, row: DayRow | null): void;
  reset(): void;
}

export const useDayStore = create<DayStateSlice>()((set) => ({
  today: null,
  state: null,
  planId: null,
  openedAt: null,
  closedAt: null,
  daysMissedBefore: 0,
  hydrated: false,
  setDay: (date, row) =>
    set({
      today: date,
      state: row?.state ?? null,
      planId: row?.plan_id ?? null,
      openedAt: row?.opened_at ?? null,
      closedAt: row?.closed_at ?? null,
      daysMissedBefore: row?.days_missed_before ?? 0,
      hydrated: true,
    }),
  reset: () =>
    set({
      today: null,
      state: null,
      planId: null,
      openedAt: null,
      closedAt: null,
      daysMissedBefore: 0,
      hydrated: false,
    }),
}));
