/**
 * Letter — the user's standing note to their future self. Saving archives
 * the exact text as a dated version via the profile service.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/spacing';
import { createExpoMemoryFs } from '@/services/memoryFs';
import { readLetter, writeLetter } from '@/services/profile';
import { logger } from '@/services/logger';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Notice } from '@/ui/Notice';
import { Group, Note, SettingsScreen } from '@/features/settings/SettingsKit';

export default function LetterScreen() {
  const fs = useMemo(() => createExpoMemoryFs(), []);
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readLetter(fs)
      .then((value) => {
        if (!cancelled) setText(value);
      })
      .catch(() => {
        if (!cancelled) setText('');
      });
    return () => {
      cancelled = true;
    };
  }, [fs]);

  const onSave = async () => {
    if (text === null || saving) return;
    setSaving(true);
    try {
      await writeLetter(fs, text);
      setNotice('Saved. The exact text was archived as a dated version.');
    } catch (error) {
      logger.warn('letter', 'save failed', { error: String(error) });
      setNotice('Could not save the letter. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsScreen title="Letter">
      <Notice message={notice} onDone={() => setNotice(null)} />
      <View style={styles.body}>
        {text === null ? null : (
          <Input variant="letter" label="Dear future me" value={text} onChangeText={setText} />
        )}
      </View>
      <Group>
        <Button
          label={saving ? 'Saving…' : 'Save'}
          onPress={onSave}
          disabled={text === null || saving}
        />
        <Note>
          Saving archives this exact text as a dated version. The current letter is the one the
          System reads.
        </Note>
      </Group>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.base,
  },
});
