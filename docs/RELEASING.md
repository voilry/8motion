# Releasing a build

Releases are built by GitHub Actions. No EAS, no local SDK or emulator required.
The APK is signed with a release keystore whose credentials live in GitHub secrets.
Without those secrets the release build falls back to debug signing (it still builds),
which is fine for testing but **not installable as an update over a release-signed install**.

## 1. One-time: create the keystore

On any machine with a JDK:

```bash
keytool -genkeypair -v \
  -keystore 8motion-release.keystore \
  -alias 8motion \
  -keyalg RSA -keysize 4096 -validity 10000
```

Pick a strong password for both the keystore and the key. Store the `.keystore` file
somewhere safe **outside this repository** (a password manager or an encrypted vault).

> **Losing this keystore means users must uninstall the app to receive updates.**
> Android will not install an APK signed with a different key over an existing install.
> Back the file up in at least two places before your first release.

## 2. One-time: add the four GitHub secrets

Base64-encode the keystore:

```bash
base64 -w 0 8motion-release.keystore   # Linux
base64 -i 8motion-release.keystore     # macOS
```

Repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the base64 string from above |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `8motion` (whatever you used above) |
| `ANDROID_KEY_PASSWORD` | the key password |

Never commit the keystore or these values. `.gitignore` covers `*.keystore` / `*.jks`.

## 3. Build an Expo development build (manual)

`.github/workflows/build-dev.yml` is **manual only** (`workflow_dispatch`). It
builds the Expo development build with `expo-dev-client` autolinked from the
generated native project (`expo prebuild` + the debug variant that
`expo run:android` uses). No release keystore or secrets are required.

From the Actions UI (**Build Dev Client → Run workflow**) or:

```bash
gh workflow run build-dev.yml
```

The workflow uploads `android/app/build/outputs/apk/debug/*.apk` as the
`8motion-dev-apk` artifact with 14-day retention. Install that APK on the phone,
then run `npx expo start --dev-client` on a computer on the same network (use
`--tunnel` if needed) to load the JS bundle from Metro. It is a development
client, not a standalone release APK.

## 4. Build a release APK without publishing (manual)

`.github/workflows/build-apk.yml` is **manual only** (`workflow_dispatch`). Pushing
to `main` runs verification in `ci.yml`; it does **not** build an APK.

Start an artifact build from the Actions UI (**Build APK → Run workflow**) or:

```bash
gh workflow run build-apk.yml
```

The workflow runs `expo prebuild`, `:app:assembleRelease`, and uploads the APK as the
`8motion-apk` artifact with 14-day retention. It does not create a GitHub Release.
Without the four keystore secrets it falls back to debug signing; the artifact is only
for testing until the owner adds the secrets (§2). The APK contains native libraries for
`arm64-v8a` only (D-086), so install it on a 64-bit Android device.

## 5. Cut a release

1. **Run the host checks:**

   ```bash
   npm run verify
   npm run simulate
   npx expo-doctor
   CI=1 npx expo prebuild --platform android --no-install --clean
   ```

2. **Complete release APK QA on an Android device** (see `agent.md` T11.8):
   install the release build, confirm it launches, close/reopen, complete the
   onboarding and a full day, exercise Gate/Vault/Shop, check notifications and
   auto-run settings, and confirm R8 has not stripped required native/runtime paths.
   Host checks do not replace device QA.

3. **Confirm version and changelog:** bump `version` in `package.json` if needed and
   update `CHANGELOG.md`. Commit the release state on `main`.

4. **Tag and push:**

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

   `.github/workflows/release.yml` triggers on `v*.*.*` tags, runs `assembleRelease`,
   and publishes a GitHub Release named after the tag with the APK attached and
   auto-generated notes. `ANDROID_VERSION_CODE` is set to the workflow run number,
   so every release build has a greater `versionCode` than the previous one.

5. **If the build fell back to debug signing:** the secrets were not picked up.
   Do not publish a debug-signed APK as a release; add the secrets and re-run the tag
   workflow after fixing them.

## 6. Verify what you shipped

```bash
# signed with the release key?
$ANDROID_HOME/build-tools/<version>/apksigner verify --print-certs app-release.apk
# package and versions
aapt dump badging app-release.apk | head -5
```

Expect the certificate subject you entered at `keytool` time. If it shows the AOSP debug
certificate (`CN=Android Debug, O=Android, C=US`), the secrets were not picked up —
the build fell back to debug signing.

## 7. Local release build (optional)

Requires the Android SDK and JDK 17:

```bash
export ANDROID_KEYSTORE_PATH=/abs/path/8motion-release.keystore
export ANDROID_KEYSTORE_PASSWORD=...
export ANDROID_KEY_ALIAS=8motion
export ANDROID_KEY_PASSWORD=...
npx expo prebuild -p android --clean
cd android && ./gradlew :app:assembleRelease
```

## 8. Versioning

- `version` in `package.json` is the human-facing version (surfaced as `versionName`).
- `ANDROID_VERSION_CODE` (CI run number) is the monotonically increasing `versionCode`.
- Bump `package.json` version and `CHANGELOG.md` in the release commit; tag after it
  lands on `main`.
- `CHANGELOG.md` is the curated summary; GitHub's release notes are auto-generated
  from commits, so copy the changelog entry into the release description if desired.

## 9. What has been verified so far

Two `workflow_dispatch` runs on 2026-12-26 on `main` (commit `5f1cf9c`) completed
successfully after the startup crash/ABI fix:

- **Build APK** (run `51929297229`, 16m38s): `expo prebuild` and Gradle release R8
  build (`assembleRelease`), artifact `8motion-apk` (54.7 MB zip; `app-release.apk`
  112.1 MB / 106.9 MiB uncompressed, `classes.dex` 9.4 MB, `lib/arm64-v8a` only).
- **Build Dev Client** (run `51929302603`, 10m36s): `expo prebuild`, Gradle
  `assembleDebug`, artifact `8motion-dev-apk` (72.7 MB zip; `app-debug.apk` 176.1 MB
  uncompressed, `arm64-v8a` only).

CI verification (`ci.yml` run `51929294123`) is green on that commit; the local
`npm run verify` passed 87 test suites / 728 tests. The startup crash fix addresses
`onnxruntime-react-native`'s legacy `unimodule.json` blocking native autolinking and
loads the binding lazily (D-086).

The previous `workflow_dispatch` runs on 2026-12-24 (`b483446`) were also green:
`build-apk.yml` run `51521013483` (`8motion-apk` ~80 MB zip; `app-release.apk`
~159 MB uncompressed) and `build-dev.yml` run `51521006151` (`8motion-dev-apk` ~107 MB
zip; `app-debug.apk` ~257 MB). Before those runs, the workflows exposed native Kotlin
compile errors in `modules/system-eyes`, fixed in `b483446`.

No Android device or emulator was attached: **the APK was built and packaged by CI
and its archive inspected, but not launched on a device.** The repository currently
has no release keystore secrets, so the `8motion-apk` artifact is debug-signed (see
§4 and §6) and must not be published as a release. The release APK targets only
`arm64-v8a` (installing on a 64-bit Android device is required).
