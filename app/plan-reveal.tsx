/**
 * Plan reveal (design.md 15.7, agent.md T5.10).
 *
 * The Core opens into an arch, then the dungeon names itself: name, one line
 * of intent, the number of floors. Enter is the only action and clears the
 * pending reveal. Reached right after Complete Day (immediate mode) or on the
 * first open of the day (morning mode).
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { getDatabase } from '@/data/db/singleton';
import { PlansRepo } from '@/data/repositories/plans';
import { parsePlan } from '@/engine/plan/schema';
import { clearPendingReveal } from '@/services/planReveal';
import { reconcileNotifications } from '@/services/notifications';
import { addLocalDays, appDayOf } from '@/engine/clock';
import { hydrateFromDatabase } from '@/state/hydrate';
import { useProgressStore } from '@/state/progressStore';
import { useScreenActive } from '@/ui/useScreenActive';
import { setting } from '@/state/settingsStore';
import { logger } from '@/services/logger';

function isLocalDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export default function PlanRevealScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const params = useLocalSearchParams<{ date?: string }>();
  const rank = useProgressStore((s) => s.rank);

  const db = getDatabase();
  const today = appDayOf(new Date());

  const pending = setting<unknown>('reveal_pending_date', null);
  const resolvedDate = isLocalDate(params.date)
    ? params.date
    : isLocalDate(pending)
      ? pending
      : today;

  const plan = useMemo(() => {
    const row = new PlansRepo(db).activeForDate(resolvedDate);
    if (!row) return null;
    try {
      const parsed = parsePlan(JSON.parse(row.planJson));
      return parsed.success ? parsed.plan : null;
    } catch (err) {
      logger.warn('plan-reveal', 'plan failed to parse', { error: String(err) });
      return null;
    }
  }, [db, resolvedDate]);

  const dungeon = plan?.dungeons[0] ?? null;
  const floors = dungeon ? dungeon.floors.length + 1 : null;
  const when =
    resolvedDate === today
      ? 'Today'
      : resolvedDate === addLocalDays(today, 1)
        ? 'Tomorrow'
        : 'Ahead';

  const enter = () => {
    clearPendingReveal(db);
    hydrateFromDatabase(db);
    // Clearing the pending reveal also cancels any plan-ready reminder
    // scheduled before the user saw the plan early.
    void reconcileNotifications(db).catch((error) => {
      logger.warn('plan-reveal', 'notification reconciliation failed', { error: String(error) });
    });
    router.replace('/(tabs)');
  };

  return (
    <Background glow={0.08} active={screenActive}>
      <View
        style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.lg }]}
      >
        <View style={styles.center}>
          <Core
            state="dayReady"
            rank={rank as Rank}
            size={220}
            active={screenActive}
            accessibilityLabel={plan ? 'The plan is ready' : 'No plan for this day'}
          />

          {plan ? (
            <View style={styles.text}>
              <Text variant="caption" tone="quiet">
                {when}
              </Text>
              <Text
                variant="displayL"
                tone="primary"
                style={styles.name}
                accessibilityRole="header"
              >
                {dungeon?.name ?? 'The first day'}
              </Text>
              {plan.lines?.dayOpen ? (
                <Text variant="bodyL" tone="secondary" style={styles.line}>
                  {plan.lines.dayOpen}
                </Text>
              ) : null}
              <Text variant="caption" tone="quiet" style={styles.meta}>
                {dungeon && floors !== null
                  ? `${floors} ${floors === 1 ? 'floor' : 'floors'} · rank ${dungeon.rank}`
                  : `${plan.forDates.length === 1 ? 'One day' : `${plan.forDates.length} days`} · chosen for you`}
              </Text>
            </View>
          ) : (
            <View style={styles.text}>
              <Text variant="displayM" tone="primary" style={styles.name}>
                No plan for this day.
              </Text>
              <Text variant="body" tone="secondary" style={styles.line}>
                Return to Space and ask the System to plan it.
              </Text>
            </View>
          )}
        </View>

        <View style={styles.bottom}>
          <Button label="Enter" onPress={enter} testID="plan-reveal-enter" />
        </View>
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  text: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    textAlign: 'center',
  },
  line: {
    textAlign: 'center',
    maxWidth: 320,
  },
  meta: {
    marginTop: spacing.xs,
  },
  bottom: {
    paddingHorizontal: spacing.lg,
  },
});
