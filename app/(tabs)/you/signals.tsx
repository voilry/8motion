/**
 * Shared signals — what may leave the device. Everything here is off
 * unless turned on, and nothing is wired to hardware yet: these switches
 * store your choice for when signals are read.
 */
import React from 'react';

import { getDatabase } from '@/data/db/singleton';
import { Group, Note, SettingsScreen, ToggleRow } from '@/features/settings/SettingsKit';
import {
  SETTING_HEALTH_SIGNALS,
  SETTING_NOTIFICATIONS,
  SETTING_USAGE_SIGNALS,
  setBoolSetting,
  useBoolSetting,
} from '@/features/settings/boolSetting';

export default function SignalsScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const usage = useBoolSetting(SETTING_USAGE_SIGNALS, false);
  const health = useBoolSetting(SETTING_HEALTH_SIGNALS, false);
  const notifications = useBoolSetting(SETTING_NOTIFICATIONS, true);

  return (
    <SettingsScreen title="Shared signals">
      <Group label="Signals">
        <ToggleRow
          label="Usage"
          caption="A summary of how apps are used, for planning. Never app or package names."
          value={usage}
          onValueChange={(v) => setBoolSetting(db, SETTING_USAGE_SIGNALS, v)}
        />
        <ToggleRow
          label="Health"
          caption="Steps, sleep and workouts, as a summary. Never the raw readings."
          value={health}
          onValueChange={(v) => setBoolSetting(db, SETTING_HEALTH_SIGNALS, v)}
        />
        <ToggleRow
          label="Notifications"
          caption="Reminders and the morning reveal, when they are scheduled."
          value={notifications}
          onValueChange={(v) => setBoolSetting(db, SETTING_NOTIFICATIONS, v)}
        />
      </Group>
      <Note>
        Off by default. Usage and health are never read unless you turn them on, and only a summary
        ever leaves this device — never raw activity and never app or package names. These switches
        store your choice now; nothing is collected until signals are wired up.
      </Note>
    </SettingsScreen>
  );
}
