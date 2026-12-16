/**
 * Schedule — plan length, the daily times, quiet hours and auto-run.
 * All persist through writeSchedule, which validates and keeps the
 * progress row's plan length in sync.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { getDatabase } from '@/data/db/singleton';
import { readSchedule, writeSchedule, type ScheduleSettings } from '@/services/appSettings';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Notice } from '@/ui/Notice';
import { Text } from '@/ui/Text';
import { Segmented } from '@/ui/Switch';
import { Group, Note, SettingsScreen, ToggleRow } from '@/features/settings/SettingsKit';

export default function ScheduleScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const [schedule, setSchedule] = useState<ScheduleSettings>(() => readSchedule(db));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const patch = (part: Partial<ScheduleSettings>) => {
    setSchedule((current) => ({ ...current, ...part }));
    setError(null);
  };

  const onSave = () => {
    setSaving(true);
    setError(null);
    try {
      const saved = writeSchedule(db, schedule);
      setSchedule(saved);
      setNotice('Saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the schedule.');
    } finally {
      setSaving(false);
    }
  };

  const boundary = schedule.dayBoundaryHour;

  return (
    <SettingsScreen title="Schedule">
      <Notice message={notice} onDone={() => setNotice(null)} />

      <Group label="Plan" bare>
        <View style={styles.planRow}>
          <Text variant="body" tone="primary">
            Plan length
          </Text>
          <Segmented
            options={[
              { value: '1', label: '1 day' },
              { value: '2', label: '2 days' },
            ]}
            value={String(schedule.planLengthDays)}
            onChange={(value) => patch({ planLengthDays: value === '2' ? 2 : 1 })}
            accessibilityLabel="Plan length"
          />
        </View>
      </Group>

      <Group label="Times" bare>
        <Input
          label="Complete day time"
          value={schedule.completeDayTime}
          onChangeText={(text) => patch({ completeDayTime: text.trim() })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={5}
          keyboardType="numbers-and-punctuation"
        />
        <Input
          label="Morning reveal"
          value={schedule.morningRevealTime}
          onChangeText={(text) => patch({ morningRevealTime: text.trim() })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={5}
          keyboardType="numbers-and-punctuation"
        />
        <View style={styles.boundaryRow}>
          <View style={styles.boundaryText}>
            <Text variant="body" tone="primary">
              Day starts at
            </Text>
            <Text variant="caption" tone="quiet">
              Hours after midnight the day rolls over.
            </Text>
          </View>
          <View style={styles.stepper}>
            <StepButton
              label="−"
              accessibilityLabel="Earlier hour"
              onPress={() => patch({ dayBoundaryHour: Math.max(0, boundary - 1) })}
            />
            <Text variant="title" tone="primary" style={styles.boundaryValue}>
              {String(boundary).padStart(2, '0')}:00
            </Text>
            <StepButton
              label="+"
              accessibilityLabel="Later hour"
              onPress={() => patch({ dayBoundaryHour: Math.min(23, boundary + 1) })}
            />
          </View>
        </View>
      </Group>

      <Group label="Quiet hours" bare>
        <Input
          label="From"
          value={schedule.quietHours.start}
          onChangeText={(text) =>
            patch({ quietHours: { ...schedule.quietHours, start: text.trim() } })
          }
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={5}
          keyboardType="numbers-and-punctuation"
        />
        <Input
          label="To"
          value={schedule.quietHours.end}
          onChangeText={(text) =>
            patch({ quietHours: { ...schedule.quietHours, end: text.trim() } })
          }
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={5}
          keyboardType="numbers-and-punctuation"
        />
        <Note>The System stays quiet between these times.</Note>
      </Group>

      <Group label="Auto-run">
        <ToggleRow
          label="Close the day automatically"
          caption="Best effort at the complete day time. The app may be killed in the background; Complete day always works."
          value={schedule.autoRun}
          onValueChange={(value) => patch({ autoRun: value })}
        />
      </Group>

      {error ? (
        <Text variant="body" tone="clay" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Group>
        <Button label={saving ? 'Saving…' : 'Save'} onPress={onSave} disabled={saving} />
      </Group>
    </SettingsScreen>
  );
}

function StepButton({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}
      hitSlop={4}
    >
      <Text variant="title" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    minHeight: 56,
  },
  boundaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    minHeight: 56,
    paddingVertical: spacing.sm,
  },
  boundaryText: {
    flex: 1,
    gap: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  boundaryValue: {
    minWidth: 64,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPressed: {
    backgroundColor: colors.surface3,
  },
  error: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.base,
  },
});
