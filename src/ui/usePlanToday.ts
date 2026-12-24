/**
 * "Plan my day" for days with no plan. Shared by the Space and Today screens.
 * Runs the planner for today (mock offline, live when configured) and
 * re-hydrates the stores when it lands.
 */
import { useCallback, useState } from 'react';

import { getDatabase } from '@/data/db/singleton';
import { ensureTodayPlan } from '@/services/planning';
import { reconcileNotifications } from '@/services/notifications';
import { logger } from '@/services/logger';
import { hydrateFromDatabase } from '@/state/hydrate';
import { appDayOf } from '@/engine/clock';

export function usePlanToday(onPlanned?: () => void) {
  const [planning, setPlanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const plan = useCallback(async () => {
    setPlanning(true);
    try {
      const now = new Date();
      const today = appDayOf(now);
      const db = getDatabase();
      const result = await ensureTodayPlan(db, today, now);
      if (result.status === 'failed' || !result.planId) {
        setNotice('The day was not planned. Try again in a moment.');
        return false;
      }
      hydrateFromDatabase(db, now);
      // Plan activation: schedule today's/tomorrow's plan-ready notification.
      await reconcileNotifications(db, { now }).catch((error) => {
        logger.warn('planning', 'notification reconciliation failed', { error: String(error) });
      });
      if (result.status === 'fallback') {
        setNotice('The live provider was not ready, so the day was planned locally.');
      }
      onPlanned?.();
      return true;
    } catch {
      setNotice('The day was not planned. Try again in a moment.');
      return false;
    } finally {
      setPlanning(false);
    }
  }, [onPlanned]);

  return { planning, notice, clearNotice: () => setNotice(null), plan };
}
