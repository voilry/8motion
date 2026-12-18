/**
 * withSystemEyes — local Expo config plugin for the system-eyes watcher.
 *
 * Adds to the app manifest:
 *   - Permissions: PACKAGE_USAGE_STATS, FOREGROUND_SERVICE(+SPECIAL_USE),
 *     RECEIVE_BOOT_COMPLETED, SYSTEM_ALERT_WINDOW, USE_FULL_SCREEN_INTENT,
 *     REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, WAKE_LOCK, POST_NOTIFICATIONS.
 *   - The watcher <service> with specialUse FGS type + property.
 *   - BootReceiver (BOOT_COMPLETED) and the notification action receiver.
 *   - InterruptActivity (full-screen intent host) with showWhenLocked.
 *   - <queries> for launcher resolution (OEM autostart settings screens).
 *
 * Anything app-store sensitive stays visible for review: no permissions are
 * added silently, and the specialUse subtype is declared verbatim.
 */
const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

const TOOLS_NS = 'http://schemas.android.com/tools';

const PERMISSIONS = [
  'android.permission.PACKAGE_USAGE_STATS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_SLEEP',
  'android.permission.health.READ_EXERCISE',
];

// Permissions Play flags as restricted (protected); keep the tools:ignore so
// manifest merger does not fail the build for PACKAGE_USAGE_STATS.
const RESTRICTED = new Set(['android.permission.PACKAGE_USAGE_STATS']);

function ensureUsesPermission(manifest, name) {
  const usesPermissions = manifest['uses-permission'] ?? (manifest['uses-permission'] = []);
  const existing = usesPermissions.find((p) => p.$?.['android:name'] === name);
  const attrs = { 'android:name': name };
  if (RESTRICTED.has(name)) attrs['tools:ignore'] = 'ProtectedPermissions';
  if (existing) {
    Object.assign(existing.$, attrs);
    return;
  }
  usesPermissions.push({ $: attrs });
}

function ensureApplication(manifest) {
  const application = (manifest.application ??= [{}])[0];
  application.service = application.service ?? [];
  application.receiver = application.receiver ?? [];
  application.activity = application.activity ?? [];
  application.service = application.service.filter(
    (s) => s.$?.['android:name'] !== 'com.eightmotion.systemeyes.WatcherService',
  );
  application.receiver = application.receiver.filter(
    (r) => !['com.eightmotion.systemeyes.BootReceiver', 'com.eightmotion.systemeyes.InterruptActionReceiver'].includes(
      r.$?.['android:name'],
    ),
  );
  application.activity = application.activity.filter(
    (a) => a.$?.['android:name'] !== 'com.eightmotion.systemeyes.InterruptActivity',
  );

  application.service.push({
    $: {
      'android:name': 'com.eightmotion.systemeyes.WatcherService',
      'android:exported': 'false',
      'android:foregroundServiceType': 'specialUse',
      'android:stopWithTask': 'false',
    },
    property: [
      {
        $: {
          'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
          'android:value':
            'Digital-wellbeing watcher: detects user-defined scroll thresholds while the app is closed, under user-granted usage access',
        },
      },
    ],
  });

  application.receiver.push({
    $: {
      'android:name': 'com.eightmotion.systemeyes.BootReceiver',
      'android:exported': 'true',
      'android:permission': 'android.permission.RECEIVE_BOOT_COMPLETED',
    },
    'intent-filter': [
      {
        action: [{ $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } }],
      },
    ],
  });

  // Notification actions (Accept / Decline). Triggered via PendingIntent from
  // this app only, so the receiver stays unexported.
  application.receiver.push({
    $: {
      'android:name': 'com.eightmotion.systemeyes.InterruptActionReceiver',
      'android:exported': 'false',
    },
  });

  // Full-screen interrupt (tier 2).
  application.activity.push({
    $: {
      'android:name': 'com.eightmotion.systemeyes.InterruptActivity',
      'android:exported': 'true',
      'android:excludeFromRecents': 'true',
      'android:noHistory': 'true',
      'android:showWhenLocked': 'true',
      'android:turnScreenOn': 'true',
      'android:launchMode': 'singleInstance',
      'android:theme': '@android:style/Theme.Translucent.NoTitleBar.Fullscreen',
    },
  });

  return application;
}

module.exports = function withSystemEyes(config) {
  // Ensure the tools namespace is declared so tools:ignore merges cleanly.
  const withNs = withAndroidManifest(config, (cfg) => {
    cfg.modResults.manifest.$['xmlns:tools'] = TOOLS_NS;
    return cfg;
  });

  const withManifest = withAndroidManifest(withNs, (cfg) => {
    const manifest = cfg.modResults.manifest;
    for (const permission of PERMISSIONS) ensureUsesPermission(manifest, permission);
    ensureApplication(manifest);

    const queries = (manifest.queries ??= [{}])[0];
    queries.intent = queries.intent ?? [];
    const hasLauncherQuery = queries.intent.some((q) =>
      (q.category ?? []).some((c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER'),
    );
    if (!hasLauncherQuery) {
      queries.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
      });
    }
    return cfg;
  });

  // react-native-health-connect requires this delegate for permission results;
  // its own plugin only adds the rationale intent/activity alias.
  return withMainActivity(withManifest, (cfg) => {
    let source = cfg.modResults.contents;
    const importLine = 'import dev.matinzd.healthconnect.permissions.HealthConnectPermissionDelegate';
    if (!source.includes(importLine)) {
      source = source.includes('import expo.modules.ReactActivityDelegateWrapper')
        ? source.replace(
            'import expo.modules.ReactActivityDelegateWrapper',
            `import expo.modules.ReactActivityDelegateWrapper\n\n${importLine}`,
          )
        : `${importLine}\n${source}`;
    }
    const delegate = 'HealthConnectPermissionDelegate.setPermissionDelegate(this)';
    if (!source.includes(delegate)) {
      const anchors = ['super.onCreate(null)', 'super.onCreate(savedInstanceState)'];
      const anchor = anchors.find((candidate) => source.includes(candidate));
      if (!anchor) throw new Error('withSystemEyes: could not install Health Connect delegate');
      source = source.replace(anchor, `${anchor}\n    ${delegate}`);
    }
    cfg.modResults.contents = source;
    return cfg;
  });
};
