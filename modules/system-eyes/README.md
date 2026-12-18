# system-eyes

Android-only Expo module for usage-category aggregation, the once-a-minute scroll watcher, and interrupt delivery. The JavaScript facade is `src/index.ts`; app integration lives in `src/services/nativeWatch.ts` at the repository root.

## Privacy boundary

- Package names are resolved to categories inside Kotlin. Native digest methods return category totals only.
- The planner receives those totals only when `usage_signals` is enabled. Package/category overrides travel from JS to Kotlin, never into the planner digest.
- The watcher starts only when the user enabled usage signals **and** Android usage access is granted. Disabling either stops it.
- Health Connect is a separate read-only integration in `src/services/healthConnect.ts`; it has its own opt-in and permission checks.

## Watcher contract

- `compilePlan` exports stable, plan-derived watch-rule IDs. Only a standalone `scroll_minutes_gte` leaf is `nativeEligible`; compound conditions fail closed rather than firing on one clause.
- Each rule is evaluated once a minute against its own trailing usage window and its authored wall-clock window. Fired rule IDs are remembered per app day.
- The native budget mirror carries cap, extra budget, cooldown, quiet hours, override state, and the configurable app-day boundary. Accept starts a 45-minute cooldown; decline starts 90 minutes.
- Delivery order is opt-in overlay → permitted full-screen intent → heads-up notification. Notification taps and accepted actions deep-link to `eightmotion://interrupt?questId=…`.

## Crash-safe events

Kotlin appends JSON lines to `events.jsonl`. Drain is two-phase:

1. Rename the live file to `events.jsonl.draining` and return its contents (or return the existing unacknowledged batch again).
2. JavaScript reconciles the batch in one SQLite transaction and records exact-line receipts in `event_log`.
3. JavaScript calls `ackEvents`, which deletes the draining file.

A crash before acknowledgement replays the file; receipts and quest-state checks make replay idempotent. New native events append to a fresh live file while an older batch awaits acknowledgement.

## Host-checkable core

`core/` has no Android imports. With a host Kotlin compiler installed:

```sh
kotlinc \
  modules/system-eyes/android/src/main/java/com/eightmotion/systemeyes/core/*.kt \
  modules/system-eyes/hosttest/TestRunner.kt \
  -include-runtime -d /tmp/opencode/system-eyes-host.jar
java -jar /tmp/opencode/system-eyes-host.jar
```

The checks cover quiet-hour wrapping, category resolution, caps/cooldowns, compound-condition rejection, authored event windows, and threshold decisions. They do **not** compile the Android/Expo layer or prove foreground-service, notification, overlay, reboot, or Health Connect behavior on a device. Those require an Android SDK build and device/emulator QA.

## Manifest generation

The app uses CNG; `android/` is generated and ignored. From the repository root:

```sh
CI=1 npx expo prebuild --platform android --no-install --clean
```

`plugins/withSystemEyes.js` supplies permissions, the special-use foreground service, receivers, full-screen fallback activity, launcher queries, and the Health Connect permission delegate. `plugins/withProguardRules.js` writes the native keep-rule block. Re-run prebuild after changing either plugin and inspect the generated manifest, `MainActivity`, and `android/app/proguard-rules.pro`.
