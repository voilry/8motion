/**
 * Platform adapters for the Phase 6 permission scenes.
 *
 * Notifications are backed by expo-notifications. Usage access, battery
 * optimisation and Health Connect are special Android access paths whose
 * reliable check/grant APIs land with the native bridge in Phase 8; until
 * then they route the user to the right system screen but never claim access
 * they cannot verify.
 */
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking } from 'react-native';

import type { PermissionAdapter } from './permissions';

type NotificationStatus = { status?: string; granted?: boolean };
const mapNotificationStatus = (
  status: NotificationStatus,
): 'granted' | 'denied' | 'unavailable' | 'unknown' => {
  if (status.granted || status.status === 'granted') return 'granted';
  if (status.status === 'denied') return 'denied';
  if (status.status === 'undetermined' || status.status === 'unknown') return 'unknown';
  return 'unavailable';
};

async function loadNotifications() {
  try {
    return await import('expo-notifications');
  } catch {
    return null;
  }
}

export const notificationAdapter: PermissionAdapter = {
  async getStatus() {
    const Notifications = await loadNotifications();
    if (!Notifications) return 'unavailable';
    try {
      return mapNotificationStatus(await Notifications.getPermissionsAsync());
    } catch {
      return 'unavailable';
    }
  },
  async request() {
    const Notifications = await loadNotifications();
    if (!Notifications) return 'unavailable';
    try {
      return mapNotificationStatus(await Notifications.requestPermissionsAsync());
    } catch {
      return 'unavailable';
    }
  },
  async openSettings() {
    await Linking.openSettings();
  },
};

export const usageAccessAdapter: PermissionAdapter = {
  async getStatus() {
    // Requires the Kotlin QUERY_USAGE_STATS path planned for Phase 8.
    return 'unavailable';
  },
  async openSettings() {
    await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.USAGE_ACCESS_SETTINGS);
  },
};

export const batteryAdapter: PermissionAdapter = {
  async getStatus() {
    // Requires PackageManager.isIgnoringBatteryOptimizations() in Phase 8.
    return 'unavailable';
  },
  async openSettings() {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS,
    );
  },
};

export const healthAdapter: PermissionAdapter = {
  async getStatus() {
    // Health Connect permission checks arrive with the Phase 8 bridge.
    return 'unavailable';
  },
};
