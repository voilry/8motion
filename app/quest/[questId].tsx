/**
 * Quest — the full-screen focus screen for one quest (design.md 15.3,
 * agent.md T5.5/T5.6 interaction).
 *
 *   back · dungeon/floor caption · hero numeral · cue
 *   stakes chip (clay container, only when present) + reward chip (ember)
 *   primary action: Start → Done (while running, the Core fill shows elapsed)
 *
 * Rewards are NOT paid here. Completing marks the quest done and stores the
 * pre-written reply line; the payout happens at day close (D-050).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaretLeft, CheckCircle, XCircle } from 'phosphor-react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Numeral } from '@/ui/Numeral';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { haptics } from '@/ui/haptics';
import { sound } from '@/ui/sound';
import { useNow } from '@/ui/useNow';
import { getDatabase } from '@/data/db/singleton';
import { loadQuestDetail, remainingMs, timerFraction, type BoardQuest } from '@/services/gamePlan';
import { startQuest, completeQuest, sweepExpiredQuests } from '@/services/questActions';
import { reconcileNotifications } from '@/services/notifications';
import { logger } from '@/services/logger';
import { questReward, questStake } from '@/engine/economy/progression';
import { useProgressStore } from '@/state/progressStore';
import { verifyQuestHealth } from '@/services/healthConnect';
import { useScreenActive } from '@/ui/useScreenActive';

interface StoredReply {
  line: string | null;
  late: boolean;
}

function parseStoredReply(raw: string | null): StoredReply | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { line?: unknown; late?: unknown };
    return {
      line: typeof parsed.line === 'string' ? parsed.line : null,
      late: parsed.late === true,
    };
  } catch {
    return null;
  }
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function QuestScreen() {
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const streak = useProgressStore((s) => s.streak);
  const rank = useProgressStore((s) => s.rank);

  const db = useMemo(() => getDatabase(), []);
  const [detail, setDetail] = useState<BoardQuest | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showTwoMin, setShowTwoMin] = useState(false);
  const [justFinished, setJustFinished] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [verificationNote, setVerificationNote] = useState<string | null>(null);
  const now = useNow(1000);

  const reload = useCallback(() => {
    if (!questId) return;
    setDetail(loadQuestDetail(db, questId));
    setLoaded(true);
  }, [db, questId]);

  const syncTimerNotifications = useCallback(() => {
    void reconcileNotifications(db).catch((error) => {
      logger.warn('quest', 'notification reconciliation failed', { error: String(error) });
    });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  // 1s expiry check: flips the quest to expired when its deadline passes.
  useEffect(() => {
    if (!questId) return;
    const t = setInterval(() => {
      const expired = sweepExpiredQuests(db);
      if (expired.includes(questId)) reload();
      if (expired.length > 0) syncTimerNotifications();
    }, 1000);
    return () => clearInterval(t);
  }, [db, questId, reload, syncTimerNotifications]);

  const state = detail?.state ?? null;
  const running = state === 'in_progress';
  const remaining = detail ? remainingMs(detail, now) : null;
  const fraction = detail ? timerFraction(detail, now) : null;
  const storedReply = parseStoredReply(detail?.row.result_json ?? null);
  const replyLine = justFinished ?? storedReply?.line ?? null;

  const reward = detail
    ? questReward({
        difficulty: detail.difficulty,
        rewardMultiplier: detail.rewardMultiplier,
        streakDays: streak,
      })
    : null;

  const stakePreview = detail
    ? questStake({
        difficulty: detail.difficulty,
        rewardMultiplier: detail.rewardMultiplier,
        stakes: detail.stakes,
      })
    : null;

  const onStart = () => {
    if (!detail) return;
    const result = startQuest(db, detail.id);
    if (result.ok) {
      haptics.accept();
      reload();
      syncTimerNotifications();
    }
  };

  const onDone = async () => {
    if (!detail || checkingHealth) return;
    setCheckingHealth(true);
    setVerificationNote(null);
    try {
      if (detail.verification.kind === 'health') {
        const verification = await verifyQuestHealth(
          db,
          detail.verification,
          detail.row.local_date,
        );
        if (verification.status === 'not_met') {
          setVerificationNote(
            `Health Connect shows ${Math.round(verification.observed)} ${verification.metric.replaceAll('_', ' ')}. This quest needs ${verification.required}.`,
          );
          return;
        }
        if (verification.status === 'unverifiable') {
          setVerificationNote(
            verification.reason === 'disabled'
              ? 'Health data is off; completion uses your self-report.'
              : 'Health data is unavailable; completion uses your self-report.',
          );
        }
      }
      const result = completeQuest(db, detail.id);
      if (result.ok) {
        if (result.wasBoss) {
          haptics.bigMoment();
          sound.bigMoment();
        } else {
          haptics.questComplete();
          sound.questComplete();
        }
        setJustFinished(result.line);
        reload();
        syncTimerNotifications();
      }
    } finally {
      setCheckingHealth(false);
    }
  };

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/today');
  };

  const isBoss = detail?.isBoss ?? false;
  const caption = detail
    ? detail.dungeonName
      ? `${detail.dungeonName} · ${detail.isBoss ? 'Boss' : detail.kind === 'setup' ? 'Setup' : `Floor ${(detail.floorIndex ?? 0) + 1}`}`
      : 'The day'
    : null;

  const primaryLabel = checkingHealth
    ? 'Checking…'
    : state === 'completed'
      ? 'Done'
      : running
        ? 'Done'
        : state === 'expired'
          ? 'Closed'
          : 'Start';
  const primaryDisabled =
    checkingHealth || state === 'completed' || state === 'expired' || state === 'declined';
  const onPrimary = running ? onDone : onStart;

  return (
    <Background glow={isBoss ? 0.12 : 0.08} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={back}
            hitSlop={12}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <CaretLeft size={26} color={colors.text1} />
          </Pressable>
          {caption ? (
            <Text variant="caption" tone="quiet" style={styles.caption} numberOfLines={1}>
              {caption}
            </Text>
          ) : (
            <View />
          )}
          <View style={styles.backSpacer} />
        </View>

        {!loaded || !detail ? (
          <View style={styles.center}>
            <Text variant="body" tone="quiet">
              {loaded ? 'This quest is gone.' : ' '}
            </Text>
          </View>
        ) : (
          <>
            {/* Hero */}
            <View style={styles.hero}>
              {running ? (
                <View pointerEvents="none" style={styles.coreBehind}>
                  <Core
                    state={isBoss ? 'boss' : 'quest'}
                    rank={rank as Rank}
                    fill={fraction ?? 0}
                    size={240}
                    active={screenActive}
                    accessibilityLabel={`Quest in progress${remaining != null ? `, ${Math.max(0, Math.ceil(remaining / 60_000))} minutes left` : ''}`}
                  />
                </View>
              ) : null}
              <Text
                variant="displayM"
                tone="primary"
                style={styles.title}
                numberOfLines={2}
                accessibilityRole="header"
              >
                {detail.title}
              </Text>
              <Numeral
                value={detail.targetValue}
                unit={detail.targetUnit}
                size="xl"
                align="center"
              />
              {running && remaining != null ? (
                <Text
                  variant="displayM"
                  tone={remaining <= 60_000 ? 'ember' : 'primary'}
                  style={styles.timer}
                  accessibilityLiveRegion="polite"
                >
                  {formatClock(remaining)}
                </Text>
              ) : null}
              {state === 'completed' ? (
                <View style={styles.resultRow}>
                  <CheckCircle size={22} color={colors.sage} weight="fill" />
                  <Text variant="body" tone="secondary" style={styles.resultText}>
                    {storedReply?.late ? 'Done, late.' : 'Done.'}
                  </Text>
                </View>
              ) : null}
              {state === 'expired' ? (
                <View style={styles.resultRow}>
                  <XCircle size={22} color={colors.text3} weight="fill" />
                  <Text variant="body" tone="secondary">
                    Time ran out.
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Cue + chips */}
            <View style={styles.meta}>
              {detail.cue ? (
                <Text variant="body" tone="secondary" style={styles.cue}>
                  {detail.cue}
                </Text>
              ) : null}
              <View style={styles.chips}>
                {stakePreview && stakePreview.amount > 0 ? (
                  <Chip
                    variant="stakes"
                    label={`−${stakePreview.amount} ${stakePreview.kind === 'streak' ? 'streak days' : stakePreview.kind}`}
                  />
                ) : null}
                {reward ? <Chip variant="reward" label={`+${reward.xp} xp`} /> : null}
              </View>
              {verificationNote ? (
                <Text variant="caption" tone="secondary" style={styles.reply}>
                  {verificationNote}
                </Text>
              ) : null}
              {replyLine ? (
                <Text variant="body" tone="primary" style={styles.reply}>
                  {replyLine}
                </Text>
              ) : null}
              {showTwoMin && detail.twoMinVersion ? (
                <Text variant="body" tone="secondary" style={styles.twoMin}>
                  {detail.twoMinVersion}
                </Text>
              ) : null}
            </View>

            {/* Actions */}
            <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>
              <Button
                label={primaryLabel}
                variant={isBoss ? 'system' : 'primary'}
                disabled={primaryDisabled}
                onPress={onPrimary}
              />
              {detail.twoMinVersion && state !== 'completed' && state !== 'expired' ? (
                <Button
                  label={showTwoMin ? 'Hide the two-minute version' : 'Two-minute version'}
                  variant="quiet"
                  onPress={() => setShowTwoMin((v) => !v)}
                />
              ) : null}
            </View>
          </>
        )}
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xs,
    minHeight: 48,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  backSpacer: {
    width: 44,
  },
  caption: {
    flex: 1,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  coreBehind: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.85,
  },
  title: {
    textAlign: 'center',
    zIndex: 1,
  },
  timer: {
    fontVariant: ['tabular-nums'],
    marginTop: spacing.xs,
    zIndex: 1,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    zIndex: 1,
  },
  resultText: {
    marginLeft: spacing.xs,
  },
  meta: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
    minHeight: 120,
  },
  cue: {
    textAlign: 'center',
  },
  chips: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  reply: {
    textAlign: 'center',
  },
  twoMin: {
    textAlign: 'center',
  },
  actions: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
});
