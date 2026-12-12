import { create } from 'zustand';
import type { Plan } from '../engine/types';

export interface PlanState {
  /** The active plan for today, or null when none exists yet. */
  planId: string | null;
  plan: Plan | null;
  status: string | null;
  hydrated: boolean;
  setPlan(input: { planId: string; plan: Plan; status: string } | null): void;
  reset(): void;
}

export const usePlanStore = create<PlanState>()((set) => ({
  planId: null,
  plan: null,
  status: null,
  hydrated: false,
  setPlan: (input) =>
    set(
      input
        ? { planId: input.planId, plan: input.plan, status: input.status, hydrated: true }
        : { planId: null, plan: null, status: null, hydrated: true },
    ),
  reset: () => set({ planId: null, plan: null, status: null, hydrated: false }),
}));
