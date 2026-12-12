/**
 * withReleaseSigning — local Expo config plugin (see agent.md section 17.2).
 *
 * Will (T0.10): edit android/app/build.gradle after generation to add a
 * release signing config that reads ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD,
 * ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD from the environment, used only when
 * all four are present; otherwise the release build keeps the default (debug) signing.
 * Also sets versionName from package.json.
 *
 * T0.5 stub: registers successfully and changes nothing. Without it, assembleRelease
 * signs with the debug key, which is exactly the fallback behavior we want until
 * the secrets exist.
 */
module.exports = function withReleaseSigning(config) {
  return config;
};
