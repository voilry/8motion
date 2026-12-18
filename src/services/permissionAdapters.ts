/** Real platform adapters for awakening and settings permission unlocks. */
import { Linking } from 'react-native';

import type { PermissionAdapter } from './permissions';
import { getWatchBridge } from './nativeWatch';
import {
  healthPermissionStatus,
  openHealthSettings,
  requestHealthPermissions,
} from './healthConnect';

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
    const bridge = getWatchBridge();
    if (bridge.getModuleVersion() <= 0) return 'unavailable';
    try {
      return (await bridge.hasUsageAccess()) ? 'granted' : 'denied';
    } catch {
      return 'unavailable';
    }
  },
  async request() {
    try {
      getWatchBridge().openUsageAccessSettings();
      // Special access is granted in Settings; resume recheck observes it.
      return 'denied';
    } catch {
      return 'unavailable';
    }
  },
  async openSettings() {
    getWatchBridge().openUsageAccessSettings();
  },
};

export const batteryAdapter: PermissionAdapter = {
  async getStatus() {
    const bridge = getWatchBridge();
    if (bridge.getModuleVersion() <= 0) return 'unavailable';
    try {
      return (await bridge.isIgnoringBatteryOptimizations()) ? 'granted' : 'denied';
    } catch {
      return 'unavailable';
    }
  },
  async request() {
    try {
      getWatchBridge().openBatteryOptimizationSettings();
      return 'denied';
    } catch {
      return 'unavailable';
    }
  },
  async openSettings() {
    getWatchBridge().openBatteryOptimizationSettings();
  },
};

export const healthAdapter: PermissionAdapter = {
  async getStatus() {
    try {
      return await healthPermissionStatus();
    } catch {
      return 'unavailable';
    }
  },
  async request() {
    try {
      return await requestHealthPermissions();
    } catch {
      return 'unavailable';
    }
  },
  async openSettings() {
    try {
      openHealthSettings();
    } catch {
      // An unavailable provider has no settings screen to open.
    }
  },
};
