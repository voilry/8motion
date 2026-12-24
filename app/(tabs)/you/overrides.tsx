/**
 * Overrides — sick, travel, exams, leave me alone. While one is active the
 * user keeps the game but not the punishments: no interrupts or questions,
 * missed days don't cut into xp, gold or streak, and the day rests.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { getDatabase } from '@/data/db/singleton';
import {
  OVERRIDE_KINDS,
  activeOverride,
  clearOverride,
  setOverride,
  type OverrideKind,
  type OverrideState,
} from '@/services/overrides';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Notice } from '@/ui/Notice';
import { Text } from '@/ui/Text';
import { Group, Note, SelectRow, SettingsScreen } from '@/features/settings/SettingsKit';
import { syncSystemEyes } from '@/services/nativeWatch';
import { logger } from '@/services/logger';

const KIND_LABEL: Record<OverrideKind, string> = {
  sick: 'Sick',
  travel: 'Travel',
  exams: 'Exams',
  leave_me_alone: 'Leave me alone',
};

const KIND_DETAIL: Record<OverrideKind, string> = {
  sick: 'Rest without cost while you recover.',
  travel: 'Off the grid, no penalties.',
  exams: 'Focus elsewhere. The System waits.',
  leave_me_alone: 'Everything goes quiet until you say otherwise.',
};

export default function OverridesScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const [current, setCurrent] = useState<OverrideState | null>(() => {
    try {
      return activeOverride(db);
    } catch {
      return null;
    }
  });
  const [until, setUntil] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = () => {
    try {
      setCurrent(activeOverride(db));
    } catch {
      setCurrent(null);
    }
  };

  const activate = (kind: OverrideKind) => {
    setError(null);
    try {
      setOverride(db, kind, until.trim() === '' ? null : until.trim());
      void syncSystemEyes(db).catch(() => undefined);
      setNotice(`${KIND_LABEL[kind]} override is on.`);
      refresh();
    } catch (err) {
      logger.warn('overrides', 'set failed', { error: String(err) });
      setError('Could not set the override. Check the date, then try again.');
    }
  };

  const clear = () => {
    clearOverride(db);
    void syncSystemEyes(db).catch(() => undefined);
    setNotice('Override cleared.');
    refresh();
  };

  return (
    <SettingsScreen title="Overrides">
      <Notice message={notice} onDone={() => setNotice(null)} />

      {current ? (
        <Group label="Active now">
          <View style={styles.activeCard}>
            <Text variant="title" tone="primary">
              {KIND_LABEL[current.kind]}
            </Text>
            <Text variant="body" tone="secondary">
              {current.until ? `Until ${current.until}` : 'Until you clear it'}
            </Text>
          </View>
          <View style={styles.effects}>
            <Text variant="body" tone="secondary">
              While it is on:
            </Text>
            <Effect line="No interrupts and no questions" />
            <Effect line="Missed days do not cut xp, gold or your streak" />
            <Effect line="The plan rests; the day shrinks to one small thing" />
          </View>
          <View style={styles.activeAction}>
            <Button label="Clear override" variant="secondary" onPress={clear} />
          </View>
          <Note>Clearing ends the rest state. Quests that already expired stay expired.</Note>
        </Group>
      ) : (
        <Group label="Active now">
          <View style={styles.activeCard}>
            <Text variant="body" tone="secondary">
              No override. The System runs as usual.
            </Text>
          </View>
        </Group>
      )}

      <Group label="Until (optional)" bare>
        <Input
          label="End date"
          value={until}
          onChangeText={(text) => {
            setUntil(text);
            setError(null);
          }}
          placeholder="2026-12-31"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          keyboardType="numbers-and-punctuation"
        />
        <Note>
          Leave empty for open-ended. Dates look like 2026-12-31 and cannot be in the past.
        </Note>
      </Group>

      <Group label="Pick one">
        {OVERRIDE_KINDS.map((kind) => (
          <SelectRow
            key={kind}
            label={KIND_LABEL[kind]}
            description={KIND_DETAIL[kind]}
            selected={current?.kind === kind}
            onPress={() => activate(kind)}
            accessibilityLabel={`Override: ${KIND_LABEL[kind]}`}
          />
        ))}
      </Group>
      {error ? (
        <Text variant="body" tone="clay" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </SettingsScreen>
  );
}

function Effect({ line }: { line: string }) {
  return (
    <View style={styles.effectRow}>
      <View style={styles.effectDot} />
      <Text variant="body" tone="secondary" style={styles.effectText}>
        {line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  activeCard: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
  },
  effects: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
    gap: spacing.xs,
  },
  activeAction: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
  },
  effectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  effectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bone,
  },
  effectText: {
    flex: 1,
  },
  error: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.base,
  },
});
