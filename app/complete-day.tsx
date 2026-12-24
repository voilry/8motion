/**
 * Complete Day — the ceremony (design.md 15.5, agent.md T5.8).
 *
 * Paced: Day closed. → tally → rewards → insight · debrief → planning.
 * The day is closed exactly once, on mount, through the single payout path
 * (closeDayFor). Deferred planning then runs for the day the user wakes to:
 * immediately revealed, or held for the morning per reveal_mode.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sparkle } from 'phosphor-react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Input } from '@/ui/Input';
import { Numeral } from '@/ui/Numeral';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { GoldGlyph, KeyGlyph } from '@/ui/Glyphs';
import { haptics } from '@/ui/haptics';
import { sound } from '@/ui/sound';
import { useReducedMotion } from '@/ui/useReducedMotion';
import { getDatabase } from '@/data/db/singleton';
import { closeDayFor, type CloseDayResult } from '@/services/closeDay';
import { useProgressStore } from '@/state/progressStore';
import { shouldCelebrateRoll } from '@/engine/world/taper';
import { rngFromString } from '@/engine/rng';
import { generatePlan, planDateAfterClose } from '@/services/planning';
import { scheduledPlanDates } from '@/services/appSettings';
import { settlePlanReveal } from '@/services/planReveal';
import { reconcileNotifications } from '@/services/notifications';
import { DaysRepo } from '@/data/repositories/days';
import { hydrateFromDatabase } from '@/state/hydrate';
import { useDayStore } from '@/state/dayStore';
import { appDayOf } from '@/engine/clock';
import { logger } from '@/services/logger';
import { useScreenActive } from '@/ui/useScreenActive';

const MOODS: { value: string; label: string }[] = [
  { value: 'strong', label: 'Strong' },
  { value: 'steady', label: 'Steady' },
  { value: 'tired', label: 'Tired' },
  { value: 'off', label: 'Off' },
];

function useCountUp(target: number, active: boolean, durationMs = 900): number {
  const reduceMotion = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (reduceMotion || target <= 0) {
      const t = setTimeout(() => setValue(target), 0);
      return () => clearTimeout(t);
    }
    const start = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / durationMs);
      const eased = t >= 1 ? 1 : 1 - Math.pow(2, -8 * t);
      setValue(Math.round(target * eased));
      if (t >= 1) clearInterval(id);
    }, 32);
    return () => clearInterval(id);
  }, [active, target, durationMs, reduceMotion]);

  return value;
}

type Stage = 0 | 1 | 2 | 3 | 4;

export default function CompleteDayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const params = useLocalSearchParams<{ date?: string }>();
  const reduceMotion = useReducedMotion();
  const rank = useProgressStore((s) => s.rank);
  const worldPhase = useProgressStore((s) => s.worldPhase);
  const storeToday = useDayStore((s) => s.today);
  const today = storeToday || appDayOf(new Date());
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today;

  const [result, setResult] = useState<CloseDayResult | null>(null);
  const [closeError, setCloseError] = useState(false);
  const [stage, setStage] = useState<Stage>(0);
  const [mood, setMood] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // React may replay mount effects in development. Keep the first close result
  // so the replay cannot replace the ceremony with `alreadyClosed`.
  const closeAttempt = useRef<{ date: string; result: CloseDayResult } | null>(null);
  const finishing = useRef(false);

  // Close exactly once, on mount. The payout is synchronous SQLite work; the
  // microtask keeps the mutation out of render and React Compiler happy.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await Promise.resolve();
        let closed: CloseDayResult;
        if (closeAttempt.current?.date === date) {
          closed = closeAttempt.current.result;
        } else {
          closed = closeDayFor(getDatabase(), date);
          closeAttempt.current = { date, result: closed };
          hydrateFromDatabase(getDatabase());
          void reconcileNotifications(getDatabase()).catch((err) => {
            logger.warn('closeDay', 'notification reconciliation failed', { error: String(err) });
          });
        }
        if (!cancelled) setResult(closed);
      } catch (err) {
        logger.error('closeDay', 'ceremony close failed', { error: String(err) });
        if (!cancelled) setCloseError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  // Paced stages; reduced motion shortens them but keeps the content readable.
  useEffect(() => {
    if (!result || result.alreadyClosed || stage >= 3) return;
    const delays: Record<number, number> = reduceMotion
      ? { 0: 500, 1: 900, 2: 900 }
      : { 0: 1200, 1: 1700, 2: 2400 };
    const t = setTimeout(
      () => setStage((s) => (s < 3 ? ((s + 1) as Stage) : s)),
      delays[stage] ?? 900,
    );
    return () => clearTimeout(t);
  }, [stage, result, reduceMotion]);

  // Taper (T7.9): the numbers are always honest, but bonus/critical fanfare
  // fades with the world phase. One deterministic draw per close.
  const celebrateRolls = useMemo(() => {
    if (!result) return false;
    const rng = rngFromString(`taper:roll:${result.date}`);
    return result.rolls.some((r) => shouldCelebrateRoll(rng, worldPhase, r.kind));
  }, [result, worldPhase]);
  const rollCount =
    celebrateRolls && result ? result.rolls.filter((r) => r.kind !== 'normal').length : 0;
  // Reward beats: one haptic when the roll burst appears.
  useEffect(() => {
    if (!result || result.alreadyClosed || stage !== 2) return;
    if (rollCount > 0) {
      haptics.bigMoment();
      sound.bigMoment();
    } else {
      haptics.questComplete();
      sound.questComplete();
    }
  }, [stage, result, rollCount]);

  const advance = useCallback((to: Stage) => {
    setStage((s) => (to > s ? to : s));
  }, []);

  const done = useCountUp(result?.completed ?? 0, stage >= 1 && !!result);
  const xp = useCountUp(result?.xpEarned ?? 0, stage >= 2 && !!result, 700);
  const gold = useCountUp(result?.goldEarned ?? 0, stage >= 2 && !!result, 800);
  const keys = useCountUp(result?.keysEarned ?? 0, stage >= 2 && !!result, 900);

  const revealDate = planDateAfterClose(date, today);

  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    const db = getDatabase();
    if (mood || note.trim()) {
      new DaysRepo(db).saveDebrief(
        date,
        JSON.stringify({ mood: mood ?? undefined, note: note.trim() || undefined }),
      );
    }
    setStage(4);
    let planningStatus = 'failed';
    let planningId: string | null = null;
    try {
      const planned = await generatePlan(db, scheduledPlanDates(db, revealDate));
      planningStatus = planned.status;
      planningId = planned.planId;
    } catch (err) {
      logger.warn('closeDay', 'post-close planning failed', { error: String(err) });
    }

    const settlement = settlePlanReveal(
      db,
      revealDate,
      today,
      planningStatus,
      planningId,
    );
    hydrateFromDatabase(db);
    void reconcileNotifications(db).catch((err) => {
      logger.warn('closeDay', 'notification reconciliation failed', { error: String(err) });
    });

    if (settlement.revealNow) {
      router.replace({ pathname: '/plan-reveal', params: { date: revealDate } });
    } else {
      router.replace('/(tabs)');
    }
  };

  if (closeError) {
    return (
      <Background glow={0.04} active={screenActive}>
        <View style={[styles.safe, styles.center, { paddingTop: insets.top }]}>
          <Text variant="displayM" tone="primary" style={styles.headline}>
            Could not close the day.
          </Text>
          <Text variant="body" tone="secondary" style={styles.headline}>
            Nothing was paid out. Try again from Today.
          </Text>
          <Button label="Back" variant="secondary" onPress={() => router.replace('/(tabs)')} />
        </View>
      </Background>
    );
  }

  if (!result) {
    return (
      <Background glow={0.04} active={screenActive}>
        <View style={[styles.safe, styles.center, { paddingTop: insets.top }]}>
          <Core state="resting" rank={rank as Rank} size={120} active={screenActive} />
        </View>
      </Background>
    );
  }

  if (result.alreadyClosed) {
    return (
      <Background glow={0.04} active={screenActive}>
        <View style={[styles.safe, styles.center, { paddingTop: insets.top }]}>
          <Text variant="displayM" tone="primary" style={styles.headline}>
            This day is already closed.
          </Text>
          <Button label="Back" variant="secondary" onPress={() => router.replace('/(tabs)')} />
        </View>
      </Background>
    );
  }

  const rollParts: string[] = [];
  const criticals = celebrateRolls ? result.rolls.filter((r) => r.kind === 'critical').length : 0;
  const bonuses = celebrateRolls ? result.rolls.filter((r) => r.kind === 'bonus').length : 0;
  if (criticals > 0) rollParts.push(criticals === 1 ? 'Critical' : `${criticals} criticals`);
  if (bonuses > 0) rollParts.push(bonuses === 1 ? 'Bonus' : `${bonuses} bonuses`);
  const earnedNothing = result.xpEarned === 0 && result.goldEarned === 0 && result.keysEarned === 0;
  const stakeLosses = [
    result.xpLost > 0 ? `−${result.xpLost} xp` : null,
    result.goldLost > 0 ? `−${result.goldLost} gold` : null,
    result.streakLost > 0 ? `−${result.streakLost} streak days` : null,
  ].filter((part): part is string => part !== null);

  return (
    <Background glow={0.04} active={screenActive}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={[styles.safe, { paddingTop: insets.top + spacing['2xl'] }]}
          onPress={() => {
            if (stage < 3) advance((stage + 1) as Stage);
          }}
          accessibilityRole={stage < 3 ? 'button' : undefined}
          accessibilityLabel={stage < 3 ? 'Show the next part' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              { paddingBottom: insets.bottom + spacing['2xl'] },
              stage >= 3 ? styles.scrollTall : null,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Stage 0 — Day closed. */}
            <Text
              variant="displayL"
              tone="primary"
              style={styles.headline}
              accessibilityRole="header"
            >
              Day closed.
            </Text>

            {/* Stage 1 — the tally. */}
            {stage >= 1 ? (
              <View style={styles.tally}>
                {result.total === 0 ? (
                  <Text variant="displayM" tone="secondary">
                    No plan today.
                  </Text>
                ) : (
                  <Numeral
                    value={done}
                    unit={`of ${result.total} done`}
                    align="center"
                    accessibilityLabel={`${result.completed} of ${result.total} completed`}
                  />
                )}
              </View>
            ) : null}

            {/* Stage 2 — rewards + rolls. */}
            {stage >= 2 ? (
              <View style={styles.rewards}>
                {earnedNothing ? (
                  <Text variant="body" tone="secondary">
                    Nothing earned.
                  </Text>
                ) : (
                  <View style={styles.rewardRow}>
                    <View style={styles.reward}>
                      <Sparkle size={18} color={colors.ember} weight="fill" />
                      <Numeral value={xp} unit="xp" tone="ember" align="center" />
                    </View>
                    <View style={styles.reward}>
                      <GoldGlyph size={18} color={colors.ember} />
                      <Numeral value={gold} unit="gold" tone="ember" align="center" />
                    </View>
                    <View style={styles.reward}>
                      <KeyGlyph size={18} color={colors.ember} />
                      <Numeral
                        value={keys}
                        unit={keys === 1 ? 'key' : 'keys'}
                        tone="ember"
                        align="center"
                      />
                    </View>
                  </View>
                )}

                {rollParts.length > 0 ? (
                  <Text variant="label" tone="ember">
                    {rollParts.join(' · ')}
                  </Text>
                ) : null}

                {stakeLosses.length > 0 ? (
                  <Text variant="label" tone="clay">
                    {stakeLosses.join(' · ')} lost to stakes.
                  </Text>
                ) : null}

                {result.levelsGained > 0 ? (
                  <Text variant="title" tone="primary" style={styles.levelUp}>
                    Level {result.level}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Stage 3 — insight + debrief. */}
            {stage >= 3 ? (
              <View style={styles.debrief}>
                {result.insight ? (
                  <Text variant="bodyL" tone="secondary" style={styles.insight}>
                    {result.insight}
                  </Text>
                ) : null}

                <View style={styles.moods}>
                  {MOODS.map((m) => (
                    <Chip
                      key={m.value}
                      label={m.label}
                      variant={mood === m.value ? 'selected' : 'default'}
                      onPress={() => {
                        haptics.select();
                        setMood((cur) => (cur === m.value ? null : m.value));
                      }}
                      testID={`mood-${m.value}`}
                    />
                  ))}
                </View>

                <Input
                  label="Anything off-plan?"
                  value={note}
                  onChangeText={setNote}
                  maxLength={140}
                  returnKeyType="done"
                  containerStyle={styles.note}
                  testID="debrief-note"
                />
              </View>
            ) : null}

            {/* Stage 4 — planning. */}
            {stage === 4 ? (
              <View style={styles.planning}>
                <Core state="planning" rank={rank as Rank} size={180} active={screenActive} />
                <Text variant="body" tone="secondary" style={styles.planningLine}>
                  The System is planning.
                </Text>
              </View>
            ) : null}
          </ScrollView>

          {stage === 3 ? (
            <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
              <Button
                label="Continue"
                onPress={() => void finish()}
                testID="complete-day-continue"
              />
            </View>
          ) : null}
        </Pressable>
      </KeyboardAvoidingView>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
  },
  scrollTall: {
    justifyContent: 'flex-start',
    paddingTop: spacing.xl,
  },
  headline: {
    textAlign: 'center',
  },
  tally: {
    alignItems: 'center',
  },
  rewards: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  rewardRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xl,
  },
  reward: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  levelUp: {
    marginTop: spacing.xs,
  },
  debrief: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: spacing.base,
    marginTop: spacing.lg,
  },
  insight: {
    textAlign: 'center',
  },
  moods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  note: {
    alignSelf: 'stretch',
  },
  planning: {
    alignItems: 'center',
    gap: spacing.lg,
    marginTop: spacing.xl,
  },
  planningLine: {
    textAlign: 'center',
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
  },
});
