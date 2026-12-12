/**
 * withSystemEyes — local Expo config plugin for the system-eyes native module.
 *
 * Will (T8.13): add PACKAGE_USAGE_STATS, SYSTEM_ALERT_WINDOW,
 * USE_FULL_SCREEN_INTENT, FOREGROUND_SERVICE(+SPECIAL_USE), REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
 * the <service> and <receiver> declarations, the foreground-service PROPERTY,
 * the <queries> block for launcher intents, and tools:ignore="ProtectedPermissions".
 *
 * T0.5 stub: registers successfully and changes nothing. The module itself
 * (modules/system-eyes) lands in Phase 8.
 */
module.exports = function withSystemEyes(config) {
  return config;
};
