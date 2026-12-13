/**
 * Compact state snapshot for the user message. Deterministic given the
 * inputs; sized to a few hundred tokens. This is *what the planner may
 * rely on as ground truth* — everything else it must look up via tools.
 */
import type { ProgressRow } from '../../data/repositories/progress';
import type { DayRow } from '../../data/repositories/days';
import type { WalletBalances } from '../../state/walletStore';

export interface SnapshotInput {
  progress: ProgressRow;
  wallet: WalletBalances;
  day: DayRow | null;
  /** Pre-rendered one-liner about the last closed day, if any. */
  lastDaySummary?: string | null;
  /** Rolling prediction calibration, e.g. from PredictionsRepo. */
  calibration?: { meanError: number; samples: number } | null;
  /** Remaining budgets today (nudges, interrupts, questions…). */
  budgetsRemaining?: Record<string, number>;
}

export function buildSnapshot(input: SnapshotInput): string {
  const p = input.progress;
  const lines: string[] = [
    `level ${p.level} (${p.rank}) · xp ${p.xpIntoLevel} into level · streak ${p.streak} (best ${p.bestStreak})`,
    `mode ${p.mode} · world ${p.worldPhase}${p.weeksSinceStat > 0 ? ` · ${p.weeksSinceStat}w without a new stat` : ''}`,
    `wallet: ${input.wallet.xp} xp · ${input.wallet.gold} gold · ${input.wallet.keys} keys · ${input.wallet.shards} shards`,
    `banked xp pool: ${p.totalBankedXp} · shields ${p.shields} · keys toward next boss chest ${p.keyQuestsSinceKey}/3`,
  ];
  if (input.day) {
    lines.push(`today: ${input.day.local_date} (${input.day.state})${input.day.days_missed_before > 0 ? ` · ${input.day.days_missed_before} day(s) missed before` : ''}`);
  } else {
    lines.push('today: no day row yet');
  }
  if (input.lastDaySummary) lines.push(`last day: ${input.lastDaySummary}`);
  if (input.calibration && input.calibration.samples >= 5) {
    const bias = input.calibration.meanError;
    const direction = bias > 0.05 ? 'over-predicts' : bias < -0.05 ? 'under-predicts' : 'well-calibrated';
    lines.push(`prediction calibration: ${direction} (mean error ${bias.toFixed(2)} over ${input.calibration.samples})`);
  }
  if (p.modeLockedUntil && p.modeLockedUntil > Date.now()) {
    lines.push(`mode locked until ${new Date(p.modeLockedUntil).toISOString().slice(0, 10)}`);
  }
  if (input.budgetsRemaining) {
    const b = Object.entries(input.budgetsRemaining).map(([k, v]) => `${k}=${v}`).join(' ');
    lines.push(`budgets left today: ${b}`);
  }
  return lines.join('\n');
}
