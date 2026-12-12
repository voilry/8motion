/**
 * withReleaseSigning — local Expo config plugin (agent.md section 17.2).
 *
 * Rewrites android/app/build.gradle after generation so the release buildType
 * signs with a release keystore taken from the environment, but only when it is
 * configured. Local builds without the environment variables keep the template
 * behavior (debug signing), so development is unaffected.
 *
 * Environment variables (set in CI from GitHub secrets, or a local shell):
 *   ANDROID_KEYSTORE_PATH      absolute path to the .keystore file
 *   ANDROID_KEYSTORE_PASSWORD  keystore password
 *   ANDROID_KEY_ALIAS          key alias
 *   ANDROID_KEY_PASSWORD       key password
 */
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const RELEASE_SIGNING_BLOCK = `    signingConfigs {
        release {
            // Injected by plugins/withReleaseSigning.js. Active only when
            // ANDROID_KEYSTORE_PATH is set; otherwise release builds fall back
            // to debug signing so local builds keep working.
            storeFile System.getenv('ANDROID_KEYSTORE_PATH') ? file(System.getenv('ANDROID_KEYSTORE_PATH')) : null
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
`;

const FALLBACK_EXPR =
  "signingConfig (System.getenv('ANDROID_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug)";

module.exports = function withReleaseSigning(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const gradlePath = path.join(cfg.modRequest.platformProjectRoot, 'app', 'build.gradle');
      let src = fs.readFileSync(gradlePath, 'utf8');
      if (src.includes('ANDROID_KEYSTORE_PATH')) {
        return cfg; // idempotent: already patched
      }

      const signingAnchor = '    signingConfigs {\n';
      if (!src.includes(signingAnchor)) {
        throw new Error('withReleaseSigning: could not find "signingConfigs {" in app/build.gradle');
      }
      src = src.replace(signingAnchor, RELEASE_SIGNING_BLOCK);

      const buildTypesIdx = src.indexOf('buildTypes {');
      const releaseIdx = src.indexOf('release {', buildTypesIdx);
      const debugSign = 'signingConfig signingConfigs.debug';
      const debugSignIdx = src.indexOf(debugSign, releaseIdx);
      if (buildTypesIdx === -1 || releaseIdx === -1 || debugSignIdx === -1) {
        throw new Error('withReleaseSigning: could not locate the release buildType signingConfig');
      }
      src =
        src.slice(0, debugSignIdx) +
        FALLBACK_EXPR +
        src.slice(debugSignIdx + debugSign.length);

      fs.writeFileSync(gradlePath, src);
      return cfg;
    },
  ]);
};
