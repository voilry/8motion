/**
 * Multi-step writes that must be atomic. Everything goes through
 * withTransaction; any failure rolls the whole batch back.
 */
import type { SqlDatabase } from './db/driver';
import { withTransaction } from './db/driver';
import { DaysRepo } from './repositories/days';
import { LedgerRepo, type LedgerInsert } from './repositories/ledger';
import { ProgressRepo, type ProgressRow } from './repositories/progress';

export interface CloseDayTransactionInput {
  localDate: string;
  state: 'closed' | 'auto_closed';
  closedAt: number;
  debriefJson?: string;
  tallyJson?: string;
  penaltiesJson?: string;
  daysMissedBefore?: number;
  /** Ledger entries produced by the engine (rewards, rolls, keys). */
  ledger: LedgerInsert[];
  /** Progress fields to persist (xp/level/streak/banked xp…). */
  progressPatch: Partial<ProgressRow>;
  /** Plan whose open quests should expire as part of the close. */
  expirePlanId?: string;
}

export function closeDayTransaction(db: SqlDatabase, input: CloseDayTransactionInput): void {
  const days = new DaysRepo(db);
  const ledger = new LedgerRepo(db);
  const progress = new ProgressRepo(db);

  withTransaction(db, () => {
    days.markClosed(input.localDate, {
      state: input.state,
      closedAt: input.closedAt,
      debriefJson: input.debriefJson,
      tallyJson: input.tallyJson,
      penaltiesJson: input.penaltiesJson,
      daysMissedBefore: input.daysMissedBefore,
    });
    ledger.addMany(input.ledger);
    progress.patch(input.progressPatch);
    if (input.expirePlanId) {
      db.run(
        `UPDATE quests SET state = 'expired', ended_at = ?
         WHERE plan_id = ? AND local_date = ?
         AND state IN ('offered', 'accepted', 'in_progress')`,
        [input.closedAt, input.expirePlanId, input.localDate],
      );
    }
  });
}

export interface MissedDaysTransactionInput {
  localDates: string[];
  xpLost: number;
  goldLost: number;
  progressPatch: Partial<ProgressRow>;
  at: number;
}

export function applyMissedDaysTransaction(
  db: SqlDatabase,
  input: MissedDaysTransactionInput,
): void {
  const days = new DaysRepo(db);
  const ledger = new LedgerRepo(db);
  const progress = new ProgressRepo(db);

  withTransaction(db, () => {
    days.markMissed(input.localDates);
    const refId = input.localDates.join(',');
    if (input.xpLost > 0) {
      ledger.add({
        at: input.at,
        currency: 'xp',
        amount: -input.xpLost,
        reason: 'missed_day_penalty',
        refType: 'penalty',
        refId,
      });
    }
    if (input.goldLost > 0) {
      ledger.add({
        at: input.at,
        currency: 'gold',
        amount: -input.goldLost,
        reason: 'missed_day_penalty',
        refType: 'penalty',
        refId,
      });
    }
    progress.patch(input.progressPatch);
  });
}

export interface GatePullTransactionInput {
  /** Rarity drawn, for the ledger reason string. */
  rarity: string;
  keyCost: number;
  reward: { kind: 'shards'; amount: number } | { kind: 'item'; inventoryKey: string };
  at: number;
  itemId?: string;
}

/** Keys out, reward in, pity persisted — all or nothing. */
export function gatePullTransaction(
  db: SqlDatabase,
  input: GatePullTransactionInput,
  persistGateState: () => void,
): void {
  const ledger = new LedgerRepo(db);
  withTransaction(db, () => {
    ledger.add({
      at: input.at,
      currency: 'keys',
      amount: -input.keyCost,
      reason: 'gate_pull',
      refType: 'gate',
      refId: input.itemId,
    });
    if (input.reward.kind === 'shards') {
      ledger.add({
        at: input.at,
        currency: 'shards',
        amount: input.reward.amount,
        reason: 'gate_duplicate',
        refType: 'gate',
        refId: input.itemId,
      });
    } else {
      db.run(
        `INSERT INTO inventory (item_key, count) VALUES (?, 1)
         ON CONFLICT(item_key) DO UPDATE SET count = count + 1`,
        [input.reward.inventoryKey],
      );
    }
    persistGateState();
  });
}
