/**
 * "Plan my day" for days with no plan. Shared by the Space and Today screens.
 * Runs the planner for today (mock offline, live when configured) and
 * re-hydrates the stores when it lands.
 */
import { useCallback, useState } from 'react';

import { getDatabase } from '@/data/db/singleton';
import { ensureTodayPlan } from '@/services/planning';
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
      const result = await ensureTodayPlan(getDatabase(), today, now);
      if (result.status === 'failed' || !result.planId) {
        setNotice('Planning failed. Try again in a moment.');
        return false;
      }
      hydrateFromDatabase(getDatabase(), now);
      if (result.status === 'fallback') {
        setNotice('The System planned with what it had.');
      }
      onPlanned?.();
      return true;
    } catch {
      setNotice('Planning failed. Try again in a moment.');
      return false;
    } finally {
      setPlanning(false);
    }
  }, [onPlanned]);

  return { planning, notice, clearNotice: () => setNotice(null), plan };
}
