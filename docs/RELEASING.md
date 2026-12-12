# Releasing a build

**Status: stub. The full guide (keystore creation, secrets, verification) lands with T0.10.**

How releases work: GitHub Actions builds the APK (`.github/workflows/build-apk.yml`),
and tags `v*.*.*` trigger `release.yml`, which attaches the APK to a GitHub Release.
No EAS, no local SDK required.

To cut a release you will need:

1. A one-time keystore (created with `keytool`, base64-encoded, stored as GitHub secrets).
2. The four secrets in repo Settings → Secrets and variables → Actions:
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

Losing the keystore means users must uninstall before updating. Back it up somewhere safe.
