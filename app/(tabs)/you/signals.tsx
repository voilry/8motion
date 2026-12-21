/**
 * Shared signals and Android system access. Every status is queried from the
 * OS/native bridge and refreshed on focus/resume; no stored "granted" claim is
 * treated as proof. Signal collectors remain off unless explicitly enabled.
 */
import React, { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { getDatabase } from '@/data/db/singleton';
import { Group, Note, Row, SettingsScreen, ToggleRow } from '@/features/settings/SettingsKit';
import {
  SETTING_HEALTH_SIGNALS,
  SETTING_NOTIFICATIONS,
  SETTING_USAGE_SIGNALS,
  setBoolSetting,
  useBoolSetting,
} from '@/features/settings/boolSetting';
import { getWatchBridge, syncSystemEyes } from '@/services/nativeWatch';
import {
  healthPermissionStatus,
  openHealthSettings,
  requestHealthPermissions,
} from '@/services/healthConnect';
import {
  openPermissionSettings,
  readPermissions,
  type PermissionState,
} from '@/services/permissions';
import { notificationAdapter } from '@/services/permissionAdapters';
import {
  reconcileNotifications,
  recheckNotificationPermission,
  requestNotificationPermission,
  setupNotificationChannels,
} from '@/services/notifications';

const OVERLAY_SETTING = 'overlay_interrupts';

type AccessState = 'granted' | 'denied' | 'unavailable';
interface SystemState {
  native: boolean;
  usage: AccessState;
  battery: boolean | null;
  fullScreen: boolean | null;
  overlay: boolean | null;
  exactAlarm: boolean | null;
  health: PermissionState;
  notifications: PermissionState;
}

const INITIAL: SystemState = {
  native: false,
  usage: 'unavailable',
  battery: null,
  fullScreen: null,
  overlay: null,
  exactAlarm: null,
  health: 'unknown',
  notifications: 'unknown',
};

export default function SignalsScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const usage = useBoolSetting(SETTING_USAGE_SIGNALS, false);
  const health = useBoolSetting(SETTING_HEALTH_SIGNALS, false);
  const notifications = useBoolSetting(SETTING_NOTIFICATIONS, true);
  const overlayOptIn = useBoolSetting(OVERLAY_SETTING, false);
  const [system, setSystem] = useState<SystemState>(INITIAL);

  const refresh = useCallback(async () => {
    const bridge = getWatchBridge();
    const native = bridge.getModuleVersion() > 0;
    const storedNotifications = readPermissions(db).notifications;
    const notificationsAccess =
      storedNotifications === 'skipped'
        ? 'skipped'
        : await recheckNotificationPermission(db).catch(() => 'unavailable' as const);
    const [usageAccess, battery, fullScreen, overlay, exactAlarm, healthAccess] = await Promise.all([
      native ? bridge.hasUsageAccess().catch(() => false) : Promise.resolve(false),
      native ? bridge.isIgnoringBatteryOptimizations().catch(() => null) : Promise.resolve(null),
      native ? bridge.canUseFullScreenIntent().catch(() => null) : Promise.resolve(null),
      native ? bridge.canDrawOverlays().catch(() => null) : Promise.resolve(null),
      native ? bridge.canScheduleExactAlarms().catch(() => null) : Promise.resolve(null),
      healthPermissionStatus().catch(() => 'unavailable' as const),
    ]);
    setSystem({
      native,
      usage: !native ? 'unavailable' : usageAccess ? 'granted' : 'denied',
      battery,
      fullScreen,
      overlay,
      exactAlarm,
      health: healthAccess,
      notifications: notificationsAccess,
    });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
      });
      return () => subscription.remove();
    }, [refresh]),
  );

  const sync = () => void syncSystemEyes(db).catch(() => undefined).then(refresh);
  const setSignal = (key: string, value: boolean) => {
    setBoolSetting(db, key, value);
    sync();
  };
  const setNotifications = (value: boolean) => {
    if (!value) {
      setBoolSetting(db, SETTING_NOTIFICATIONS, false);
      void reconcileNotifications(db).catch(() => undefined);
      return;
    }
    void (async () => {
      const state = await requestNotificationPermission(db).catch(() => 'unavailable' as const);
      if (state !== 'granted') {
        setBoolSetting(db, SETTING_NOTIFICATIONS, false);
        await refresh();
        void reconcileNotifications(db).catch(() => undefined);
        return;
      }
      await setupNotificationChannels().catch(() => false);
      setBoolSetting(db, SETTING_NOTIFICATIONS, true);
      await refresh();
      void reconcileNotifications(db).catch(() => undefined);
    })();
  };
  const askNotifications = () => {
    if (system.notifications === 'granted') {
      open(() => void openPermissionSettings(notificationAdapter));
      return;
    }
    void requestNotificationPermission(db)
      .catch(() => 'unavailable' as const)
      .then(async (state) => {
        setBoolSetting(db, SETTING_NOTIFICATIONS, state === 'granted');
        await refresh();
        void reconcileNotifications(db).catch(() => undefined);
      });
  };
  const open = (action: () => void) => {
    try {
      action();
    } catch {
      // Some OEMs do not implement the requested screen; native falls back.
    }
  };

  return (
    <SettingsScreen title="Shared signals">
      <Group label="Signals">
        <ToggleRow
          label="Usage"
          caption="Category minutes for planning and watcher rules. Never app or package names."
          value={usage}
          onValueChange={(value) => setSignal(SETTING_USAGE_SIGNALS, value)}
        />
        <ToggleRow
          label="Health"
          caption="Steps, sleep and workout summaries for planning and quest verification."
          value={health}
          onValueChange={(value) => setSignal(SETTING_HEALTH_SIGNALS, value)}
        />
        <ToggleRow
          label="Notifications"
          caption="Reminders, morning reveals and interrupt delivery."
          value={notifications}
          onValueChange={setNotifications}
        />
      </Group>

      <Group label="System access">
        <Row
          label="Voice · notifications"
          value={accessLabel(system.notifications)}
          onPress={askNotifications}
        />
        <Row
          label="Sight · usage access"
          value={accessLabel(system.usage)}
          onPress={() => open(() => getWatchBridge().openUsageAccessSettings())}
        />
        <Row
          label="Body · Health Connect"
          value={accessLabel(system.health)}
          onPress={() =>
            system.health === 'granted'
              ? open(() => openHealthSettings())
              : void requestHealthPermissions()
                  .catch(() => 'unavailable' as const)
                  .then(refresh)
          }
        />
        <Row
          label="Awake · battery exemption"
          value={boolLabel(system.battery, 'Exempt', 'Not exempt')}
          onPress={() => open(() => getWatchBridge().openBatteryOptimizationSettings())}
        />
        <Row
          label="Exact alarms"
          value={boolLabel(system.exactAlarm, 'Allowed', 'Not allowed')}
          onPress={() => open(() => getWatchBridge().openExactAlarmSettings())}
        />
        <Row
          label="Background start"
          value={system.native ? 'Open guidance' : 'Unavailable'}
          onPress={() => open(() => getWatchBridge().openAutoStartSettings())}
        />
      </Group>

      <Group label="Interrupt delivery">
        <Row
          label="Full-screen intent"
          value={boolLabel(system.fullScreen, 'Allowed', 'Not allowed')}
          onPress={() => open(() => getWatchBridge().openFullScreenIntentSettings())}
        />
        <ToggleRow
          label="Overlay takeover"
          caption="Opt in to the native takeover above other apps. Off uses notification delivery."
          value={overlayOptIn}
          disabled={!system.native}
          onValueChange={(value) => {
            setBoolSetting(db, OVERLAY_SETTING, value);
            getWatchBridge().setOverlayEnabled(value);
          }}
        />
        <Row
          label="Display over other apps"
          value={boolLabel(system.overlay, 'Allowed', 'Not allowed')}
          onPress={() => open(() => getWatchBridge().openOverlaySettings())}
        />
      </Group>

      <Note>
        Off by default. Usage and health are read only while their signal is on. The planner receives
        category totals and daily health summaries, never raw activity or app/package names. Exact
        timing is optional; ordinary reminders stay approximate.
      </Note>
    </SettingsScreen>
  );
}

function accessLabel(state: PermissionState): string {
  if (state === 'granted') return 'Granted';
  if (state === 'denied') return 'Not granted';
  if (state === 'skipped') return 'Skipped';
  if (state === 'unknown') return 'Checking';
  return 'Unavailable';
}

function boolLabel(value: boolean | null, yes: string, no: string): string {
  return value == null ? 'Unavailable' : value ? yes : no;
}
