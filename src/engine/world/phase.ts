/**
 * World phase transitions (agent.md 9.5).
 *
 *   awakening ──first closed day──▶ calibration ──7 closed days──▶ growth
 *   growth ──3 flat weeks──▶ plateau ──8+ steady weeks + consent──▶ maintenance
 *
 * Phases never regress. Taper weights per phase live in constants (TAPER).
 */
import type { WorldPhase } from '../types';

export interface PhaseSignals {
  /** Total days ever closed (including the one just closed). */
  closedDays: number;
  /** Consecutive weeks with no stat growth. */
  weeksFlatStats: number;
  /** Consecutive weeks with a maintained streak (≥5 closed days/week). */
  weeksSteadyStreak: number;
  userRequestedMaintenance: boolean;
  aiProposedMaintenance: boolean;
}

export const PHASE_THRESHOLDS = {
  calibrationToGrowthDays: 7,
  growthToPlateauWeeksFlat: 3,
  plateauToMaintenanceWeeksSteady: 8,
} as const;

export function nextWorldPhase(current: WorldPhase, s: PhaseSignals): WorldPhase {
  switch (current) {
    case 'awakening':
      return s.closedDays >= 1 ? 'calibration' : 'awakening';
    case 'calibration':
      return s.closedDays >= PHASE_THRESHOLDS.calibrationToGrowthDays ? 'growth' : 'calibration';
    case 'growth':
      return s.weeksFlatStats >= PHASE_THRESHOLDS.growthToPlateauWeeksFlat ? 'plateau' : 'growth';
    case 'plateau':
      return s.weeksSteadyStreak >= PHASE_THRESHOLDS.plateauToMaintenanceWeeksSteady &&
        (s.userRequestedMaintenance || s.aiProposedMaintenance)
        ? 'maintenance'
        : 'plateau';
    case 'maintenance':
      return 'maintenance';
  }
}
