/**
 * Reset progress — the one destructive action. Type the word to arm the
 * button. Wipes plans, quests, stats and memory; keeps AI endpoint
 * settings. Hydrates the stores and routes back to the awakening.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { getDatabase } from '@/data/db/singleton';
import { createExpoMemoryFs } from '@/services/memoryFs';
import { resetProgress, ResetProgressError } from '@/services/dataPortability';
import { logger } from '@/services/logger';
import { hydrateFromDatabase } from '@/state/hydrate';
import { haptics } from '@/ui/haptics';
import { Input } from '@/ui/Input';
import { Text } from '@/ui/Text';
import { Group, Note, SettingsScreen } from '@/features/settings/SettingsKit';

export default function ResetScreen() {
  const router = useRouter();
  const db = React.useMemo(() => getDatabase(), []);
  const fs = React.useMemo(() => createExpoMemoryFs(), []);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const armed = confirmation.trim().toLowerCase() === 'reset';

  const onReset = async () => {
    if (!armed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await resetProgress(db, fs);
      hydrateFromDatabase(db);
      haptics.bigMoment();
      router.replace('/awakening');
    } catch (err) {
      logger.warn('reset', 'reset failed', { error: String(err) });
      if (err instanceof ResetProgressError) {
        setError(
          err.rollbackComplete
            ? 'Reset could not finish. Nothing was changed. Try again.'
            : 'Reset could not finish and some files could not be restored. Restart the app.',
        );
      } else {
        setError('Reset could not finish. Try again.');
      }
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title="Reset progress">
      <Group label="What this deletes">
        <View style={styles.body}>
          <Text variant="body" tone="primary">
            Plans, quests, streaks, xp, ranks, stats and memory. The letter, goals and everything
            the System has learned about you go too.
          </Text>
          <Text variant="body" tone="secondary">
            What stays: the AI endpoint settings. The key stays in the keystore.
          </Text>
        </View>
      </Group>

      <Group label="Confirm" bare>
        <Input
          label="Type the word reset"
          value={confirmation}
          onChangeText={(text) => {
            setConfirmation(text);
            setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        {error ? (
          <Text variant="body" tone="clay">
            {error}
          </Text>
        ) : (
          <Note>This cannot be undone. Export first if you want a copy.</Note>
        )}
      </Group>

      <View style={styles.action}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset all progress"
          accessibilityState={{ disabled: !armed || busy }}
          disabled={!armed || busy}
          onPress={onReset}
          style={({ pressed }) => [
            styles.resetButton,
            (!armed || busy) && styles.resetButtonDisabled,
            pressed && armed && styles.resetButtonPressed,
          ]}
        >
          <Text variant="body" tone="ink">
            {busy ? 'Resetting…' : 'Delete everything'}
          </Text>
        </Pressable>
      </View>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
    gap: spacing.sm,
  },
  action: {
    paddingHorizontal: spacing.lg,
  },
  resetButton: {
    minHeight: 56,
    borderRadius: radii.full,
    backgroundColor: colors.clay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  resetButtonDisabled: {
    opacity: 0.35,
  },
  resetButtonPressed: {
    opacity: 0.85,
  },
});
