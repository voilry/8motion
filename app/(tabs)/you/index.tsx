/**
 * You (design.md 15.11) — minimal for now: the Core, rank, level, streaks,
 * mode and persona. The full stats/titles/history land in Phase 7.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { useProgressStore } from '@/state/progressStore';
import { xpToNext } from '@/engine/economy/progression';

const MODE_LABEL: Record<string, string> = {
  standard: 'Standard',
  hard: 'Hard',
  no_mercy: 'No mercy',
};

const PERSONA_LABEL: Record<string, string> = {
  default: 'The System',
  sarcastic: 'The System, tilted',
  cute: 'The System, softened',
};

export default function YouScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const level = useProgressStore((s) => s.level);
  const rank = useProgressStore((s) => s.rank);
  const xpIntoLevel = useProgressStore((s) => s.xpIntoLevel);
  const streak = useProgressStore((s) => s.streak);
  const bestStreak = useProgressStore((s) => s.bestStreak);
  const mode = useProgressStore((s) => s.mode);
  const persona = useProgressStore((s) => s.persona);

  const needed = xpToNext(level);

  return (
    <Background glow={0.08} active={false}>
      <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom + 96 }]}>
        <View style={styles.hero}>
          <Core state="idle" rank={rank as Rank} size={150} />
          <View style={styles.levelRow}>
            <Text variant="displayL" tone="primary">
              {level}
            </Text>
          </View>
          <Text variant="body" tone="secondary">
            Rank {rank} · {xpIntoLevel} of {needed} xp
          </Text>
        </View>

        <View style={styles.rows}>
          <FactRow label="Streak" value={`${streak} days`} />
          <FactRow label="Best" value={`${bestStreak} days`} />
          <FactRow label="Mode" value={MODE_LABEL[mode] ?? mode} />
          <FactRow label="Persona" value={PERSONA_LABEL[persona] ?? persona} />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => router.push('/(tabs)/you/settings')}
          style={({ pressed }) => [styles.settingsRow, pressed && styles.settingsRowPressed]}
        >
          <Text variant="body" tone="primary">
            Settings
          </Text>
        </Pressable>
      </View>
    </Background>
  );
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <Text variant="body" tone="primary">
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  hero: {
    alignItems: 'center',
    paddingTop: spacing['2xl'],
    gap: spacing.xs,
  },
  levelRow: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
  rows: {
    marginTop: spacing['2xl'],
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  settingsRow: {
    minHeight: 56,
    marginTop: 'auto',
    marginBottom: spacing.lg,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  settingsRowPressed: {
    backgroundColor: colors.surface3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
  },
});
