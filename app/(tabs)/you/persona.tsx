/**
 * Persona — the voice, never the rules. Applies from the next plan.
 */
import React, { useState } from 'react';

import { getDatabase } from '@/data/db/singleton';
import { changePersona } from '@/services/appSettings';
import { logger } from '@/services/logger';
import { useProgressStore } from '@/state/progressStore';
import type { Persona } from '@/engine/types';
import { Notice } from '@/ui/Notice';
import { Group, Note, SelectRow, SettingsScreen } from '@/features/settings/SettingsKit';

const OPTIONS: { persona: Persona; label: string; description: string }[] = [
  {
    persona: 'default',
    label: 'The System',
    description: 'Cold, exact. Unimpressed, but invested.',
  },
  {
    persona: 'sarcastic',
    label: 'The System, tilted',
    description: 'Dry wit. Roasts the dodge, never you.',
  },
  {
    persona: 'cute',
    label: 'The System, softened',
    description: 'Small and warm. Soft words, real stakes.',
  },
];

export default function PersonaScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const persona = useProgressStore((s) => s.persona);
  const setProgress = useProgressStore((s) => s.setProgress);
  const [notice, setNotice] = useState<string | null>(null);

  const pick = (desired: Persona) => {
    if (desired === persona) return;
    try {
      const progress = changePersona(db, desired);
      setProgress(progress);
      setNotice('Noted. From the next plan.');
    } catch (error) {
      logger.warn('persona', 'change failed', { error: String(error) });
      setNotice('Could not change persona. Try again.');
    }
  };

  return (
    <SettingsScreen title="Persona">
      <Notice message={notice} onDone={() => setNotice(null)} />
      <Group label="How the System sounds">
        {OPTIONS.map((option) => (
          <SelectRow
            key={option.persona}
            label={option.label}
            description={option.description}
            selected={persona === option.persona}
            onPress={() => pick(option.persona)}
            accessibilityLabel={option.label}
          />
        ))}
      </Group>
      <Note>Voice only. The rules, stakes and safety limits never change.</Note>
    </SettingsScreen>
  );
}
