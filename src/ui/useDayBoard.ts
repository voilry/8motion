/**
 * Load + refresh the day board from SQLite whenever a screen focuses.
 * The board is derived state (plan × quests), so we re-read on focus rather
 * than mirroring it into a store.
 */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getDatabase } from '@/data/db/singleton';
import { loadDayBoard, type DayBoard } from '@/services/gamePlan';
import { sweepExpiredQuests } from '@/services/questActions';
import { evaluateSealedEvents } from '@/services/sealedEvents';
import { openedDayCount } from '@/services/dayStats';
import { useDayStore } from '@/state/dayStore';

export function useDayBoard(): {
  board: DayBoard | null;
  loaded: boolean;
  /** How many days the app has ever been opened (>= 1). */
  dayCount: number;
  reload: () => void;
} {
  const today = useDayStore((s) => s.today);
  const [board, setBoard] = useState<DayBoard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dayCount, setDayCount] = useState(1);

  const reload = useCallback(() => {
    if (!today) return;
    try {
      const db = getDatabase();
      sweepExpiredQuests(db);
      // A sealed quest may now be due; fired events announce via subscription.
      evaluateSealedEvents(db);
      setBoard(loadDayBoard(db, today));
      setDayCount(openedDayCount(db));
    } finally {
      setLoaded(true);
    }
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      reload();
      // Sealed conditions can become true while the screen stays open. The
      // slow poll also refreshes deadline-driven floor state; cleanup stops it
      // as soon as the screen loses focus.
      const interval = setInterval(reload, 60_000);
      return () => clearInterval(interval);
    }, [reload]),
  );

  return { board, loaded, dayCount, reload };
}
