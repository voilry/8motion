# Changelog

All notable changes to 8motion are recorded here. The format is based on Keep a Changelog;
versions follow `package.json`.

## 0.1.0 — prepared 2026-12-24 (not yet tagged or published)

First release candidate. Android-only Expo app with the local game loop, AI planning,
on-device embeddings, notifications, background work, privacy hardening, and release
documentation. Tag/publish is pending release-device QA (T11.8) and T11.9.

### Added

- Core game loop: Space, Today, Quest, Complete Day, Return, Plan reveal; SQLite-backed
  operational state with atomic close-day settlement, quest/dungeon state machines,
  streak/mode penalties, budgets and offline fallback plans.
- Awakening onboarding with letter/goals, assessment questions, persona/mode selection,
  permissions and shared-signal opt-ins.
- AI layer: OpenAI-compatible provider with mock planner, frozen prompt prefix, memory
  files/MAP/tools, nightly planning, weekly review, mid-day amendments, validation and
  copy rules. API key is stored only in the device secure store.
- Rewards: Gates with keys/pity/odds, Codex sets, Shop with code-priced stock and
  consumables, shields, rerolls, rest passes and XP boosts.
- On-device intelligence: bundled MiniLM-L6-v2 INT8 with verified staged copy, tokenizer,
  ORT session, vector index and lexical fallback; semantic tagging/anti-repetition.
- Native Android `system-eyes` module for category-only usage digests, native watch rules,
  crash-safe event drain/ack, interrupt tiers and Health Connect integration.
- Notifications and best-effort background work: channels, permission reuse, deep links,
  idempotent reconciler, quiet hours/caps, app-open catch-up and opt-in auto-run (off by
  default) using a single 15-minute background task worker.
- Data portability and recovery: one-way JSON export without secrets, confirmed reset with
  rollback protection, database integrity checks and backup-before-delete corruption
  recovery.
- Design system and accessibility groundwork: tokens/springs, Core and shared components,
  ambient motion pausing off-focus/background/reduced-motion, 48dp/56dp touch targets,
  sentence-case copy audit and design lint.
- Release tooling and docs: CI verification, manual `workflow_dispatch` Expo
  development build (`expo-dev-client`) workflow, manual `workflow_dispatch` release
  APK artifact, tag-triggered signed GitHub Release workflow, `docs/RELEASING.md` and
  this changelog.

### Known limitations

- No Android device/emulator verification has been performed on the development host:
  release APK/R8 QA, TalkBack, real 130% font scale, rendered contrast, mid-range
  performance/cold start, native Kotlin/Health/OEM behavior, real notification taps,
  WorkManager execution and reboot/time-change restoration remain open.
- APK size target (80 MB) was exceeded by the pre-model release APK (~132 MB) and has not
  been re-measured with the bundled model.
- Export is one-way; no import/restore path ships in 0.1.0.
- Auto-run is off by default and best effort.
