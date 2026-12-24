/**
 * Interrupt takeover (design.md 15.4 / T8.9). Native tiers deep-link here.
 * Accept starts the quest; Decline and expiry are terminal outcomes. Rewards
 * are settled once by day close, never by this route.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
import { useNow } from '@/ui/useNow';
import { getDatabase } from '@/data/db/singleton';
import { loadQuestDetail, type BoardQuest } from '@/services/gamePlan';
import { questReward, questStake } from '@/engine/economy/progression';
import { useProgressStore } from '@/state/progressStore';
import {
  acceptInterrupt,
  declineInterrupt,
  expireInterrupt,
  interruptExpiryMs,
} from '@/services/interruptFlow';
import { syncSystemEyes } from '@/services/nativeWatch';
import { reconcileNotifications } from '@/services/notifications';
import { logger } from '@/services/logger';
import { useScreenActive } from '@/ui/useScreenActive';

export default function InterruptScreen() {
  const { questId } = useLocalSearchParams<{ questId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const db = useMemo(() => getDatabase(), []);
  const [detail, setDetail] = useState<BoardQuest | null>(null);
  const [loaded, setLoaded] = useState(false);
  const streak = useProgressStore((state) => state.streak);
  const rank = useProgressStore((state) => state.rank);
  const now = useNow(1000);

  const reload = useCallback(() => {
    setDetail(questId ? loadQuestDetail(db, questId) : null);
    setLoaded(true);
  }, [db, questId]);

  useFocusEffect(
    useCallback(() => {
      reload();
      haptics.interrupt();
    }, [reload]),
  );

  const close = useCallback(() => router.replace('/(tabs)/today'), [router]);
  const sync = useCallback(() => {
    void syncSystemEyes(db).catch(() => undefined);
    void reconcileNotifications(db).catch((error) => {
      logger.warn('interrupt', 'notification reconciliation failed', { error: String(error) });
    });
  }, [db]);

  useEffect(() => {
    if (!detail || detail.state !== 'offered') return;
    const deadline = interruptExpiryMs(detail.row);
    if (deadline == null || now < deadline) return;
    const timer = setTimeout(() => {
      expireInterrupt(db, detail.id, now);
      sync();
      reload();
    }, 0);
    return () => clearTimeout(timer);
  }, [db, detail, now, reload, sync]);

  const accept = () => {
    if (!detail) return;
    const result = acceptInterrupt(db, detail.id, now);
    if (!result.ok) {
      reload();
      return;
    }
    haptics.accept();
    sync();
    router.replace({ pathname: '/quest/[questId]', params: { questId: detail.id } });
  };

  const decline = () => {
    if (!detail) return;
    declineInterrupt(db, detail.id, now);
    sync();
    close();
  };

  const reward = detail
    ? questReward({
        difficulty: detail.difficulty,
        rewardMultiplier: detail.rewardMultiplier,
        streakDays: streak + 1,
      })
    : null;
  const stakePreview = detail
    ? questStake({
        difficulty: detail.difficulty,
        rewardMultiplier: detail.rewardMultiplier,
        stakes: detail.stakes,
      })
    : null;
  const state = detail?.state;

  return (
    <Background glow={0.14} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View pointerEvents="none" style={styles.core}>
          <Core
            state="quest"
            rank={rank as Rank}
            size={340}
            active={screenActive}
            accessibilityLabel="Interrupt"
          />
        </View>
        {!loaded ? null : !detail ? (
          <View style={styles.center}>
            <Text variant="displayM" tone="primary" style={styles.systemLine}>
              This interrupt has already closed.
            </Text>
            <Button label="Return" onPress={close} />
          </View>
        ) : (
          <>
            <View style={styles.hero}>
              <Text variant="displayL" tone="primary" style={styles.systemLine}>
                The System noticed the scroll.
              </Text>
              <Text variant="bodyL" tone="secondary" style={styles.questTitle}>
                {detail.title}
              </Text>
              <Numeral value={detail.targetValue} unit={detail.targetUnit} size="xl" align="center" />
              <View style={styles.chips}>
                {reward ? <Chip variant="reward" label={`+${reward.xp} xp · +${reward.gold} gold`} /> : null}
                {stakePreview && stakePreview.amount > 0 ? (
                  <Chip
                    variant="stakes"
                    label={`−${stakePreview.amount} ${stakePreview.kind === 'streak' ? 'streak days' : stakePreview.kind}`}
                  />
                ) : null}
              </View>
              {state === 'declined' || state === 'expired' || state === 'completed' ? (
                <Text variant="body" tone="secondary" style={styles.outcome}>
                  {state === 'declined'
                    ? 'Declined. The ledger will remember.'
                    : state === 'expired'
                      ? 'The moment passed.'
                      : 'Completed.'}
                </Text>
              ) : null}
            </View>
            <View style={[styles.actions, { paddingBottom: spacing.lg }]}>
              {state === 'offered' ? (
                <>
                  <Button label="Accept" variant="system" onPress={accept} />
                  <Button label="Decline" variant="secondary" onPress={decline} />
                </>
              ) : state === 'accepted' || state === 'in_progress' ? (
                <Button
                  label="Continue"
                  variant="system"
                  onPress={() =>
                    router.replace({ pathname: '/quest/[questId]', params: { questId: detail.id } })
                  }
                />
              ) : (
                <Button label="Return" variant="secondary" onPress={close} />
              )}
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
    paddingHorizontal: spacing.xl,
  },
  core: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.12,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  systemLine: {
    textAlign: 'center',
    color: colors.text1,
  },
  questTitle: {
    textAlign: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  outcome: {
    textAlign: 'center',
  },
  actions: {
    gap: spacing.sm,
  },
});
