/**
 * Mode — how hard the System pushes. Raising is instant; Hard and No Mercy
 * lock for 7 days once raised into. Lock-in is enforced by the service;
 * this screen shows the lock plainly and reports refusals honestly.
 */
import React, { useState } from 'react';

import { format } from 'date-fns';

import { getDatabase } from '@/data/db/singleton';
import { changeMode } from '@/services/appSettings';
import { useProgressStore } from '@/state/progressStore';
import type { Mode } from '@/engine/types';
import { Notice } from '@/ui/Notice';
import { Group, Note, SelectRow, SettingsScreen } from '@/features/settings/SettingsKit';

const OPTIONS: { mode: Mode; label: string; description: string }[] = [
  { mode: 'standard', label: 'Standard', description: 'Missed days cost the day, and the streak.' },
  {
    mode: 'hard',
    label: 'Hard',
    description: 'Misses cost about a tenth of banked XP and gold each day, capped weekly.',
  },
  {
    mode: 'no_mercy',
    label: 'No mercy',
    description: 'Misses cost about a fifth per day. Enough can drop one rank.',
  },
];

export default function ModeScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const mode = useProgressStore((s) => s.mode);
  const lockedUntil = useProgressStore((s) => s.modeLockedUntil);
  const setProgress = useProgressStore((s) => s.setProgress);
  const [notice, setNotice] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const locked = lockedUntil != null && lockedUntil > now;
  const lockDate = lockedUntil != null ? format(new Date(lockedUntil), 'MMM d, yyyy') : null;

  const pick = (desired: Mode) => {
    if (desired === mode) return;
    const result = changeMode(db, desired);
    if (result.ok) {
      setProgress(result.progress);
      setNotice(null);
      return;
    }
    const until = format(new Date(result.lockedUntil), 'MMM d, yyyy');
    setNotice(`Locked until ${until}. Lowering takes 7 days from the switch.`);
  };

  return (
    <SettingsScreen title="Mode">
      <Notice message={notice} onDone={() => setNotice(null)} tone="clay" />
      {locked && lockDate ? (
        <Group>
          <Note>
            Locked until {lockDate}. Hard and No mercy cannot be lowered for 7 days after you raise
            into them. Raising is always allowed.
          </Note>
        </Group>
      ) : null}
      <Group label="How hard the System pushes">
        {OPTIONS.map((option) => (
          <SelectRow
            key={option.mode}
            label={option.label}
            description={option.description}
            selected={mode === option.mode}
            onPress={() => pick(option.mode)}
            accessibilityLabel={`${option.label} mode`}
          />
        ))}
      </Group>
      <Note>
        The mode sets the stakes. It never touches safety, and it never changes your tasks
        retroactively.
      </Note>
    </SettingsScreen>
  );
}
