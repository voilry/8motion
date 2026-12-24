/**
 * Space (design.md 11, agent.md T5.3).
 *
 * One Core, one System line, one primary action, one optional quiet caption.
 * Everything else is one gesture (swipe up) or one tap (dock) away. Empty
 * states are designed, not left over.
 */
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { Notice } from '@/ui/Notice';
import { Core } from '@/ui/core/Core';
import type { CoreState } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { QuestionHost } from '@/features/questions/QuestionHost';
import { isOverrideActive } from '@/services/overrides';
import { useDayBoard } from '@/ui/useDayBoard';
import { useNow } from '@/ui/useNow';
import { currentQuest, dayIsDone, remainingMs, visibleQuests } from '@/services/gamePlan';
import { usePlanToday } from '@/ui/usePlanToday';
import { useDayStore } from '@/state/dayStore';
import { useSettingsStore } from '@/state/settingsStore';
import { useProgressStore } from '@/state/progressStore';
import { useScreenActive } from '@/ui/useScreenActive';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SpaceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const { board, loaded, dayCount, reload } = useDayBoard();
  const dayState = useDayStore((s) => s.state);
  const today = useDayStore((s) => s.today);
  const overrideRaw = useSettingsStore((s) => s.values.override);
  const overrideActive = today ? isOverrideActive(overrideRaw, today) : false;
  const rank = useProgressStore((s) => s.rank);
  const { planning, notice, clearNotice, plan } = usePlanToday(reload);
  const now = useNow(1000);

  const visible = board ? visibleQuests(board) : [];
  const open = visible.filter(
    (q) =>
      q.state !== 'completed' &&
      q.state !== 'partial' &&
      q.state !== 'expired' &&
      q.state !== 'declined',
  );
  const activeQuest = visible.find((q) => q.state === 'in_progress') ?? null;
  const closed = dayState === 'closed' || dayState === 'auto_closed';
  const done = board !== null && dayIsDone(board);
  const current = board ? currentQuest(board) : null;

  const remainingMin = activeQuest ? remainingMs(activeQuest, now) : null;
  const minutesLeft = remainingMin != null ? Math.max(0, Math.ceil(remainingMin / 60_000)) : null;

  const { line, action, coreState, actionVariant } = useMemo(() => {
    if (closed) {
      return {
        line: 'Day is closed. Rest.',
        action: null,
        coreState: 'resting' as CoreState,
        actionVariant: 'primary' as const,
      };
    }
    if (!loaded) {
      return {
        line: '…',
        action: null,
        coreState: 'idle' as CoreState,
        actionVariant: 'primary' as const,
      };
    }
    if (overrideActive) {
      return {
        line: 'The day is held.',
        action: null,
        coreState: 'resting' as CoreState,
        actionVariant: 'primary' as const,
      };
    }
    if (planning) {
      return {
        line: 'The System is planning.',
        action: null,
        coreState: 'planning' as CoreState,
        actionVariant: 'primary' as const,
      };
    }
    if (!board) {
      return {
        line: 'Nothing is scheduled yet.',
        action: 'plan' as const,
        coreState: 'idle' as CoreState,
        actionVariant: 'primary' as const,
      };
    }
    if (done) {
      return {
        line: 'The day is ready to close.',
        action: 'close' as const,
        coreState: 'dayReady' as CoreState,
        actionVariant: 'system' as const,
      };
    }
    if (activeQuest && minutesLeft != null) {
      return {
        line: minutesLeft <= 1 ? 'One minute left.' : `${minutesLeft} minutes left.`,
        action: 'resume' as const,
        coreState: activeQuest.isBoss ? ('boss' as CoreState) : ('quest' as CoreState),
        actionVariant: 'primary' as const,
      };
    }
    const floors = open.filter((q) => q.kind !== 'setup').length;
    const noun = floors === 1 ? 'floor' : 'floors';
    return {
      line: `${floors} ${noun} today.`,
      action: 'begin' as const,
      coreState: current?.isBoss ? ('boss' as CoreState) : ('idle' as CoreState),
      actionVariant: 'primary' as const,
    };
  }, [
    closed,
    loaded,
    overrideActive,
    planning,
    board,
    done,
    activeQuest,
    minutesLeft,
    open,
    current,
  ]);

  const swipeUp = Gesture.Pan()
    .activeOffsetY(-16)
    .failOffsetX([-40, 40])
    .onEnd((e) => {
      if (e.translationY < -40) router.push('/(tabs)/today');
    });

  const onAction = useCallback(async () => {
    if (action === 'begin') router.push('/(tabs)/today');
    else if (action === 'resume' && activeQuest) router.push(`/quest/${activeQuest.id}`);
    else if (action === 'close') router.push('/complete-day');
    else if (action === 'plan') {
      void plan();
    }
  }, [action, activeQuest, plan, router]);

  const actionLabel =
    action === 'begin'
      ? 'Begin'
      : action === 'resume'
        ? 'Resume'
        : action === 'close'
          ? 'Close the day'
          : action === 'plan'
            ? 'Plan my day'
            : null;

  const coreLabel = closed
    ? 'Resting'
    : planning
      ? 'The System is planning'
      : overrideActive
        ? 'The day is held'
        : !loaded
          ? 'The System'
          : !board
            ? 'No plan yet'
            : done
              ? 'The day is ready to close'
              : activeQuest && minutesLeft != null
                ? `Quest in progress, ${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'} left`
                : `The System, ${open.filter((q) => q.kind !== 'setup').length} floors today`;

  return (
    <Background glow={0.09} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <Text variant="caption" tone="quiet">
            Day {dayCount}
          </Text>
        </View>

        <GestureDetector gesture={swipeUp}>
          <View style={styles.center}>
            <Text variant="displayL" tone="primary" style={styles.line} accessibilityRole="header">
              {line}
            </Text>
            <Core
              state={coreState}
              rank={rank as Rank}
              size={208}
              active={screenActive}
              onPress={() => router.push('/(tabs)/today')}
              accessibilityLabel={coreLabel}
            />
          </View>
        </GestureDetector>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 96 }]}>
          {actionLabel ? (
            <Button
              label={actionLabel}
              variant={actionVariant}
              onPress={onAction}
              disabled={planning}
            />
          ) : null}
        </View>

        <Notice message={notice} onDone={clearNotice} />
        <QuestionHost onAnswered={reload} />
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  line: {
    textAlign: 'center',
  },
  bottom: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 96,
  },
});
