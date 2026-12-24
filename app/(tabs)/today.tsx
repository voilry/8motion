/**
 * Today — the dungeon for the day (design.md 15.2, agent.md T5.4).
 *
 * Dungeon name and rank up top, floors stacked in reading order, no
 * connectors. Boss floor last. Sealed quests are never shown. Floor states
 * come straight from the quest machine.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { FloorRow } from '@/ui/FloorRow';
import { useDayBoard } from '@/ui/useDayBoard';
import { useNow } from '@/ui/useNow';
import {
  currentQuest,
  dayIsDone,
  floorStates,
  remainingMs,
  visibleQuests,
} from '@/services/gamePlan';
import { usePlanToday } from '@/ui/usePlanToday';
import { Notice } from '@/ui/Notice';
import { useDayStore } from '@/state/dayStore';
import { useScreenActive } from '@/ui/useScreenActive';

export default function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const { board, loaded, reload } = useDayBoard();
  const { planning, notice, clearNotice, plan } = usePlanToday(reload);
  const dayState = useDayStore((s) => s.state);
  const now = useNow(1000);

  const closed = dayState === 'closed' || dayState === 'auto_closed';
  const visible = board ? visibleQuests(board) : [];
  const states = board ? floorStates(visible) : new Map();
  const current = board ? currentQuest(board) : null;
  const done = board ? dayIsDone(board) : false;

  const primaryLabel = done
    ? 'Close the day'
    : current
      ? current.state === 'in_progress'
        ? 'Resume'
        : 'Begin'
      : null;
  const onPrimary = () => {
    if (done) {
      router.push('/complete-day');
    } else if (current) {
      router.push(`/quest/${current.id}`);
    }
  };

  return (
    <Background glow={0.07} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            {board?.dungeonName ? (
              <>
                <Text variant="displayM" tone="primary" numberOfLines={2}>
                  {board.dungeonName}
                </Text>
                {board.dungeonRank ? (
                  <Text variant="caption" tone="quiet">
                    Rank {board.dungeonRank}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text variant="displayM" tone="primary">
                Today
              </Text>
            )}
          </View>
          {!done && board ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close day"
              onPress={() => router.push('/complete-day')}
              hitSlop={8}
              style={({ pressed }) => [styles.closeDay, pressed && styles.closeDayPressed]}
            >
              <Text variant="label" tone="secondary">
                Close day
              </Text>
            </Pressable>
          ) : null}
        </View>

        {!loaded ? (
          <View style={styles.empty} />
        ) : !board ? (
          <View style={styles.empty}>
            <Text variant="title" tone="primary" style={styles.emptyTitle}>
              Nothing scheduled.
            </Text>
            <Text variant="body" tone="secondary" style={styles.emptyBody}>
              The System has no plan for today yet.
            </Text>
            <Button
              label={planning ? 'Planning…' : 'Plan my day'}
              disabled={planning}
              onPress={() => void plan()}
              style={styles.emptyButton}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 128 }]}
            showsVerticalScrollIndicator={false}
          >
            {visible.map((q) => (
              <FloorRow
                key={q.id}
                quest={q}
                visual={states.get(q.id) ?? 'locked'}
                remainingMs={q.state === 'in_progress' ? remainingMs(q, now) : null}
                onPress={() => router.push(`/quest/${q.id}`)}
              />
            ))}

            {done && !closed ? (
              <Text variant="body" tone="secondary" style={styles.doneNote}>
                No floors remain open. The day is ready to close.
              </Text>
            ) : null}
            {closed ? (
              <Text variant="body" tone="secondary" style={styles.doneNote}>
                The day is closed.
              </Text>
            ) : null}
          </ScrollView>
        )}

        <Notice message={notice} onDone={clearNotice} />
        {!closed && primaryLabel ? (
          <View
            style={[styles.bottom, { paddingBottom: insets.bottom + 96 }]}
            pointerEvents="box-none"
          >
            <Button
              label={primaryLabel}
              variant={done ? 'system' : 'primary'}
              onPress={onPrimary}
            />
          </View>
        ) : null}
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.base,
    gap: spacing.base,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  closeDay: {
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginTop: spacing.xs,
  },
  closeDayPressed: {
    opacity: 0.6,
  },
  list: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptyBody: {
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyButton: {
    alignSelf: 'center',
    minWidth: 180,
  },
  doneNote: {
    textAlign: 'center',
    marginTop: spacing.md,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
  },
});
