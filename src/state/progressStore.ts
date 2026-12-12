import { create } from 'zustand';
import type { ProgressRow } from '../data/repositories/progress';

export const INITIAL_PROGRESS: ProgressRow = {
  level: 1,
  xpIntoLevel: 0,
  totalBankedXp: 0,
  rank: 'E',
  streak: 0,
  bestStreak: 0,
  lastOpenedDate: null,
  shields: 0,
  worldPhase: 'awakening',
  weeksSinceStat: 0,
  mode: 'standard',
  persona: 'default',
  modeLockedUntil: null,
  planLengthDays: 7,
  weeklyPenaltyRatio: 0,
  weeklyPenaltyWeek: null,
  rankDroppedWeek: null,
  keyQuestsSinceKey: 0,
};

export interface ProgressState extends ProgressRow {
  hydrated: boolean;
  setProgress(progress: ProgressRow): void;
  reset(): void;
}

export const useProgressStore = create<ProgressState>()((set) => ({
  ...INITIAL_PROGRESS,
  hydrated: false,
  setProgress: (progress) => set({ ...progress, hydrated: true }),
  reset: () => set({ ...INITIAL_PROGRESS, hydrated: false }),
}));
