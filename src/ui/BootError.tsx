/**
 * Boot failure surface (T5.1, T11.5).
 *
 * Ordinary startup failures offer a retry. A damaged SQLite file explains
 * what happened and offers a guided backup-then-reset flow: confirm, keep a
 * copy of the damaged files, clear the database, and reopen fresh.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { DatabaseCorruptionError, isDatabaseCorruptionError } from '@/data/db/integrity';
import { DatabaseRecoveryError } from '@/services/dbRecovery';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { Core } from '@/ui/core/Core';

export interface BootErrorProps {
  error: unknown;
  onRetry: () => void;
  /** Back up and remove corrupt DB files, then reboot. Omit to hide recovery. */
  onRecoverCorrupt?: () => Promise<void>;
}

type Phase = 'notice' | 'confirm' | 'recovering' | 'failed';

function recoveryFailureCopy(error: unknown): string {
  if (error instanceof DatabaseRecoveryError) return error.message;
  if (error instanceof DatabaseCorruptionError) {
    return 'The database could not be reset. Try again.';
  }
  return 'The reset could not finish. Try again.';
}

export function BootError({ error, onRetry, onRecoverCorrupt }: BootErrorProps) {
  const corrupt = isDatabaseCorruptionError(error) && onRecoverCorrupt != null;
  const [phase, setPhase] = useState<Phase>('notice');
  const [failure, setFailure] = useState<string | null>(null);

  const runRecovery = async () => {
    if (!onRecoverCorrupt || phase === 'recovering') return;
    setPhase('recovering');
    setFailure(null);
    try {
      await onRecoverCorrupt();
    } catch (err) {
      setFailure(recoveryFailureCopy(err));
      setPhase('failed');
    }
  };

  if (!corrupt) {
    return (
      <View style={styles.wrap}>
        <Core state="resting" size={120} />
        <Text variant="displayM" tone="primary" style={styles.title}>
          Start-up failed.
        </Text>
        <Text variant="body" tone="secondary" style={styles.body}>
          Try again. If it keeps failing, close and reopen the app.
        </Text>
        <Button label="Try again" onPress={onRetry} style={styles.action} />
      </View>
    );
  }

  if (phase === 'confirm') {
    return (
      <View style={styles.wrap}>
        <Core state="resting" size={120} />
        <Text variant="displayM" tone="primary" style={styles.title}>
          Back up and reset?
        </Text>
        <Text variant="body" tone="secondary" style={styles.body}>
          A copy of the damaged files stays on this device. Progress, plans and settings are
          cleared.
        </Text>
        <View style={styles.actions}>
          <Button label="Back up and reset" onPress={() => void runRecovery()} />
          <Button label="Cancel" variant="secondary" onPress={() => setPhase('notice')} />
        </View>
      </View>
    );
  }

  if (phase === 'recovering') {
    return (
      <View style={styles.wrap}>
        <Core state="resting" size={120} />
        <Text variant="displayM" tone="primary" style={styles.title}>
          Backing up and resetting.
        </Text>
        <Text variant="body" tone="secondary" style={styles.body}>
          Keeping a copy of the damaged files before starting fresh.
        </Text>
      </View>
    );
  }

  if (phase === 'failed') {
    return (
      <View style={styles.wrap}>
        <Core state="resting" size={120} />
        <Text variant="displayM" tone="primary" style={styles.title}>
          Reset failed.
        </Text>
        <Text variant="body" tone="secondary" style={styles.body}>
          {failure ?? 'The reset could not finish. Try again.'}
        </Text>
        <View style={styles.actions}>
          <Button label="Try again" onPress={() => void runRecovery()} />
          <Button label="Back" variant="secondary" onPress={() => setPhase('notice')} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Core state="resting" size={120} />
      <Text variant="displayM" tone="primary" style={styles.title}>
        The database is damaged.
      </Text>
      <Text variant="body" tone="secondary" style={styles.body}>
        Progress, plans and settings cannot be read. You can back up the damaged files, then start
        fresh.
      </Text>
      <View style={styles.actions}>
        <Button label="Back up and reset" onPress={() => setPhase('confirm')} />
        <Button label="Try again" variant="secondary" onPress={onRetry} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: colors.space,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  title: {
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  body: {
    textAlign: 'center',
  },
  action: {
    marginTop: spacing.md,
    minWidth: 160,
  },
  actions: {
    marginTop: spacing.md,
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
});
