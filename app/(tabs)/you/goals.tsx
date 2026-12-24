/**
 * Goals — at most two named goals. The System plans around these.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/spacing';
import { createExpoMemoryFs } from '@/services/memoryFs';
import { readGoals, writeGoals } from '@/services/profile';
import { logger } from '@/services/logger';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Notice } from '@/ui/Notice';
import { Group, Note, SettingsScreen } from '@/features/settings/SettingsKit';

export default function GoalsScreen() {
  const fs = useMemo(() => createExpoMemoryFs(), []);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readGoals(fs)
      .then((goals) => {
        if (cancelled) return;
        setFirst(goals[0] ?? '');
        setSecond(goals[1] ?? '');
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fs]);

  const onSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await writeGoals(fs, [first, second]);
      setFirst(saved[0] ?? '');
      setSecond(saved[1] ?? '');
      setNotice(saved.length === 0 ? 'Goals cleared.' : 'Saved.');
    } catch (error) {
      logger.warn('goals', 'save failed', { error: String(error) });
      setNotice('Could not save goals. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsScreen title="Goals">
      <Notice message={notice} onDone={() => setNotice(null)} />
      <View style={styles.body}>
        <Input
          label="Goal one"
          value={first}
          onChangeText={setFirst}
          editable={loaded}
          maxLength={160}
          autoCapitalize="sentences"
        />
        <Input
          label="Goal two"
          value={second}
          onChangeText={setSecond}
          editable={loaded}
          maxLength={160}
          autoCapitalize="sentences"
        />
      </View>
      <Group>
        <Button label={saving ? 'Saving…' : 'Save'} onPress={onSave} disabled={!loaded || saving} />
        <Note>Two goals, at most. The System aims the plan at these.</Note>
      </Group>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.lg,
    gap: spacing.base,
    marginBottom: spacing.base,
  },
});
