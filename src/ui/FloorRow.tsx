/**
 * FloorRow — one floor of the dungeon on the Today screen (design.md 15.2).
 *
 *   cleared → sage-container + check
 *   current → bone, larger, title + live timer
 *   locked  → surface-1 + lock glyph
 *   expired → surface-1 + cross
 *   boss    → ember-container (boss outranks the plain states unless cleared)
 *
 * No borders anywhere; surface color and spacing do the separation.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Lock, X, CaretRight } from 'phosphor-react-native';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { spacing } from '@/theme/spacing';
import { Text } from './Text';
import { haptics } from './haptics';
import type { BoardQuest, FloorVisualState } from '@/services/gamePlan';

export interface FloorRowProps {
  quest: BoardQuest;
  visual: FloorVisualState;
  /** Ticking remaining ms, when this floor's timer is running. */
  remainingMs?: number | null;
  onPress: () => void;
  testID?: string;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function FloorRow({ quest, visual, remainingMs, onPress, testID }: FloorRowProps) {
  const locked = visual === 'locked';
  const cleared = visual === 'cleared';
  const expired = visual === 'expired';
  const current = visual === 'current';
  const boss = quest.isBoss;

  const container = [
    styles.row,
    boss && !cleared && !expired ? styles.boss : null,
    cleared ? styles.cleared : null,
    current && !boss ? styles.current : null,
    expired || locked ? styles.inert : null,
    current && styles.currentSize,
    boss && styles.bossSize,
  ];

  const titleTone = cleared
    ? 'onSageContainer'
    : current
      ? 'ink'
      : locked || expired
        ? 'quiet'
        : boss
          ? 'onEmberContainer'
          : 'primary';
  const metaTone = cleared ? 'onSageContainer' : current ? 'ink' : 'quiet';

  const metaParts: string[] = [];
  if (boss) metaParts.push('Boss');
  if (quest.kind === 'setup') metaParts.push('Setup');
  metaParts.push(`${quest.effortMin} min`);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: locked }}
      accessibilityLabel={
        locked ? `${quest.title}, locked` : cleared ? `${quest.title}, done` : quest.title
      }
      disabled={locked}
      testID={testID}
      onPress={() => {
        haptics.press();
        onPress();
      }}
      style={({ pressed }) => [container, pressed && !locked && styles.pressed]}
    >
      <View style={styles.glyphSlot}>
        {cleared ? <Check size={26} weight="fill" color={colors.sage} /> : null}
        {current ? (
          <CaretRight size={22} weight="fill" color={boss ? colors.onEmberContainer : colors.ink} />
        ) : null}
        {locked ? <Lock size={22} weight="fill" color={colors.text3} /> : null}
        {expired ? <X size={22} weight="bold" color={colors.text3} /> : null}
      </View>

      <View style={styles.textCol}>
        <Text
          variant={current || boss ? 'title' : 'body'}
          tone={titleTone}
          numberOfLines={2}
          style={cleared || locked || expired ? styles.dimmedText : undefined}
        >
          {quest.title}
        </Text>
        <Text
          variant="caption"
          tone={metaTone}
          style={cleared || locked || expired ? styles.dimmedText : undefined}
        >
          {metaParts.join(' · ')}
        </Text>
      </View>

      {current && remainingMs != null ? (
        <Text variant="label" tone="ink" style={styles.timer}>
          {formatRemaining(remainingMs)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  current: {
    backgroundColor: colors.bone,
  },
  currentSize: {
    paddingVertical: spacing.lg,
  },
  boss: {
    backgroundColor: colors.emberContainer,
  },
  bossSize: {
    paddingVertical: spacing.lg,
  },
  cleared: {
    backgroundColor: colors.sageContainer,
  },
  inert: {
    backgroundColor: colors.surface1,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  glyphSlot: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  dimmedText: {
    opacity: 0.75,
  },
  timer: {
    fontVariant: ['tabular-nums'],
  },
});
