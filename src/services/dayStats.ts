/** Small read-models derived from the days table. */
import type { SqlDatabase } from '../data/db/driver';

/** How many days the app has ever been opened (>= 1 once today was opened). */
export function openedDayCount(db: SqlDatabase): number {
  const row = db.first<{ n: number }>('SELECT COUNT(*) AS n FROM days WHERE opened_at IS NOT NULL');
  return Math.max(1, row?.n ?? 1);
}
