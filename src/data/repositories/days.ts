/**
 * Days repository — one row per calendar day the app knows about.
 * Rows are created lazily: when a day becomes active, when a miss is
 * recorded, or when a plan is compiled for a date.
 */
import type { SqlDatabase } from '../db/driver';
import type { DayState } from '../../engine/types';

export interface DayRow {
  id: string;
  local_date: string;
  plan_id: string | null;
  state: DayState;
  opened_at: number | null;
  closed_at: number | null;
  debrief_json: string | null;
  tally_json: string | null;
  days_missed_before: number;
  penalties_json: string | null;
}

export class DaysRepo {
  constructor(private readonly db: SqlDatabase) {}

  getByDate(localDate: string): DayRow | undefined {
    return this.db.first<DayRow>('SELECT * FROM days WHERE local_date = ?', [localDate]);
  }

  /** Create the row for a day if missing (idempotent). */
  ensure(localDate: string, planId?: string, state: DayState = 'planned'): DayRow {
    const existing = this.getByDate(localDate);
    if (existing) return existing;
    const id = `day-${localDate}`;
    this.db.run(
      'INSERT INTO days (id, local_date, plan_id, state, days_missed_before) VALUES (?, ?, ?, ?, 0)',
      [id, localDate, planId ?? null, state],
    );
    return this.getByDate(localDate)!;
  }

  markOpened(localDate: string, openedAt: number): void {
    this.ensure(localDate);
    this.db.run(
      `UPDATE days SET state = 'active', opened_at = COALESCE(opened_at, ?) WHERE local_date = ? AND state IN ('planned', 'active')`,
      [openedAt, localDate],
    );
  }

  markClosed(
    localDate: string,
    result: {
      state: 'closed' | 'auto_closed';
      closedAt: number;
      debriefJson?: string;
      tallyJson?: string;
      penaltiesJson?: string;
      daysMissedBefore?: number;
    },
  ): void {
    this.ensure(localDate);
    this.db.run(
      `UPDATE days SET state = ?, closed_at = ?, debrief_json = ?, tally_json = ?, penalties_json = ?, days_missed_before = ?
       WHERE local_date = ?`,
      [
        result.state,
        result.closedAt,
        result.debriefJson ?? null,
        result.tallyJson ?? null,
        result.penaltiesJson ?? null,
        result.daysMissedBefore ?? 0,
        localDate,
      ],
    );
  }

  /** Attach or replace the debrief for an already-closed day. */
  saveDebrief(localDate: string, debriefJson: string): void {
    this.db.run('UPDATE days SET debrief_json = ? WHERE local_date = ?', [debriefJson, localDate]);
  }

  /** Record days that passed with no open at all. Creates stub rows. */
  markMissed(localDates: string[]): void {
    for (const d of localDates) {
      this.ensure(d, undefined, 'missed');
      this.db.run(`UPDATE days SET state = 'missed' WHERE local_date = ? AND state = 'planned'`, [
        d,
      ]);
    }
  }

  lastOpenedDate(): string | null {
    const row = this.db.first<{ local_date: string }>(
      `SELECT local_date FROM days WHERE opened_at IS NOT NULL ORDER BY opened_at DESC LIMIT 1`,
    );
    return row?.local_date ?? null;
  }

  range(fromDate: string, toDate: string): DayRow[] {
    return this.db.all<DayRow>(
      'SELECT * FROM days WHERE local_date >= ? AND local_date <= ? ORDER BY local_date',
      [fromDate, toDate],
    );
  }
}
