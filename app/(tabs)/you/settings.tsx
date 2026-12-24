/**
 * Settings (design.md 15.14) — a plain grouped list. No icons, no dividers,
 * only settings that exist and matter. Export never includes the AI key.
 */
import React, { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';

import { getDatabase } from '@/data/db/singleton';
import { createExpoMemoryFs } from '@/services/memoryFs';
import { readLetter, readGoals } from '@/services/profile';
import { readSchedule } from '@/services/appSettings';
import { activeOverride, type OverrideState } from '@/services/overrides';
import { readProviderStatus, type AiProviderStatus } from '@/services/providerSettings';
import { createExpoSecureStore } from '@/services/secureStore';
import { exportUserData, exportFilename } from '@/services/dataPortability';
import {
  ExportFileError,
  serializeExport,
  writeAndShareExport,
} from '@/services/exportFile';
import { createExpoExportFileIo } from '@/services/exportFileExpo';
import { logger } from '@/services/logger';
import { useProgressStore } from '@/state/progressStore';
import { Notice } from '@/ui/Notice';
import { Group, Note, Row, SettingsScreen, ToggleRow } from '@/features/settings/SettingsKit';
import {
  SETTING_HAPTICS,
  SETTING_HEALTH_SIGNALS,
  SETTING_NOTIFICATIONS,
  SETTING_SOUND,
  SETTING_USAGE_SIGNALS,
  setBoolSetting,
  useBoolSetting,
} from '@/features/settings/boolSetting';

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

const OVERRIDE_LABEL: Record<string, string> = {
  sick: 'Sick',
  travel: 'Travel',
  exams: 'Exams',
  leave_me_alone: 'Leave me alone',
};

export default function SettingsListScreen() {
  const router = useRouter();
  const db = React.useMemo(() => getDatabase(), []);
  const fs = React.useMemo(() => createExpoMemoryFs(), []);
  const store = React.useMemo(() => createExpoSecureStore(), []);

  const mode = useProgressStore((s) => s.mode);
  const persona = useProgressStore((s) => s.persona);
  const planLengthDays = useProgressStore((s) => s.planLengthDays);

  const sound = useBoolSetting(SETTING_SOUND, false);
  const haptics = useBoolSetting(SETTING_HAPTICS, true);
  const usageSignals = useBoolSetting(SETTING_USAGE_SIGNALS, false);
  const healthSignals = useBoolSetting(SETTING_HEALTH_SIGNALS, false);
  const notifications = useBoolSetting(SETTING_NOTIFICATIONS, true);

  const [letterState, setLetterState] = useState<'loading' | 'none' | 'saved'>('loading');
  const [goalCount, setGoalCount] = useState<number | null>(null);
  const [override, setOverride] = useState<OverrideState | null>(null);
  const [scheduleSummary, setScheduleSummary] = useState<string | null>(null);
  const [provider, setProvider] = useState<AiProviderStatus | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      readLetter(fs)
        .then((text) => {
          if (!cancelled) setLetterState(text.trim().length > 0 ? 'saved' : 'none');
        })
        .catch(() => {
          if (!cancelled) setLetterState('none');
        });
      readGoals(fs)
        .then((goals) => {
          if (!cancelled) setGoalCount(goals.length);
        })
        .catch(() => {
          if (!cancelled) setGoalCount(0);
        });
      try {
        setOverride(activeOverride(db));
        const schedule = readSchedule(db);
        setScheduleSummary(
          `${schedule.planLengthDays === 1 ? '1-day' : '2-day'} plan · ${schedule.completeDayTime}`,
        );
      } catch {
        setOverride(null);
        setScheduleSummary(null);
      }
      readProviderStatus(db, store)
        .then((status) => {
          if (!cancelled) setProvider(status);
        })
        .catch(() => {
          if (!cancelled) setProvider(null);
        });
      return () => {
        cancelled = true;
      };
    }, [db, fs, store]),
  );

  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await exportUserData(db, fs);
      const contents = serializeExport(data);
      const outcome = await writeAndShareExport(contents, exportFilename(), createExpoExportFileIo());
      if (outcome.shared) {
        setNotice('Export shared. This backup is one-way; the AI key is never included.');
      } else {
        setNotice(
          `Sharing is unavailable. Saved as ${outcome.filename}. This backup is one-way.`,
        );
      }
    } catch (error) {
      logger.warn('export', 'export failed', { error: String(error) });
      if (error instanceof ExportFileError) {
        setNotice(
          error.reason === 'storage'
            ? 'Not enough storage to write the export. Free some space and try again.'
            : 'Export did not write a file. Nothing was shared. Try again.',
        );
      } else {
        setNotice('Export did not finish. Nothing was shared. Try again.');
      }
    } finally {
      setExporting(false);
    }
  };

  const providerValue = provider
    ? provider.provider === 'live'
      ? provider.liveReady
        ? 'Live, ready'
        : 'Live, not ready'
      : 'Mock'
    : '…';

  return (
    <SettingsScreen title="Settings">
      <Notice message={notice} onDone={() => setNotice(null)} />

      <Group label="Profile">
        <Row
          label="Letter"
          value={
            letterState === 'loading' ? '…' : letterState === 'saved' ? 'Saved' : 'Not written'
          }
          onPress={() => router.push('/(tabs)/you/letter')}
        />
        <Row
          label="Goals"
          value={goalCount === null ? '…' : goalCount === 0 ? 'None yet' : `${goalCount} of 2`}
          onPress={() => router.push('/(tabs)/you/goals')}
        />
        <Row
          label="Mode"
          value={MODE_LABEL[mode] ?? mode}
          onPress={() => router.push('/(tabs)/you/mode')}
        />
        <Row
          label="Persona"
          value={PERSONA_LABEL[persona] ?? persona}
          onPress={() => router.push('/(tabs)/you/persona')}
        />
      </Group>

      <Group label="Day">
        <Row
          label="Schedule"
          value={scheduleSummary ?? `${planLengthDays === 1 ? '1-day' : '2-day'} plan`}
          onPress={() => router.push('/(tabs)/you/schedule')}
        />
        <Row
          label="Shared signals"
          value={`${[usageSignals, healthSignals, notifications].filter(Boolean).length} of 3 on`}
          onPress={() => router.push('/(tabs)/you/signals')}
        />
        <Row
          label="Override"
          value={override ? (OVERRIDE_LABEL[override.kind] ?? override.kind) : 'None'}
          onPress={() => router.push('/(tabs)/you/overrides')}
        />
      </Group>

      <Group label="System">
        <Row
          label="AI provider"
          value={providerValue}
          onPress={() => router.push('/(tabs)/you/provider')}
        />
        <ToggleRow
          label="Sound"
          caption="Short cues on completes and big moments"
          value={sound}
          onValueChange={(v) => setBoolSetting(db, SETTING_SOUND, v)}
        />
        <ToggleRow
          label="Haptics"
          caption="Vibration on taps, completes and big moments"
          value={haptics}
          onValueChange={(v) => setBoolSetting(db, SETTING_HAPTICS, v)}
        />
      </Group>

      <Group label="Data">
        <Row
          label={exporting ? 'Exporting…' : 'Export data'}
          onPress={exporting ? undefined : onExport}
          disabled={exporting}
        />
        <Note>
          Export is a one-way JSON backup of your tables and memory. The AI key is never included.
        </Note>
        <Row label="Reset progress" destructive onPress={() => router.push('/(tabs)/you/reset')} />
      </Group>
    </SettingsScreen>
  );
}
