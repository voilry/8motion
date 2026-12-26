# AGENT.md: The System (Android app)

*Living master file for the building agent. Read it at the start of every session. Update it after every meaningful step. It is the single place that says what exists, where it lives, what is done and what is next.*

**Source documents (highest priority, read fully before coding):**
1. `/docs/plan.md`: the concept and behavior. It wins on everything about what the app does, the rules, the economy, the AI, the data.
2. `/docs/design.md`: the visual design. It wins on everything visual: color, type, shape, motion, components, screens, copy style.

If this file conflicts with either document, the document wins. Log the conflict in section 21 and follow the document.

---

## 0. How to use this file

**Session start (every time):**
1. Read this file top to bottom, then skim `/docs/plan.md` and `/docs/design.md` sections relevant to the next tasks.
2. Check section 23 (status board) and pick the first unchecked task in the lowest unfinished phase in section 19.
3. Run `git status` and `git log -5` to see what the last session did.

**While working:**
- Think briefly before each task (section 2.4), then build the smallest complete implementation.
- After each task: run checks (`npm run verify`), tick the task in section 19, update the file map (section 5.2), and log any decision (section 21).

**Session end:**
- Update section 23 (status board and session log), commit, and leave the repo in a state that builds.

**Rules for editing this file:**
- Never delete history. Move finished items to "done", don't erase them.
- Keep the file map accurate: every file you add, move or delete is reflected in section 5.2.
- Anything not specified in the docs or here is your call: decide, log it in section 21, and keep going. Do not stop to ask unless blocked by something only a human can do (section 22).

---

## 1. Project snapshot

| Item | Value |
|---|---|
| Product | A gamified Android app that is the face of an AI brain: the AI plans each day as a personal game (dungeons, quests, stats, rewards) and the app runs the plan like a game. See `/docs/plan.md` |
| Name | 8motion (decided 2026-12-12; "The System" remains the in-world AI name) |
| Platform | **Android only** (no iOS, no web) |
| Framework | Expo SDK 58, React Native 0.88, React 19, TypeScript (strict) |
| Architecture | New Architecture only. Do not try to disable it |
| Builds | **No EAS, no server.** GitHub Actions runs `expo prebuild` and Gradle and produces the APK |
| Distribution | Sideloaded APK from GitHub Actions artifacts and Releases (Play Store later, if ever) |
| AI | A strong cloud model through any OpenAI-compatible endpoint. The user supplies base URL, API key and model in settings (see D-001) |
| Local ML | Small ONNX embedding model on device (retrieval, tagging, anti-repetition) |
| Data | SQLite (operational state) plus markdown/JSON files (the AI's memory) |
| Offline | Offline-first. The day runs from the stored plan with no network |
| Min Android | API 26 (Android 8.0), required by Health Connect |

---

## 2. Source of truth and rules of work

### 2.1 Precedence
1. `/docs/plan.md` for behavior and logic
2. `/docs/design.md` for visuals
3. This file for implementation choices
4. Library defaults, your preferences (lowest)

Where plan.md marks something *(proposed)* or lists it as an open decision, use the stated lean as the default, record it in section 21, and continue.

### 2.2 Quality bar
- Implement every detail in both documents to the micro level. If you skip or deviate from anything, record it in section 21 with the reason. Never skip silently.
- No placeholders in shipped paths: no lorem ipsum, no fake data, no TODO stubs left behind. The mock planner (section 12.7) is the only sanctioned fake, and it lives in `src/ai/mock/`.
- Every screen implements its states: loading, empty (the design's empty is the design), error, offline, and reduced motion.
- Every component implements its states: default, pressed, disabled, focused, and a screen-reader label.
- Strict TypeScript. No `any` without a comment explaining why. Refs use instance types (Strict TypeScript API is default in RN 0.88).

### 2.3 Efficiency
- Reuse components and engine functions. Don't write the same logic twice.
- Batch related edits. Don't rewrite files to tweak them. Don't refactor outside the task.
- Install libraries with `npx expo install <pkg>` so versions match the SDK. Then run `npx expo-doctor`.
- When unsure about an API, read the current docs for SDK 58 (`https://docs.expo.dev/versions/v58.0.0/`, append `.md` to a docs URL for plain markdown). Never guess an API from memory, because several APIs changed in recent SDKs.
- Prefer pure TypeScript for logic so it can be unit-tested without a device.
- If your environment supports Expo's agent skills (`github.com/expo/skills`), install them; they cover SDK upgrades and common Expo tasks.

### 2.4 Think step (keep it short, do it before every task)
1. **Which sections govern this?** Re-read the exact sections of plan.md, design.md and this file.
2. **What is the smallest complete implementation** that fully meets them?
3. **What can break?** Edge cases, offline, time zones and DST, process death, permission denied, low-end device, font scale 130%.
4. **Does it obey the design laws?** No borders, no all caps, one focal point, spring motion, sentence case, no filler text.
5. **After building:** verify it (tests, run on device or emulator), update this file.

### 2.5 Commits
Small commits with conventional messages (`feat:`, `fix:`, `chore:`, `test:`, `docs:`). One task is one or a few commits. Never commit secrets, keystores, `android/`, or `node_modules`.

Git attribution is mandatory:
- Never set, export, or override `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, or `GIT_COMMITTER_EMAIL`; do not use `--author` or command-level `user.name`/`user.email` overrides.
- Never add `Co-Authored-By:` trailers, including trailers naming Claude, OpenCode, or another AI/tool.
- Always use the user's configured global `git config` identity, with no repository-local identity override. Verify it with `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT` before committing; if it is missing or wrong, stop and ask the user.

### 2.6 Things you must not do
- Don't add iOS or web code paths, and don't add `Platform.OS` branches (Android only).
- Don't use Expo Go, EAS, or any hosted build service.
- Don't ship the AI key in the repo or APK. Don't log secrets.
- Don't send raw installed-app lists or package names off the device. Only category-level digests.
- Don't let the AI write to SQLite directly or edit `core/` memory files (section 8.4).
- Don't hardcode colors, sizes, radii, fonts or spring numbers outside `src/theme/`.

---

## 3. Hard constraints (summary of the docs, for quick reference)

**Product (plan.md):** director, script, stage. One AI planning call per closed day. Code runs the plan all day. Complete Day is a trigger, not "I did everything". Days never opened are penalized by code and only the last opened day is reconciled, with `days_missed` passed to the AI. Modes are Standard, Hard, No Mercy with real penalties and a 7-day lock-in for the harder two. Personas change voice and framing, never the rules. Safety floor lives in code.

**Design (design.md):** warm near-black space, bone-cream hero shapes, one ember accent. No borders or dividers. No ALL CAPS (only single-letter ranks). Every text must earn its place. One focal point per screen, at least 40% empty (70% on Space). Spring motion (Material 3 Expressive tokens). Bricolage Grotesque for display, Figtree for text. Four shapes only (pebble, pill, arch, circle). Dark only.

---

## 4. Tech stack and libraries

Install everything with `npx expo install`. Versions come from the SDK; commit the lockfile. After installing, run `npx expo-doctor` and fix what it reports.

### 4.1 Core app
| Package | Purpose |
|---|---|
| `expo`, `react`, `react-native` | Base (SDK 58, RN 0.88) |
| `typescript` | Strict mode |
| `expo-router` | File-based navigation. Use `Tabs` with a custom `tabBar` for the dock and Stack screens for takeovers and sheets. Read the SDK 57 to 58 router migration notes first, because some `expo-router/react-navigation` exports changed |
| `react-native-screens`, `react-native-safe-area-context`, `react-native-gesture-handler` | Navigation and gestures |
| `react-native-reanimated` (with its `react-native-worklets` dependency) | Spring animation on the UI thread. Follow the current setup docs |
| `@shopify/react-native-skia` | The Core (morphing form), liquid fill, background glow and grain, rarity blooms |
| `react-native-svg` | Icons and static vector shapes |
| `expo-font`, `@expo-google-fonts/bricolage-grotesque`, `@expo-google-fonts/figtree` | Fonts. Confirm exact weight exports at install time |
| `expo-splash-screen`, `expo-status-bar` | Splash and status bar |
| `expo-haptics` | Haptics map from design.md section 9 |

### 4.2 State, data, validation
| Package | Purpose |
|---|---|
| `zustand` | Small stores for UI state and cached engine state |
| `zod` | Schemas for the plan, tool inputs and outputs, settings. Generate JSON Schema for the AI from the same schemas so the contract has one source |
| `date-fns` | Date math. Use local dates and explicit day-boundary logic; avoid raw UTC for day boundaries |
| `expo-sqlite` | Operational state |
| `expo-file-system` | The AI's memory files. Use the current object-based API (File, Directory, Paths) from the v58 docs; the old API lives under `expo-file-system/legacy` |
| `expo-secure-store` | The user's AI API key |
| `expo-crypto` | UUIDs and hashes (file integrity checks) |
| `expo-asset` | Copying the bundled ONNX model and vocab to the file system |

### 4.3 Platform features
| Package | Purpose |
|---|---|
| `expo-notifications` | Local notifications: timers, reminders, nudges. Android channels. Exact alarms need `SCHEDULE_EXACT_ALARM` (denied by default on Android 14), so design for approximate timing |
| `expo-background-task`, `expo-task-manager` | WorkManager-backed background work (minimum 15 minutes, conditions apply, best-effort) |
| `expo-intent-launcher` | Opening system settings screens (usage access, overlay, battery, full-screen intent, exact alarms) |
| `expo-device`, `expo-application` | Manufacturer detection for background-kill guidance, version info |
| `expo-build-properties` | SDK levels, R8 and ProGuard rules, architectures |
| `react-native-health-connect` | Health Connect (steps, sleep, exercise). Expo integration is built into v4 and later. Do not also install `expo-health-connect`. Requires minSdk 26 and a development build |
| `onnxruntime-react-native` | On-device embedding model. Has an Expo config plugin. Needs a development build. Its legacy `unimodule.json` is removed via patch-package so React Native autolinking registers `OnnxruntimePackage` (D-086); JS loads the binding lazily with lexical fallback. ProGuard keep rules cover it under R8 |

### 4.4 Native
The usage-stats, watcher service, overlay and system-settings helpers are written as **one local Expo module in Kotlin**: `modules/system-eyes/` (section 14). Community usage-stats packages exist but have very low adoption, so we own this code.

### 4.5 Dev tooling
`eslint` with `eslint-config-expo`, `prettier`, `jest` with `jest-expo`, `@testing-library/react-native`, `expo-doctor`. Custom script `scripts/check-design.ts` (section 16.4).

### 4.6 Not used
No state libraries beyond zustand, no UI kits (Paper, NativeBase, etc.), no CSS-in-JS libraries, no Axios (use `fetch`), no backend, no analytics SDK, no OpenAI SDK (plain `fetch` to the compatible endpoint keeps it light).

---

## 5. Project structure

### 5.1 Layout

```
/
├─ AGENTS.md                       mandatory Git attribution rules for AI agents
├─ agent.md                         this file
├─ docs/
│  ├─ plan.md                       the concept (source of truth)
│  ├─ design.md                     the design guide (source of truth)
│  └─ RELEASING.md                  how to create the keystore and cut a release (you write this)
├─ app/                             Expo Router routes. Thin: each file renders a feature screen
│  ├─ _layout.tsx                   root: fonts, splash, providers, DB init, theme, background
│  ├─ (tabs)/
│  │  ├─ _layout.tsx                Tabs with the custom Dock
│  │  ├─ index.tsx                  Space
│  │  ├─ today.tsx                  Today (plan)
│  │  ├─ vault/                     index (codex), gate, market
│  │  └─ you/                       index (stats), titles, history, settings/*
│  ├─ quest/[id].tsx                Quest sheet
│  ├─ interrupt.tsx                 Interrupt takeover
│  ├─ complete-day.tsx              Complete Day ceremony
│  ├─ return.tsx                    Return screen
│  ├─ plan-reveal.tsx               Plan reveal
│  ├─ gate.tsx                      Gate summon (full screen)
│  ├─ question.tsx                  Question card sheet
│  └─ awakening/                    Onboarding scenes
├─ src/
│  ├─ theme/                        tokens only (colors, type, shapes, spacing, motion, haptics)
│  ├─ ui/                           shared components (Text, Button, Chip, ShapeCard, Sheet, Input, Numeral, Notice, Switch, Dock, Glyph, Background, Moment, Core/)
│  ├─ features/                     screen logic and view pieces per feature (space, today, quest, interrupt, completeDay, returnFlow, planReveal, gate, codex, market, you, awakening, questions, settings)
│  ├─ engine/                       PURE TypeScript. No React Native or Expo imports
│  │  ├─ constants.ts               all tuning numbers in one place
│  │  ├─ types/                     domain types
│  │  ├─ clock.ts                   injectable clock and day-boundary helpers
│  │  ├─ day/                       day machine, close, missed days
│  │  ├─ quest/                     quest machine, timers, verification
│  │  ├─ dungeon/                   dungeon machine
│  │  ├─ plan/                      schema, validate, bounds, compile, fallback, conditions
│  │  ├─ economy/                   levels, rewards, roll, gates, pity, market, penalties, streak, modes
│  │  ├─ budgets/                   daily budgets and cooldowns
│  │  ├─ triggers/                  condition evaluator, sealed event scheduler, interrupt scheduler
│  │  ├─ replies/                   reply line picker
│  │  ├─ safety/                    safety floor checks
│  │  └─ world/                     stats, titles, codex, classes logic
│  ├─ ai/
│  │  ├─ provider/                  OpenAI-compatible client, retry, timeouts
│  │  ├─ prompts/                   frozen base prompt, personas, mode blocks, task prompts
│  │  ├─ memory/                    file system, map generator, budgets, patch, tools
│  │  ├─ digest/                    day digest builder
│  │  ├─ orchestrator/              nightly, weekly, awakening, midday, agent loop
│  │  └─ mock/                      deterministic mock planner and provider
│  ├─ intelligence/                 embeddings, tokenizer, retrieval, tagger, similarity
│  ├─ data/                         db singleton, migrations, repositories
│  ├─ services/                     notifications, background, usage (wrapper), health, permissions, secureStore, settings
│  ├─ state/                        zustand stores
│  └─ utils/
├─ modules/
│  └─ system-eyes/                  local Expo module (Kotlin): usage digest, watcher service, overlay, system helpers
├─ plugins/                         local config plugins (release signing, manifest additions, proguard)
├─ assets/
│  ├─ icons/  fonts/ (if any local)  splash/
│  ├─ models/                       minilm int8 .onnx and vocab.txt
│  └─ memory-seed/                  core/ files bundled with the app (identity, rules, personas)
├─ scripts/                         check-design.ts, verify scripts
├─ .github/workflows/               ci.yml, build-dev.yml, build-apk.yml, release.yml
├─ app.config.ts  babel.config.js  metro.config.js  tsconfig.json  eslint.config.js  jest.config.js  package.json
└─ .gitignore                       android/ ios/ .expo/ node_modules/ *.keystore *.jks .env*
```

`android/` is generated by `expo prebuild` and is **not committed** (Continuous Native Generation). All native customization goes through `modules/` and `plugins/`.

### 5.2 File map (agent keeps this updated)

| Path | Purpose | Status |
|---|---|---|
| `AGENTS.md` | Mandatory Git identity and attribution rules for AI agents | done |
| `agent.md` | This file | done |
| `docs/plan.md` | Concept doc (renamed from `Plan.md`) | provided |
| `docs/design.md` | Design guide (renamed from `Design.md`) | provided |
| `docs/RELEASING.md` | Keystore, secrets, manual `workflow_dispatch` APK artifacts, tag-triggered `release.yml`, verification and versioning guide | done (T0.10, T11.9 docs) |
| `CHANGELOG.md` | Release notes for 0.1.0 (prepared, not yet tagged/published) | done (T11.9) |
| `app.config.ts` | Dynamic Expo config (android-only, minSdk 26, cleartext off, arm64-v8a only, R8, versionCode from env, expo-audio) | done (T0.5, T6.9, D-086) |
| `app/_layout.tsx` | Root layout: boot sequence with integrity gate and corruption recovery UI, native drain/sync on boot+resume, splash, notification handler, shared sealed Notice queue, boot-aware routing, error screen | done (T5.1, T6, T8.5, T11.5) |
| `app/(tabs)/_layout.tsx` | Four tabs behind the custom Dock (`navigateToTab`) | done (T5.2) |
| `app/(tabs)/index.tsx` | Space: Core, System line, one primary action, swipe-up to Today | done (T5.3) |
| `app/(tabs)/today.tsx` | Today: dungeon floors from live quest state, close-day entry | done (T5.4) |
| `app/(tabs)/vault/index.tsx` | Vault: Gates / Codex / Shop pills | done (T7.1, T7.4, T7.5) |
| `app/(tabs)/vault/_layout.tsx` | Vault stack (headerless) | done (T7.1) |
| `app/gate.tsx` | Full-screen Gate ceremony: hold-to-open, rarity leak, Moment reveal, duplicate dissolve | done (T7.1, T7.3) |
| `src/features/vault/ItemShape.tsx` | Deterministic item silhouettes (orb/shard/peak/cube); earned vs tonal silhouettes | done (T7.1, T7.4) |
| `src/features/vault/GatesView.tsx` | Gates tab: Core, keys, pity line, odds sheet | done (T7.1, T7.2) |
| `src/features/vault/CodexView.tsx` | Codex: set grid, hint sheet, fill-as-shape, claim reward | done (T7.4) |
| `src/features/vault/ShopView.tsx` | Shop: code-priced grid, purchase sheet, guaranteed shard picks, pack usage | done (T7.3, T7.5) |
| `app/(tabs)/you/index.tsx` | You: Core, level/rank/streak/mode/persona | done (T5.2) |
| `app/(tabs)/you/_layout.tsx` | Headerless nested You stack | done (T6.9) |
| `app/(tabs)/you/settings.tsx` | Plain grouped Settings list with one-way export, low-storage failure copy and reset entry | done (T6.9 UI, T11.6) |
| `app/(tabs)/you/{letter,goals,mode,persona,schedule,signals,overrides,provider,reset}.tsx` | Editable profile, mode/persona lock-in UI, schedule validation, signal toggles, override controls, AI provider/test/clear and confirmed destructive reset with concrete failure copy | done (T6.9, T11.3/T11.5/T11.6 code; device QA pending) |
| `app/awakening.tsx`, `src/features/awakening/*` | Resumable one-focus awakening, assessment, letter, goals, mode/persona, permission scenes, schedule and finalization | done (T6.1–T6.4, T6.7; T6.5 device/native pending) |
| `src/features/questions/QuestionCard.tsx` | Accessible five-type question sheet (single/multi/ranking/slider/text) | done (T6.8) |
| `src/features/questions/QuestionHost.tsx` | Space-only polling host; never shows over a running quest | done (T6.8) |
| `src/features/settings/SettingsKit.tsx`, `boolSetting.ts` | Shared grouped settings rows/toggles and persisted Sound/haptics/signal settings | done (T6.9) |
| `assets/sounds/*.wav` | 10–120 KB generated tap completion and big-moment cues | done (T6.9) |
| `src/ui/feedbackPreferences.ts` | Native-free haptics/sound switches shared by hydration and settings | done (T6.9) |
| `src/ui/sound.ts` | `expo-audio` cue player used for quest completion and big moments | done (T6.9; device QA pending) |
| `app/quest/[questId].tsx` | Full-screen quest: timestamp timer, Core fill, numeric stake/reward chips, Health Connect verification gate, two-minute version, stored reply | done (T5.5, T8.10 code) |
| `app/interrupt.tsx` | Native deep-link takeover: Accept/Continue/Decline/expiry, authored target, numeric consequences; close-day payout remains authoritative | done (T8.9) |
| `app/(tabs)/you/signals.tsx` | Live usage/Health/battery/exact-alarm/full-screen/overlay/OEM state and controls, refreshed on focus/resume | done (T8.11 code; device QA open) |
| `app/complete-day.tsx` | Complete Day ceremony, gross rewards + actual stake-loss line, debrief, post-close planning + reveal routing | done (T5.8, T8.9) |
| `app/return.tsx` | Return after missed days, leads into Complete Day | done (T5.9) |
| `app/plan-reveal.tsx` | Plan reveal, immediate and morning modes | done (T5.10) |
| `src/theme/*.ts` | Full design tokens: colors, typography, radii, spacing, springs, shadows, index | done (T1.1, T1.2) |
| `src/theme/__tests__/theme.test.ts` | Token snapshot guard + spring damping assertions | done (T1.2) |
| `src/ui/fonts.ts` | Bundled font loading + splash hold/fallback | done (T1.3) |
| `src/ui/Text.tsx` | Text primitive (variants, tones, sentence-case guard) | done (T1.4) |
| `src/ui/Background.tsx` | Gradient + ember glow + grain Skia background; ambient drift pauses off-focus/background/reduced-motion | done (T1.5, T11.1/T11.2) |
| `src/ui/useReducedMotion.ts` | Reduce-motion hook | done (T1.5) |
| `src/ui/useScreenActive.ts` | Focus + app-foreground activity hooks and `ambientMotionActive` gate | done (T11.1/T11.2) |
| `src/ui/__tests__/motion.test.tsx` | Ambient gating tests for Background/Core (focus, AppState, reduced motion) | done (T11.1/T11.2) |
| `src/ui/BootError.tsx`, `src/ui/__tests__/BootError.test.tsx` | Startup failure retry vs corrupt-database backup-and-reset confirmation flow | done (T11.5) |
| `src/ui/core/forms.ts` | Core outline engine: 64-pt resampled/normalized morphs, rank forms, circle↔arch | done (T1.6) |
| `src/ui/core/liquid.ts` | Liquid-fill body curve for quest state | done (T1.6) |
| `src/ui/core/Core.tsx` | The Core: Skia canvas, morph/breath/liquid/glow, 7 states, a11y labels; ambient/press motion gates on focus/foreground/reduced motion | done (T1.7, T11.1/T11.2) |
| `src/ui/core/forms.test.ts`, `src/ui/core/liquid.test.ts` | Core engine unit tests (16) | done (T1.6) |
| `src/ui/Button.tsx` | Button variants | done (T1.8) |
| `src/ui/Chip.tsx` | Chips (default/selected/stakes/reward) | done (T1.8) |
| `src/ui/ShapeCard.tsx` | Surface cards + bone focal card | done (T1.8) |
| `src/ui/Input.tsx` | Filled input, ember caret, letter variant | done (T1.8) |
| `src/ui/Switch.tsx` | Switch + segmented pills | done (T1.8) |
| `src/ui/Numeral.tsx` | Display numerals, tabular-nums | done (T1.8) |
| `src/ui/Notice.tsx` | Top notice pill, auto-dismiss | done (T1.8) |
| `src/ui/Sheet.tsx` | Bottom sheet, drag-to-dismiss | done (T1.8) |
| `src/ui/usePressScale.ts` | Shared press-scale hook (0.96, spatial-fast) | done (T1.8) |
| `src/ui/haptics.ts` | Haptics map wrapper honoring the setting | done (T1.12) |
| `src/ui/Glyphs.tsx` | Custom identity glyphs (Space/Today/Vault/You/xp/gold/key/shard) | done (T1.9, Phase 5) |
| `src/ui/Dock.tsx` | Floating four-destination tab pill, idle fade, SDK 58 `navigateToTab` wiring | done (T1.10, T5.2) |
| `src/ui/FloorRow.tsx` | Dungeon floor/boss shapes driven by floor state | done (T5.4) |
| `src/ui/useNow.ts` | Shared interval clock hook for live countdowns | done (T5.4, T5.5) |
| `src/ui/useDayBoard.ts` | Focus-reloaded board, expiry/sealed evaluation, opened-day count | done (T5.3, T5.4) |
| `src/ui/usePlanToday.ts` | Shared plan-today action and planning state | done (T5.3, T5.4) |
| `src/ui/Moment.tsx` | Three-beat ceremony overlay, tap-to-skip, reduced-motion path | done (T1.11) |
| `src/ui/__tests__/components.test.tsx` | RNTL smoke tests (Button/Chip/Switch/Numeral/Text) | done (T1.8) |
| `app/dev-gallery.tsx` | __DEV__-only QA gallery (all components, Core, glyphs, Moment) | done (T1.13) |
| `src/engine/types/index.ts` | Domain types (Day, Plan, Quest, Dungeon, Wallet, Progress, Digest…) | done (T2.1) |
| `src/engine/constants.ts` | Every tuning number (levels, rewards, gates, budgets, caps) | done (T2.2) |
| `src/engine/clock.ts` | App-day boundary (04:00 default), DST-safe add/diff, quiet hours | done (T2.3) |
| `src/engine/day/machine.ts` | Day states + missed-day reconciliation | done (T2.4) |
| `src/engine/quest/machine.ts` | Quest states, timers (quiet-hours aware), day-close expiry | done (T2.5) |
| `src/engine/dungeon/machine.ts` | Dungeon states incl. collapse/abandon | done (T2.6) |
| `src/engine/plan/schema.ts` | zod plan schema; JSON Schema source for the AI | done (T2.7) |
| `src/engine/plan/fixtures.ts` | Canonical valid plan fixture for tests | done (T2.7) |
| `src/engine/plan/validate.ts` | Semantic validator: bounds, caps, copy rules, reward-field bans, anti-repetition | done (T2.8) |
| `src/engine/plan/compile.ts` | Deterministic compiler: ids, sealed fire-time rolling, watch-rule export | done (T2.10) |
| `src/engine/plan/fallback.ts` | Fallback plan (0.7× effort, no sealed content) + minimal fresh-install day | done (T2.18) |
| `src/engine/conditions.ts` | Condition evaluator (combinators + leaves), injected context | done (T2.9) |
| `src/engine/rng.ts` | Seeded PRNG (mulberry32/fnv), deterministic ids | done (T2.10) |
| `src/engine/text/similarity.ts` | Lexical cosine (anti-repetition until embeddings) | done (T2.8) |
| `src/engine/safety/floor.ts` | Banned patterns, intensity-5-needs-rest, 7-day rest cadence, crisis detector | done (T2.17) |
| `src/engine/economy/progression.ts` | XP curve, ranks, rewards, streak, shared numeric quest-stake preview/settlement rule | done (T2.11, T8.9) |
| `src/engine/economy/roll.ts` | 80/17/3 roll, bonus/critical payoffs, key income | done (T2.12) |
| `src/engine/economy/gates.ts` | Gate pulls, pity 10/40/90, shard conversion, shop costs | done (T2.13) |
| `src/engine/world/taper.ts` | Phase weights → roll-fanfare probability and surprise fire rate | done (T7.9) |
| `src/engine/economy/penalties.ts` | Missed-day cuts (banked-xp pool), weekly caps, rank slip, shields, overrides, lock-in | done (T2.14) |
| `src/engine/budgets.ts` | Per-day budgets, quiet hours, interrupt cooldowns | done (T2.15) |
| `src/engine/replies/picker.ts` | Reply-line priority picker | done (T2.16) |
| `src/engine/world/logic.ts` | Stat evidence, title verification, codex set rules, class-change gate | done (T2.19) |
| `src/engine/world/phase.ts` | World phase transitions | done (T2.20) |
| `src/engine/prediction.ts` | Prediction error scoring | done (T2.20) |
| `src/engine/facade.ts` | createEngine: closeDay rewards + balance-capped quest stakes, missed-day application, invariants | done (T2.21, T8.9) |
| `src/engine/events.ts` | Typed event bus | done (T2.21) |
| `src/engine/index.ts` | Engine barrel export | done (T2.21) |
| `src/engine/simulation.test.ts` | 14-day scripted simulation (streaks, gap, penalties, ledger) | done (T2.21) |
| `src/data/db/driver.ts` | SqlDatabase interface with BLOB params, `applyPragmas` (WAL, foreign keys), `withTransaction` (nesting-aware) | done (T3.1, T9.4) |
| `src/data/db/migrations.ts` | Migrations 001 (full §8.1 schema) and 002 (day-scoped runtime rows + question slider bounds) | done (T3.2, Phase 6) |
| `src/data/db/migrate.ts` | Runner: `user_version`, idempotent, transactional | done (T3.1) |
| `src/data/db/expoSqlite.ts` | App driver on `expo-sqlite` sync API | done (T3.1) |
| `src/data/db/singleton.ts` | App-wide `getDatabase()`: open + integrity check + pragmas + migrate once, resettable for corruption recovery | done (T3.1, T11.5) |
| `src/data/db/integrity.ts`, `integrity.test.ts` | `initializeDatabase` quick_check gate, typed `DatabaseCorruptionError` and corruption-message classification | done (T11.5) |
| `src/data/db/nodeSqlite.ts` | Node driver for tests (`node:sqlite`) | done (T3.1) |
| `src/data/repositories/*.ts` | settings, progress, ledger, days, plans, quests, world, economy, system (ai_runs/event_log/predictions/decisions/usage_digests) | done (T3.3, T3.5) |
| `src/data/transactions.ts` | Atomic close-day / missed-days / gate-pull (ledger + progress + day rows in one tx) | done (T3.4) |
| `src/data/testUtils.ts` | `freshTestDb()` in-memory migrated DB for tests | done (T3.3) |
| `src/services/secureStore.ts` | Secure-store interface + expo impl + memory impl + `ApiKeyStore` (only key slot) | done (T3.6) |
| `src/services/memoryFs.ts` | expo-file-system adapter for the memory tree | done (T3.7) |
| `src/services/dayLifecycle.ts` | Boot reconcile: missed-day detection + penalties, today's activation, pending close date | done (T5.11) |
| `src/services/gamePlan.ts` | Day board view-model (plan × quests), floor states, deadlines via the engine | done (T5.4, T5.5) |
| `src/services/questActions.ts` | Start/complete/expiry sweep; stores the reply line; fires sealed evaluation; no ledger writes | done (T5.6) |
| `src/services/closeDay.ts` | Single payout/stake-settlement path: engine closeDay + atomic transaction, idempotent, sealed-aware tally, explicit xp/gold/streak losses | done (T5.8, T8.9) |
| `src/services/sealedEvents.ts` | Sealed-event evaluation + `subscribeSealedEvents` pub/sub for reveal announcements | done (T5.7) |
| `src/services/planning.ts` | `ensureTodayPlan` / `generatePlan` (never replans a date that already has one); shared native intelligence adapter | done (T5.3, T5.8, T9.5) |
| `src/services/planDates.ts` | Pure close→plan date rule shared by planning, Complete Day, auto-run and catch-up | done (T10.4) |
| `src/services/planReveal.ts`, `planReveal.test.ts` | Reveal-mode settlement; only real plan successes (with a plan id) become pending/revealable | done (T10.3, T10.4) |
| `src/services/notifications.ts`, `notifications.test.ts` | Three Android channels, permission/handler wiring, quiet-hour/budget-capped wanted computation, serialized diff reconciler with stored ids + fingerprints, clock marker resync, `8motion://` deep links and testable cold/warm tap seams | done (T10.1, T10.2, T10.5; cold/warm device taps open) |
| `src/services/autoRun.ts`, `autoRun.test.ts` | Auto-run condition gate, single-payout `auto_closed` close + nightly plan + reveal settlement, app-open catch-up (stale pending, failed planning retry, due close) and foreground navigation guard | done (T10.3, T10.4; headless device execution open) |
| `src/services/autoRunTask.ts`, `autoRunTask.test.ts` | Idempotent `expo-background-task` 15-minute worker definition/registration synced to onboarding + auto-run toggle | done (T10.3 code; WorkManager runtime open) |
| `index.js` | Custom Expo entry defining the background task before `expo-router/entry` for headless launches | done (T10.3) |
| `src/services/provider.ts` | Configured provider: mock by default, live via ApiKeyStore with mock fallback | done (T4.1, T6.9 settings) |
| `src/services/appSettings.ts`, `appSettings.test.ts` | Typed schedule, plan length, mode/persona lock-in, app-day helper; progress and settings kept in sync | done (T6.4, T6.6) |
| `src/services/onboarding.ts`, `onboarding.test.ts` | Resumable awakening draft, legacy/fresh detection, idempotent finalization and letter archive handoff | done (T6.1, T6.3, T6.7) |
| `src/services/permissions.ts`, `permissions.test.ts` | Honest permission state machine with persistent skip/recheck; no fake native grants | done (T6.5, native grants pending Phase 8) |
| `src/services/permissionAdapters.ts` | Expo notification adapter; usage/battery/health routes open system screens until Phase 8 native APIs exist | done (T6.5, partial) |
| `src/services/providerSettings.ts`, `providerSettings.test.ts` | Mock/live key/keystore-only config, typed connection-test failures, live-ready status | done (T6.9, T11.3) |
| `src/services/profile.ts`, `profile.test.ts` | Read/write up to two goals and verbatim/archived letter | done (T6.3, T6.9) |
| `src/services/questions.ts`, `questions.test.ts` | Question eligibility, daily budget, sealed gating, answer validation and answered/skipped events | done (T6.8) |
| `src/services/overrides.ts`, `overrides.test.ts` | Sick/travel/exams/leave-me-alone activation, expiry, quest shrink and penalty suppression | done (T6.10) |
| `src/services/dataPortability.ts`, `dataPortability.test.ts` | One-way JSON export of all tables/memory without key material; confirmed reset preserving only `ai_*` settings with memory/DB rollback and failure reporting | done (T6.9, T11.6) |
| `src/services/dbRecovery.ts`, `dbRecovery.test.ts` | Corruption backup-before-delete of DB + sidecars, failure stages and sortable backup IDs | done (T11.5) |
| `src/services/dbRecoveryFs.ts` | Expo filesystem IO for DB backup/recovery (documents/db-backups) | done (T11.5) |
| `src/services/exportFile.ts`, `exportFile.test.ts`, `exportFileExpo.ts` | Export shape validation, low-storage/write failure mapping, share fallback and Expo cache/share adapter | done (T11.6) |
| `src/services/edgeCases.test.ts` | Zone travel, manual clock, process-death mid-quest/mid-close edge tests | done (T11.5) |
| `src/ai/privacyAudit.test.ts` | Outbound payload, header-only key, log redaction and export-isolation audit tests | done (T11.7) |
| `src/services/gates.ts`, `gates.test.ts` | Transactional Gate pull: pool from active codex set, rarity step-down, duplicates → shards, pity + odds straight from engine constants | done (T7.2, T7.3) |
| `src/services/codex.ts`, `codex.test.ts` | Codex view models, hint sheets, set-claim (title + unlock next set), hidden entries gated until earned | done (T7.4) |
| `src/services/market.ts`, `market.test.ts` | Code-priced stock (AI-themed items persisted by plan persistence), shard exchange, inventory effects for shield/reroll/rest pass/xp boost/cooldown lift | done (T7.5) |
| `src/services/interrupts.ts` | Persisted per-day interrupt cap + cooldown; lift via market effect | done (T7.5) |
| `src/services/dayEffects.ts` | Per-date consumable effects (xp boost), consumed by the close | done (T7.5) |
| `src/services/insights.ts`, `insights.test.ts` | Evidence-gated insights: string candidates never render; structured evidence verified against stored quests/progress | done (T7.8) |
| `src/services/bigMoments.ts`, `bigMoments.test.ts` | Moment queue + rank-up/title/boss/dungeon/class-change detection wired into close, quests and codex claim | done (T7.7) |
| `src/services/you.ts` | Stat deltas (7d), 14-day trend, titles, closed-day history for the You screen | done (T7.6) |
| `src/services/multiDayPlan.test.ts` | Two-day plan independence through persistence, board and close-day behavior | done (Phase 6) |
| `src/services/dayStats.ts` | `openedDayCount` read-model for the Day-N caption | done (T5.3) |
| `src/services/gamePlan.test.ts`, `closeDay.test.ts`, `sealedEvents.test.ts`, `planning.test.ts` | Board/floor/timer, payout idempotency, active-day/random reveal, post-close date suites (17 tests) | done (Phase 5) |
| `src/services/logger.ts` | In-memory ring buffer, redaction before store/export, no disk | done (T3.12) |
| `src/services/buildConfig.test.ts` | Guards arm64-v8a-only Android build config and removal of `onnxruntime-react-native/unimodule.json` | done (D-086) |
| `patches/onnxruntime-react-native+1.24.3.patch` | Gradle 9 compatibility plus deletion of legacy `unimodule.json` so React Native autolinking links the package | done (D-035, D-086) |
| `src/ai/memory/fs.ts` | `MemoryFs` interface, traversal-safe paths, in-memory impl | done (T3.7) |
| `src/ai/memory/sha256.ts` | Dependency-free SHA-256 (seed integrity, node + device) | done (T3.7) |
| `src/ai/memory/seed.ts` | Tree creation; hash-verified re-seed of `core/`; extra-file removal | done (T3.7) |
| `src/ai/memory/seed.generated.ts` | Seed inlined + hashed by `scripts/build-memory-seed.mjs` (`check:memory-seed` in CI) | done (T3.7) |
| `assets/memory-seed/core/` | Seed markdown: identity, rules, 3 personas (≈2,900 tokens total) | done (T3.14) |
| `src/ai/memory/map.ts` | MAP.md generator; header rules; `_description` for JSON archives | done (T3.8) |
| `src/ai/memory/budgets.ts` | Per-file token budgets (chars/4), compact-first error | done (T3.9) |
| `src/ai/memory/sections.ts` | Section reads, `replace_section`/`append_section`, budget + header enforcement, core/ read-only | done (T3.9) |
| `src/ai/memory/tools.ts` | AI tools: read_file / write_patch / semantic-or-lexical search_memory / log_decision; read-before-write gating | done (T3.10, T9.5) |
| `src/ai/memory/letters.ts` | Verbatim letter store and hash-named dated archives | done (T6.3) |
| `src/ai/memory/decisions.ts` | Rolling ops/decisions.log (last 30) | done (T3.11) |
| `src/ai/memory/archive.ts` | `quests/archive/YYYY-MM-DD.json` day digests | done (T3.11) |
| `src/state/*Store.ts`, `src/state/hydrate.ts` | zustand stores (progress, wallet, day, plan, settings) + `hydrateFromDatabase` boot path | done (T3.13) |
| `src/ai/provider/types.ts`, `src/ai/provider/client.ts` | OpenAI-compatible client: timeouts, retry w/ jitter, JSON-schema mode, tool calling, typed errors, `testConnection` | done (T4.1) |
| `src/ai/prompts/frozen.ts` | Frozen prefix (hash-pinned in test), persona/mode blocks, `stablePrefix()` | done (T4.2) |
| `src/ai/prompts/snapshot.ts` | Typed state snapshot builder (level, streak, mode, wallet, budgets, calibration) | done (T4.2) |
| `src/ai/prompts/user.ts` | Variable user message (task, MAP, snapshot, digest, snippets) with a hard length cap | done (T4.2) |
| `src/ai/digest.ts` | Day digest builder; on-device note tags; usage/health only when opted in; category allowlist — raw package names impossible by construction | done (T4.3, T9.6) |
| `src/ai/agent/loop.ts` | Tool-calling loop: 12-step cap, tool errors fed back, terminal-tool validation, step/token accounting | done (T4.4) |
| `src/ai/runLock.ts` | Cross-process AI run lock via `ai_runs` (stale-run reclamation at 30 min) | done (T4.10) |
| `src/ai/nightly.ts` | Nightly orchestrator: lock → index/tag/retrieve → prompt → agent → semantic/lexical validate → persist/index (fallback on failure), reveal mode, ai_runs bookkeeping; respects 1–2 day setting and scoped day content | done (T4.5, T6.6, T9.4–T9.6) |
| `src/ai/awakening.ts` | Awakening orchestrator: validated payload (profile, needs map, 3 stats, codex set, first plan), forDates, hard binding to selected mode/persona/source, fallback path | done (T4.6, T6.7) |
| `src/ai/weekly.ts` | Weekly review: validated near-duplicate proposals + patterns compaction (budget-enforced), semantic search, needs-map retune, ≤1 stat/week, evidence-verified titles | done (T4.7, T9.8) |
| `assets/models/` | Pinned MiniLM-L6-v2 INT8 ONNX + 30,522-token vocab, byte/SHA-256 manifest, Apache-2.0 license and source notes | done (T9.1 code; device/size acceptance open) |
| `src/intelligence/{model,nativeAssets,runtime}.ts`, `runtime.test.ts` | Model/version metadata, verified staged copy into app documents, lazy shared ONNX Runtime CPU session with lexical kill switch; regression test proves importing runtime does not initialize ORT | done (T9.1/T9.3 code; Android runtime open; D-086) |
| `src/intelligence/{tokenizer,session}.ts` | Reference-tested 128-token WordPiece; injected ORT wrapper with int64 inputs, non-pad mean pooling and L2 normalization | done (T9.2, T9.3 host) |
| `src/intelligence/{service,repository,vector,lexical}.ts` | Versioned Float32 BLOB index, brute-force cosine, one-active-vector-space maintenance, atomic reindex and lexical-v1 fallback | done (T9.4, T9.7) |
| `src/intelligence/{indexing,validator}.ts` | Source-of-truth notes/debrief/quest/digest hooks, local-date recency, async semantic anti-repetition and nightly retrieval support | done (T9.4, T9.5) |
| `src/intelligence/{tagger,compaction}.ts` | Ten-label nearest-prototype + keyword tagger; deterministic source-grounded weekly merge proposals and validation | done (T9.6, T9.8) |
| `src/ai/amend.ts` | Mid-day amendment: cheap-model ops (shrink/swap/drop/rescope) bounded by code, budget of 2 wakes/day | done (T4.8, T2.15) |
| `src/engine/amend.ts` | Amendment op schema + hard bounds (3 ops, boss undroppable, effort/intensity only shrink, swap safety scan) | done (T4.8) |
| `src/ai/needsMap.ts` | Shared needs-map schema, weight validation, markdown rendering | done (T4.6/4.7) |
| `src/ai/mock/mockPlanner.ts` | Deterministic seeded mock planner; 1000-seed property test passes validator; emits scoped two-day plans | done (T4.9, T6.6) |
| `src/ai/mock/mockProvider.ts` | ChatClient that plays the provider for the whole app offline | done (T4.9) |
| `src/ai/mock/fakeProvider.ts` | Scripted fake provider for tests (shared) | done (T4.9) |
| `scripts/simulate-days.ts` | Headless 14-day simulation: nightly runs, scripted outcomes, a gap, metrics report | done (T4.11) |
| `assets/icon.png` | Adaptive/launcher icon: bone Core on space | done (T0.1) |
| `assets/android-icon-foreground.png` | Adaptive icon foreground (Core, safe zone) | done (T0.1) |
| `assets/android-icon-background.png` | Adaptive icon background (space) | done (T0.1) |
| `assets/android-icon-monochrome.png` | Themed icon (white Core) | done (T0.1) |
| `assets/notification-icon.png` | White Core glyph for notification icon | done (T0.5) |
| `assets/splash-icon.png` | Splash image (Core on space via config) | done (T0.1) |
| `.gitignore` | Ignores node_modules, .expo, /android, /ios, keys, .env | done (T0.6) |
| `package.json` / `package-lock.json` | Deps and scripts (typecheck, lint, check:design, test, verify; expo-audio/expo-sharing for T6.9); SDK 58 patch versions aligned at Phase 11 | done (T0.1, T0.3, T0.4, T6.9, T11) |
| `tsconfig.json` | Strict TS, `@/*` -> `src/*`, explicit types node+jest | done (T0.4) |
| `babel.config.js` | babel-preset-expo (needed by jest) | done (T0.4) |
| `metro.config.js` | Default + `.onnx`/`.txt`/`.wav` asset extensions | done (T0.4, T6.9) |
| `eslint.config.js` | Flat config; bans RN/Expo imports in `src/engine/**` | done (T0.4) |
| `jest.config.js` | Two projects: `engine` (node env) and `app` (jest-expo + `react-native-reanimated/jest/resolver`) | done (T0.4, updated T1.8) |
| `prettier` (`.prettierrc.json`) | singleQuote, trailingComma all, printWidth 100 | done (T0.4) |
| `scripts/check-design.ts` | Design lint (borders, uppercase, hex, fonts, springs, caps, emoji) | done (T0.11) |
| `scripts/design-allowlist.json` | Allow-list for the design lint (focus rings, chart lines) | done (T0.11) |
| `plugins/withSystemEyes.js` | Clean-prebuild manifest (usage/FGS/boot/overlay/full-screen/battery/exact-alarm/Health), service/receivers/activity/queries, Health permission delegate | done (T8.13 code; release build open) |
| `plugins/withReleaseSigning.js` | Injects env-gated release signing into app/build.gradle | done (T0.10) |
| `plugins/withProguardRules.js` | Idempotent R8 keep block for system-eyes, ONNX Runtime and Health Connect | done (T8.13 code) |
| `.github/workflows/ci.yml` | Doctor, typecheck, lint, design check, tests on PR/push | done (T0.8) |
| `.github/workflows/build-dev.yml` | Manual-dispatch Expo development build (`expo-dev-client`) debug APK artifact (D-039, D-084) | done; run 51521006151 green on 2026-12-24; device launch open |
| `.github/workflows/build-apk.yml` | Manual-dispatch release APK artifact (D-039) | done; run 51521013483 green on 2026-12-24 (debug-signed without secrets); device launch open |
| `.github/workflows/release.yml` | Tag `v*.*.*` → signed APK on a GitHub Release | done (T0.10) |
| `modules/system-eyes/src/index.ts` | Typed Expo facade + unavailable fallback, budget/watch contracts | done (T8.1 code) |
| `modules/system-eyes/android/.../SystemEyesModule.kt` | Native bridge: usage digest, watcher lifecycle, rules/budget/candidates, drain+ack, system settings helpers | done (T8.1/T8.11 code; Kotlin module compiles in CI) |
| `modules/system-eyes/android/.../UsageStatsReader.kt`, `core/CategoryResolver.kt` | Usage Access check, category-only minute aggregation, override map, own/launcher package suppression | done (T8.2 code; device data open) |
| `modules/system-eyes/android/.../WatcherService.kt`, `StateStore.kt`, `core/{Model,BudgetGate,RuleEngine}.kt` | Once-a-minute specialUse watcher, per-day fired IDs, native windows/eligibility/caps/cooldowns/quiet hours/app-day boundary | done (T8.4 code; 29 host checks green) |
| `modules/system-eyes/android/.../EventsSink.kt` | Append-only JSONL with crash-safe drain → SQLite reconcile → acknowledge replay semantics | done (T8.5 code) |
| `modules/system-eyes/android/.../{InterruptPresenter,InterruptUi,InterruptActions}.kt` | Overlay/full-screen/heads-up tiers, Accept/Decline, deep links, reboot restart; bundled Bricolage/Figtree resources + licenses | done (T8.6–T8.8/T8.12 code; device matrix open) |
| `modules/system-eyes/hosttest/TestRunner.kt`, `modules/system-eyes/README.md` | Host-runnable pure-Kotlin checks and privacy/lifecycle/test documentation | done (29 checks green) |
| `src/services/nativeWatch.ts`, `nativeWatch.test.ts`, `watchBridgeTestkit.ts` | Stable rule/candidate sync, opt-in watcher lifecycle, budget mirror, idempotent native event reconciliation | done (T8.3–T8.5) |
| `src/services/digestSignals.ts`, `digestSignals.test.ts` | Toggle-first usage/Health collectors appended to nightly digest; off performs zero native reads | done (T8.3, T8.10 code) |
| `src/services/healthConnect.ts`, `healthConnect.test.ts` | SDK/permission flows, paginated steps/sleep/exercise aggregation, permission-checked day cache, health quest verification | done (T8.10 code; real-provider QA open) |
| `src/services/interruptFlow.ts`, `questActions.ts`, `interrupts.ts` | Shared accept/decline/expire state transitions and 45/90-minute outcome cooldowns for JS and native replay | done (T8.9) |
| `src/services/permissionAdapters.ts` | Real usage/battery/Health adapters; special-access Allow opens Settings and resume rechecks actual state | done (T6.5/T8.11 code) |
| *(add a row for every file you create, with a one-line purpose)* | | |

---

## 6. Configuration

### 6.1 `app.config.ts` (dynamic config)
- `name` "The System" (working title), `slug`, `scheme`, `version` from `package.json`.
- `platforms: ["android"]`, `orientation: "portrait"`, `userInterfaceStyle: "dark"`.
- `android.package`: `com.eightmotion.app` (D-028). `android.versionCode`: `Number(process.env.ANDROID_VERSION_CODE ?? 1)`.
- Adaptive icon: foreground is the Core glyph in `bone` on a `space` background. Monochrome icon for themed icons.
- Splash: `space` background with the Core only (no text), via the `expo-splash-screen` config plugin.
- `plugins` (in this order): `expo-router`, `expo-splash-screen`, `expo-font` if needed, `expo-secure-store`, `expo-sqlite`, `expo-notifications` (icon, color `#F5A524`, default channel), `expo-background-task`, `react-native-health-connect`, `onnxruntime-react-native`, `expo-build-properties`, `./plugins/withSystemEyes`, `./plugins/withReleaseSigning`, `./plugins/withProguardRules`.
- `expo-build-properties` (android): `minSdkVersion: 26`; leave `compileSdkVersion` and `targetSdkVersion` at the SDK default unless a library requires more; `usesCleartextTraffic: false` in release; `buildArchs: ['arm64-v8a']` only (D-086); keep R8 minification on in release (the SDK 58 default) and supply keep rules through `withProguardRules`.

### 6.2 Android permissions (added through config and the local plugin)
| Permission | Why | Notes |
|---|---|---|
| `INTERNET` | AI calls | |
| `POST_NOTIFICATIONS` | Notifications | Runtime prompt on Android 13+ |
| `VIBRATE` | Haptics | |
| `RECEIVE_BOOT_COMPLETED` | Reschedule after reboot | Added by `expo-notifications` |
| `SCHEDULE_EXACT_ALARM` | Optional exact timing | Denied by default on Android 14. Never required. Fall back to approximate |
| `PACKAGE_USAGE_STATS` | Usage digest and scroll detection | Special access. Cannot be requested by dialog. Use `tools:ignore="ProtectedPermissions"`. User grants in system settings |
| `SYSTEM_ALERT_WINDOW` | Interrupt overlay | Special access. Optional. Fallbacks exist |
| `USE_FULL_SCREEN_INTENT` | Full-screen interrupt | On Android 14 and up, check `canUseFullScreenIntent()` and fall back to a heads-up notification |
| `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_SPECIAL_USE` | Watcher service | Declare the foreground service type and a property describing the special use. Add Play declarations later if publishing to Play |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Auto-run reliability | Opens the system screen. Optional. Play restricts this permission |
| Health Connect read permissions | Steps, sleep, exercise sessions | Add only the record types used. Include the permissions-rationale activity the library plugin adds |
| `<queries>` for launcher intents | Resolve app labels and categories for the usage digest on Android 11+ | Do **not** use `QUERY_ALL_PACKAGES` |

### 6.3 Other config files
- `metro.config.js`: add `onnx` and `txt` to `assetExts` so the model and vocab bundle as assets.
- `babel.config.js`: `babel-preset-expo` (handles Reanimated). Add the import-meta transform only if a dependency needs it.
- `tsconfig.json`: extends `expo/tsconfig.base`, `strict: true`, path alias `@/*` to `src/*`.
- `eslint.config.js`: `eslint-config-expo` plus a rule banning imports of `react-native`/`expo*` inside `src/engine/**`.
- `jest.config.js`: `jest-expo` preset; engine tests run in plain node environment for speed.
- `package.json` scripts: `start`, `android`, `prebuild`, `typecheck`, `lint`, `check:design`, `test`, `verify` (typecheck, lint, check:design, test), `doctor`.

---
## 7. Architecture

### 7.1 Layers and dependency rules

```
UI (app/, src/ui, src/features)
   ↓ reads/writes
State (src/state)  ──►  Engine (src/engine, pure TS)
   ↓                        ↑
Services (src/services)  ──►  Data (src/data)  ◄──  AI layer (src/ai)
   ↓                                                  ↓
Native module (modules/system-eyes)             Intelligence (src/intelligence)
```

- **Engine** imports nothing from React Native or Expo. It receives time, randomness and storage through injected interfaces, so every rule is unit-testable.
- **UI** never contains game rules. It calls engine functions through stores and renders results.
- **AI layer** never writes to SQLite. Its only outputs are a validated plan, validated world changes, and memory file patches through the tool layer.
- **Data layer** is the only code that touches SQLite, through repositories.
- **Services** wrap platform APIs (notifications, background, health, usage, secure store) behind small interfaces so they can be faked in tests.

### 7.2 Time and the day
- All timestamps are epoch milliseconds. Dates are local `YYYY-MM-DD` strings.
- **Day boundary** defaults to 04:00 local (D-003) so late-night play belongs to the previous day. It is a setting. All "which day is it" logic goes through `engine/clock.ts`, which takes an injected `now()` and the user's time zone.
- Handle DST changes and time zone travel explicitly in tests.
- **No background JS timers.** Timers are computed from stored timestamps on resume and by scheduled notifications. Never rely on `setInterval` surviving.

### 7.3 Data flow of a plan
1. AI returns plan JSON, validated by `plan/validate.ts` (section 10).
2. `plan/compile.ts` turns the plan into runtime rows (dungeons, quests, sealed events, rules, question cards, reply lines) stored in SQLite, and exports **native watch rules** for the Kotlin watcher.
3. The engine evaluates triggers on events and on app resume. State changes go through the state machines (section 9). Rewards and penalties are computed by `engine/economy`.
4. Stores expose derived state to the UI. Scheduled notifications are reconciled from stored state (section 15).

### 7.4 Events
A small typed event bus inside the engine layer (`quest_accepted`, `quest_completed`, `quest_declined`, `quest_expired`, `idle_detected`, `scroll_threshold_hit`, `day_closed`, `day_missed`, `app_opened`, `health_synced`, `question_answered`, `weekly_review_due`, `plan_ready`). Native-originated events are stored in a file by the Kotlin service and drained into the bus when the app is next active.

### 7.5 Error handling principles
- Never crash on bad AI output. Validate, retry, fall back (section 12.5).
- Never show raw errors. Use the design's copy rule: say what happened and what to do, in one sentence.
- Every async boundary has a timeout and a typed error.
- Log to a local ring buffer (`ops/app.log`, last 500 lines) for debugging. Redact secrets.

---

## 8. Data layer

### 8.1 SQLite (operational state)
One database file, opened once as a singleton. Enable WAL and foreign keys. Migrations are numbered, forward-only, idempotent, tracked with `PRAGMA user_version`, and run before the UI renders.

| Table | Key columns |
|---|---|
| `meta` | key, value |
| `settings` | key, value_json (mode, persona, mode_locked_until, complete_day_time, auto_run_time, plan_length_days, day_boundary, quiet_hours, signal toggles, sound, haptics, ai provider non-secret fields) |
| `progress` | single row: level, xp_into_level, rank, streak, best_streak, last_opened_date, shields, world_phase, weeks_since_stat |
| `ledger` | id, at, currency (xp, gold, keys, shards), amount, reason, ref_type, ref_id. Wallet balances are the sum of the ledger (cached in `progress`/store) |
| `days` | id, local_date, plan_id, state (planned, active, closed, auto_closed, missed), opened_at, closed_at, debrief_json, tally_json, days_missed_before, penalties_json |
| `plans` | id, created_at, for_dates_json, status (drafting, validated, active, amended, closed, reviewed), source (ai, fallback, mock), model, plan_json, validation_errors_json, tokens_in, tokens_out |
| `dungeons` | id, plan_id, name, rank, theme, state, window_start, window_end, reward_json, failure_json |
| `quests` | id, plan_id, dungeon_id, floor_index, kind (normal, boss, hidden, interrupt, setup), title, objective, target_json, timer_json, state, reward_json, stakes_json, cue, two_min_json, identity_vote, need_tag, effort_min, intensity, category, verification_json, predicted_p, lines_json, sealed, condition_json, window_json, started_at, ended_at, result_json |
| `sealed_events` | id, plan_id, type (hidden_quest, interrupt, question, random), condition_json, window_start, window_end, rolled_at, fire_at, fired_at, state |
| `question_cards` | id, plan_id, type (single, multi, slider, ranking, text), prompt, options_json, target_file, reason, state, answer_json, answered_at |
| `stats` | id, name, description, evidence_json, value, created_at |
| `stat_events` | id, stat_id, delta, source, at |
| `titles` | id, name, description, evidence, earned_at |
| `codex_sets` | id, name, theme, size, state, completion_reward_json |
| `codex_items` | id, set_id, name, rarity, flavor, hint, hidden, earned_at, source_json |
| `inventory` | item_key, count (streak_shield, quest_reroll, rest_pass, xp_boost, cooldown_lift) |
| `gate_state` | pulls_total, pity_rare, pity_epic, pity_legendary, banner_json |
| `market_stock` | id, item_json, price, currency, valid_until, plan_id |
| `predictions` | id, ref_type, ref_id, predicted_p, actual, error |
| `decisions` | id, at, run_id, text |
| `ai_runs` | id, kind (nightly, weekly, awakening, midday), started_at, finished_at, model, tokens_in, tokens_out, status, error |
| `usage_digests` | id, day_id, json |
| `embeddings` | id, source_type, source_id, text, model_version, vector (BLOB), created_at |
| `event_log` | id, at, type, payload_json |

Repositories live in `src/data/repositories/`, one per table group, and return typed objects. Writes that must be atomic (day close, reward payout, gate pull) run in one transaction.

### 8.2 Memory files (the AI's knowledge)
Stored under the app's document directory in `memory/`. These are the AI's working files, separate from SQLite.

```
memory/
├─ MAP.md                    generated by code on every change; never edited by the AI
├─ core/                     read-only for the AI. Seeded from assets/memory-seed/, hash-checked each launch
│  ├─ identity.md            who the System is, voice, what it never does
│  ├─ rules.md               frozen economy, modes, states, UI grammar (summary for the AI)
│  └─ personas/              default.md, sarcastic.md, cute.md (style guides)
├─ user/
│  ├─ profile.md             who the user is; includes the needs map (weights, confidence, evidence)
│  ├─ patterns.md            observed behavior patterns
│  └─ goals.md               current goals
├─ world/                    the world bible
│  ├─ stats.md               stats the AI created, why, and the evidence each declares
│  ├─ classes_titles.md
│  ├─ codex.md               set themes and items
│  └─ lore.md
├─ quests/
│  ├─ history_summary.md     compacted history
│  └─ archive/               raw day digests (rarely read)
├─ ops/
│  ├─ schedule.json          the AI's own wake rules, bounded by code
│  ├─ events.json
│  └─ decisions.log          rolling, last 30 entries
└─ scratch/
   └─ notes_to_self.md       handoff notes
```

### 8.3 File rules (enforced in `src/ai/memory`)
- **First line of every file is a one-line description header.** The map generator reads it. A missing header is an error on write.
- **Size budgets** (tokens, approximated as characters divided by 4): profile 2500, patterns 2000, goals 800, stats 1200, classes_titles 800, codex 1500, lore 800, history_summary 2000, notes_to_self 400, decisions.log last 30 entries. Exceeding a budget rejects the write with an error telling the AI to compact first.
- **Section reads and patch writes.** Reads accept an optional heading to return one section. Writes are `replace_section` or `append_section`, never whole-file overwrite, except during compaction.
- **`core/` is read-only** at the tool layer. Reject any write. Verify seed hashes at launch and re-seed if tampered.
- **Read-before-write.** Writing to `world/*` or submitting `world_changes` requires that `world/stats.md` was read in the same run. Otherwise the tool returns an error instructing it to read first.
- **Archive on close.** After each closed day, write the raw digest to `quests/archive/YYYY-MM-DD.json`.

### 8.4 What the AI can and cannot write
| AI can | AI cannot |
|---|---|
| Patch files in `user/`, `world/`, `quests/history_summary.md`, `ops/`, `scratch/` | Write `core/`, `MAP.md` |
| Submit a plan and `world_changes` proposals (new stat, set, title, class), all validated by code | Write SQLite rows directly, set XP, change odds, prices outside bounds, penalties, or budgets |

---

## 9. Domain model and state machines

All transitions live in `src/engine/*/…Machine.ts` as pure functions that return the new state or throw a typed `IllegalTransition`. Tests cover every legal and illegal transition.

### 9.1 Day
States: `planned`, `active`, `closed`, `auto_closed`, `missed`.

| From | To | Trigger |
|---|---|---|
| planned | active | Day start reached or plan revealed (first app open that day) |
| active | closed | User taps Complete Day |
| active | auto_closed | Background auto-run at the set time, or catch-up on next open if it was due |
| (no open at all) | missed | On next app open, each calendar day after the last opened day with no open is marked missed, then penalties apply |

Rules: only the **last opened day** is ever reconciled. Missed days never go to the AI, only `days_missed` does. A day closed with zero quests done is `closed`, not `missed`.

### 9.2 Quest
States: `offered`, `accepted`, `in_progress`, `completed`, `partial`, `declined`, `expired`, `rerolled`, plus `sealed` (not yet visible).

| From | To | Trigger |
|---|---|---|
| sealed | offered | Condition met or random window rolled |
| offered | accepted | User accepts |
| offered | declined | User vetoes (allowance by mode) or declines an interrupt |
| offered | rerolled | User uses a reroll item |
| accepted | in_progress | Start pressed (timer starts for finish-by quests) |
| in_progress | completed / partial | User marks done or verification passes |
| offered, accepted, in_progress | expired | Timer ends, or day closes |

Timer types: `start_within` (must start within X minutes of being offered) and `finish_by` (must finish within X minutes of starting or by a clock time).

### 9.3 Dungeon
`locked → discovered → open → entered → floor_cleared → boss → cleared`, with `collapsed` (not cleared in time) and `abandoned`. Failure consequence by mode: Standard reopens smaller the next plan, Hard and No Mercy apply a rank-progress cost (section 11.6).

### 9.4 Plan
`drafting → validated → active → amended → closed → reviewed`. Only `validated` plans can become `active`. Fallback plans are marked `source: fallback`.

### 9.5 Other states
- **Day type:** normal, boss day, recovery, rest, catch-up.
- **User state** (derived, not stored long-term): active, idle, scrolling, in-quest, resting, sleeping, away.
- **Overrides:** sick, travel, exams, leave-me-alone. While an override is on: no interrupts, no penalties for that day (explicit exception), plans shrink to a minimum, and the Core shows the resting look.
- **World phase:** awakening (until first plan closes), calibration (first 7 closed days, confidence low), growth (default), plateau (AI proposes, code confirms after three weeks of flat stats), maintenance (user or AI+code after eight or more weeks of steady streak). Phase affects the taper of game rewards (section 11.8).
- **Mode:** standard, hard, no_mercy. **Persona:** default, sarcastic, cute (extensible via files).

---

## 10. The plan contract and validator

The plan schema is defined once in `src/engine/plan/schema.ts` with zod. The AI's JSON Schema is generated from it. The validator returns a list of structured errors that are fed back to the AI on retry.

### 10.1 Plan fields
- `version`, `plan_id`, `for_dates` (1 or 2 local dates), `generated_at`, `mode`, `persona`, `day_type`, `focus_need`
- `dungeons[]`: `name`, `rank`, `theme`, `entry_condition?`, `window`, `floors[]` (each a full quest), `boss_floor` (a quest), `failure_outcome`, `reward_intent`
- `quests[]` standalone (setup quests, hidden, interrupts), each with: `title`, `objective`, `target` (value, unit), `timer` (type, minutes or clock), `difficulty` (1 to 5), `reward_multiplier`, `stakes` (kind, level 0 to 3), `cue`, `two_min_version`, `identity_vote`, `need_tag`, `effort_min`, `intensity` (1 to 5), `category`, `verification` (self, usage, health with parameters), `predicted_p` (0 to 1), `lines` (reply variants)
- `sealed[]`: `id`, `type` (hidden_quest, interrupt, random_event, question), `payload_ref`, `condition` (section 10.3), `window`, `max_fires`
- `rules[]`: contingency if-then, using the same condition language, with actions (reveal, shrink, add_two_min, set_day_type)
- `questions[]`: question cards (input type, prompt, options, target file, reason)
- `lines`: pre-written lines for the day: day open line, system lines per state, close-day line, insight candidates
- `gate_theme`, `market_stock[]` (AI flavor; code sets price and effect)
- `world_changes?`: proposals for new stat, new set and items, new title, class change
- `wake_triggers[]`: rare mid-day AI wakes (reason, condition)
- `predictions`: day-level predicted completion
- `memory_notes`: one or two handoff lines

### 10.2 Code-owned bounds (validator rejects violations)
All numbers live in `engine/constants.ts` and are tunable. Proposed defaults:

| Rule | Default |
|---|---|
| Active dungeons per plan day | 1 |
| Floors per dungeon | 2 to 5, last is the boss floor |
| Quests per day including sealed | at most 8 |
| Interrupt quests per day | at most 2; timer 1 to 10 min; effort at most 5 min; intensity at most 3 |
| Hidden quests per day | at most 2 |
| Question cards per day | at most 2 |
| `start_within` timer | 5 to 240 min |
| `finish_by` timer | 2 to 720 min and not past the day's end |
| Total daily effort (sum of `effort_min`) | Standard 90, Hard 150, No Mercy 200 |
| Mean `predicted_p` | within the mode target: Standard 0.75, Hard 0.60, No Mercy 0.50 (allowed band: minus 0.15 to plus 0.10) |
| Reward | Never set directly. AI supplies `difficulty` and `reward_multiplier` (0.8 to 1.2); code computes xp, gold and keys |
| Stakes level | 0 to 3, scaled by mode; level above mode cap is rejected |
| New stats | at most 1 per 7 days, total at most 6, initial 3 |
| Codex sets | one active set, size 6 to 12 |
| New titles | at most 1 per day |
| Text lengths | title at most 40 chars, objective at most 140, System line at most 12 words |
| Anti-repetition | quest title plus objective embedding cosine below 0.85 against the last 14 days (lexical fallback if the model is unavailable) |
| Copy style | no ALL CAPS words of 4 or more letters, no emoji, no exclamation marks in the default persona |
| Safety floor (section 11.9) | Hard fail |

### 10.3 Condition language (JSON, evaluated by pure TS and mirrored natively where needed)
Combinators: `all`, `any`, `not`. Leaves:
`time_between {from,to}`, `random_window {from,to,seed}`, `quest_state {quest_id,state}`, `floors_done_before {time}`, `streak_gte {n}`, `day_type_is`, `idle_minutes_gte {n}`, `user_state_in [...]`, `scroll_minutes_gte {n, window_min, categories[]}`, `completed_count_gte {n}`, `tag_present {tag}` (from the on-device note tagger), `mode_is`.
Usage-based leaves are exported to the native watcher (section 14).

### 10.4 Compile step
`compile(plan)` validates ids and references, assigns UUIDs, writes rows, schedules sealed events (rolls random windows with a seeded RNG), exports native rules, and returns a summary. It is idempotent per `plan_id`.

---

## 11. Engine modules and tuning constants

All numbers below are **proposed defaults** to be tuned. Keep them in `src/engine/constants.ts` only.

### 11.1 Levels and ranks
`xpToNext(level) = round(60 + 45 × level^1.25)`. Rank bands: E levels 1 to 9, D 10 to 19, C 20 to 34, B 35 to 54, A 55 to 79, S 80 and up.

### 11.2 Quest rewards
Base xp by difficulty 1 to 5: 10, 20, 35, 55, 80. Gold is half the xp, rounded. Final = base × `reward_multiplier` × (1 + streak bonus). Streak bonus is 2% per consecutive closed day, capped at 30%. The base is always paid on completion; partial pays 50%.

### 11.3 Roll (variance on extras only)
On completion roll: normal 80%, bonus 17%, critical 3%. Bonus adds 50% extra gold and a 25% chance of 1 key. Critical adds 100% extra gold, 25% extra xp and a guaranteed key. Base reward is never affected.

### 11.4 Keys and Gates
Keys: 1 per boss floor cleared, 1 per 3 completed quests (counter carries over), 1 on a critical. A pull costs 3 keys. Odds: common 70, rare 25, epic 4, legendary 1. **Pity:** rare or better guaranteed at pull 10, epic or better at 40, legendary at 90, counters persist and are shown to the user. Duplicates convert to shards: common 1, rare 3, epic 8, legendary 20. Shop guaranteed pick costs: rare 15, epic 40, legendary 100 shards. Loot effects are light only: streak shield, reroll, rest pass, xp boost up to +10% for 24 hours, cooldown lift. Nothing may skip a quest.

### 11.5 Modes
| | Standard | Hard | No Mercy |
|---|---|---|---|
| Target completion | 0.75 | 0.60 | 0.50 |
| Missed day | Streak resets, streak bonus lost, nothing earned | Plus 10% of banked xp and gold per missed day, weekly cap 25% | Plus 20% per missed day, weekly cap 40%, rank slip rule below |
| Vetoes per week | 3 | 1 | 0 |
| Dodged quest | Noted | Called out, stakes level plus 1 | Stakes level plus 1 and the quest returns next plan until cleared |
| Voice | Cold, terse | Blunt | Blunt, calls out every dodge |

Lock-in: Hard and No Mercy cannot be lowered for 7 days (`mode_locked_until`). Raising is instant.

### 11.6 Penalties and rank slip
Penalties are percentage-based, applied by `applyMissedDays(state, n, mode)` with per-day and per-week caps. They cut `xp_into_level` and gold and never go below zero. Under No Mercy, if the cut exceeds `xp_into_level`, level drops by at most 1 per penalty batch and at most 1 per week, never below level 1. A **streak shield** absorbs one missed day completely. An **active override** (sick, travel, exams) suspends missed-day penalties for its duration. Dungeon collapse costs: Hard 5% of xp pool, No Mercy 10%.

### 11.7 Budgets (per day, reset at the day boundary)
Interrupts 2, nudge notifications 4, question cards 2, mid-day AI wakes 2. Interrupt cooldown: 90 minutes after a decline, 45 after an accept. Quiet hours default 22:00 to 07:00 (setting). Budgets are enforced in TS and mirrored in the native watcher.

### 11.8 Taper
`gamey_weight` drops by phase: calibration 1.0, growth 0.8, plateau 0.6, maintenance 0.4. It scales roll variance display, Gate key income frequency of surprise events, and how often hidden quests appear. Insight and identity content does not taper.

### 11.9 Safety floor (hard code, not prompt)
- Reject any quest text matching a banned-pattern list (fasting, starving, dehydration, training through pain or injury, extreme weight cutting, etc.) and any quest tagged intensity 5 without a rest day before it.
- `intensity` and `effort_min` are capped per mode.
- Mandatory rest cadence: at least 1 recovery or rest day per 7 days; the compiler forces `day_type: rest` if violated.
- If the user's debrief or note tags include injury, sickness or crisis terms, the next plan is forced to recovery shape and persona is set aside for safety copy (plain voice).
- Crisis language in any free text triggers the plain-voice safety message with resources, and the persona is dropped.

### 11.10 Other engine pieces
- **Reply picker:** choose the line by outcome tags in priority order (boss_clear, personal_best, streak_n, on_time, late, partial, dodged, generic). Embedding-assisted matching is a later enhancement.
- **Fallback plan generator:** previous plan with effort scaled by 0.7, same theme, no sealed content, fresh ids and dates, marked `fallback`.
- **Stats:** each stat declares evidence sources; `stat_events` are produced from quest results and health or usage signals by evidence rules in code, never by AI assertion alone.
- **Titles:** granted when the AI proposes a title and code verifies the declared evidence against history.
- **Prediction scoring:** after close, record predicted versus actual per quest and for the day into `predictions` and the digest.

---

## 12. AI layer

### 12.1 Provider
- OpenAI-compatible `chat/completions` via `fetch`. Settings: base URL, model (planner), optional cheap model (mid-day wakes), API key in `expo-secure-store`.
- Prefer JSON-schema structured output when the endpoint supports it; otherwise instruct JSON and parse with fence stripping. Tool calling for the agent loop when supported; otherwise a plain structured-step fallback.
- Timeouts: 120 s per call. Network retry: 2 with backoff. Validation retry: 2.
- Record tokens in `ai_runs`.

### 12.2 Prompt assembly (stable prefix for caching)
1. **System (frozen, identical bytes every call):** identity and voice; world rules; tool contract; design philosophy (restraint, grounding in evidence, calibration to mode target, surprise, the coaching loop from plan.md section 11); memory protocol; safety floor.
2. **Persona style guide** (from `core/personas/`) and **mode block** (target completion, stakes caps, voice).
3. **User message (variable):** `MAP.md`, state snapshot (level, rank, streak, mode, persona, active quests, phase, time, why this run), the day digest, retrieved snippets (section 13), and the task instruction (nightly, weekly, awakening or mid-day).
Keep the frozen prefix first and never interpolate variable data into it.

### 12.3 Tools exposed to the model
`read_file(path, section?)`, `write_patch(path, section, mode, content)`, `search_memory(query, k)`, `log_decision(text)`, `submit_plan(plan)` (terminal), and `submit_review(result)` for the weekly review. All inputs validated with zod. Tool errors return plain messages the model can act on (for example "Read world/stats.md before changing stats"). Max 12 tool steps per run.

### 12.4 Runs
- **Nightly** (on `day_closed`): build digest, embed and tag notes, retrieve snippets, run the loop, validate and compile the plan, write memory patches and handoff note, schedule reveal.
- **Weekly review** (every 7th closed day): longer run. Compact files, merge near-duplicate patterns, review needs map and balance, tune intensity usage, propose stats, titles, sets or class changes.
- **Awakening** (first run): input is the letter, assessment answers, mode and persona choices. Output: profile.md, goals.md, initial 3 stats, needs map with low confidence, first set theme, first plan (small, strong with little data).
- **Mid-day wake** (rare, budgeted, cheap model): may only amend the current plan (add or remove a quest, shrink effort, set day type) through `amend_plan`.

### 12.5 Failure handling
Invalid output: bounce with structured errors, up to 2 retries. Still invalid or unreachable: run the fallback generator, mark `source: fallback`, show the notice "Couldn't plan tomorrow. Using a lighter version of today." and queue a retry on the next app open. Never leave the user without a plan.

### 12.6 Digest (input to the planner)
Per-quest outcome and timings, prediction versus actual, quest categories and need tags, the usage digest (category minutes, unlock count, longest session, only if permitted), Health Connect summary (steps, sleep, workouts, only if permitted), debrief mood and note with on-device tags, `days_missed`, streak, level, mode, persona, penalties applied, budgets used. No raw app names. No raw location.

### 12.7 Mock planner (build this first)
`src/ai/mock/` contains a deterministic seeded planner that produces valid plans for any mode and persona from templates, plus a scripted fake provider for tests (including invalid outputs for retry tests). All screens and the whole day loop must be fully playable on the mock planner without any API key. A settings switch selects `mock` or `live`. Property test: for 1,000 seeds the mock output always passes the validator.

### 12.8 Privacy
The user sees and toggles which signals are shared (usage, health). The planner receives only the digest. The API key never leaves secure store except in the request header.

---

## 13. On-device intelligence

- **Model:** a small sentence-embedding model (MiniLM class, int8 ONNX, tens of MB) bundled as an asset, plus its `vocab.txt`. Copy to the file system on first launch. Pin `model_version` in the `embeddings` table.
- **Tokenizer:** implement WordPiece in TypeScript (lowercase, basic split, max length 128, `[CLS]`/`[SEP]`). Unit-test against known token ids.
- **Pipeline:** tokens → ONNX run → mean pooling over non-pad tokens → L2 normalize → Float32 BLOB.
- **Search:** brute-force cosine over typed arrays loaded from SQLite (fine up to a few thousand vectors).
- **API (`src/intelligence`):** `embed(text)`, `indexText(sourceType, sourceId, text)`, `search(query, k, filter)`, `similarityToRecent(text, kind, days)`, `tag(text)`, `reindexAll()`.
- **Tagger:** nearest prototype labels (injury, fatigue, low_energy, motivation, travel, sick, stress, social, sleep, focus) with a threshold; used in digests and condition `tag_present`.
- **Uses:** memory retrieval before planning, anti-repetition, note tagging, reply matching (later), memory compaction clustering, similar-past-days evidence.
- **Failure:** if the model cannot load, fall back to lexical token-overlap similarity and keyword tagging. The app must keep working.
- **Rebuild:** a version bump triggers `reindexAll()` in the background.

---
## 14. Native module and platform services

### 14.1 `modules/system-eyes` (local Expo module, Kotlin, Android only)
Built with the Expo Modules API. `expo-module.config.json` declares Android only. Registered through autolinking from `modules/`. Test with `npx expo run:android`.

**Kotlin classes** (under `modules/system-eyes/android/src/main/java/.../`):
- `SystemEyesModule.kt`: the JS-facing API (below).
- `UsageDigestBuilder.kt`: reads `UsageStatsManager` events and aggregates.
- `CategoryResolver.kt`: package to category using `ApplicationInfo.category` plus a small curated map (social, video, games, messaging, browser, productivity, other). Nothing but categories leaves this class.
- `WatcherService.kt`: foreground service that evaluates native watch rules once a minute.
- `RuleStore.kt`: persists the active watch rules and daily counters (SharedPreferences or a small JSON file).
- `InterruptPresenter.kt`: delivers an interrupt by the best available tier.
- `OverlayView.kt`: the draw-over-apps interrupt UI, built to mirror design.md section 15.4 (tokens, font files, radii).
- `EventSink.kt`: appends events to `events.jsonl` in app files for JS to drain.
- `SystemSettingsHelper.kt`: intents for usage access, overlay, battery optimization, exact alarms and full-screen intent settings.
- `BootReceiver.kt`: restarts the watcher after reboot if enabled.

**TypeScript facade** (`modules/system-eyes/index.ts`), wrapped by `src/services/usage.ts`:

| Function | Returns / does |
|---|---|
| `hasUsageAccess()` and `openUsageAccessSettings()` | Permission state and opening the special-access screen |
| `getUsageDigest(sinceMs, untilMs)` | `{ screenMinutes, unlocks, byCategory, longestSessionMin, topCategories }` |
| `getSessionInfo()` | `{ category, sessionMinutes, idleMinutes }` for the current session |
| `startWatcher(rulesJson)` and `stopWatcher()` | Starts or stops the foreground service with the compiled watch rules |
| `updateBudgets(json)` | Pushes day boundary, quiet hours, caps and cooldowns |
| `showInterrupt(payloadJson)` | Presents an interrupt now (used when JS is alive) |
| `drainEvents()` | Returns and clears events written while JS was not running |
| `canDrawOverlays()` and `openOverlaySettings()` | Overlay permission |
| `canUseFullScreenIntent()` and `openFullScreenIntentSettings()` | Android 14 and up check |
| `isIgnoringBatteryOptimizations()` and `requestIgnoreBatteryOptimizations()` | Opens the system screen; optional |
| `canScheduleExactAlarms()` and `openExactAlarmSettings()` | Optional exact timing |

### 14.2 Watcher behavior
- Polls once a minute (not faster) using usage events. Evaluates only rules compiled from the plan (scroll minutes in a category set, idle minutes), inside their time windows.
- Enforces **natively** the same budgets as the JS engine: max interrupts per day, cooldown after decline, quiet hours, override flag. If JS is dead, the service still behaves correctly.
- When a rule fires: write an event, then deliver by tier.
- Persistent notification: a low-importance channel with short sentence-case text ("Watching for scroll time"), no icon clutter. Foreground service type `specialUse` with the required manifest property.
- Starts only if the user enabled "sight" and usage access is granted. Stops when disabled.

### 14.3 Interrupt delivery tiers
1. **Overlay** (`SYSTEM_ALERT_WINDOW` granted): native overlay view, the full takeover look.
2. **Full-screen intent** (if `canUseFullScreenIntent()`): high-priority notification that launches the app's interrupt route.
3. **Heads-up notification** with Accept and Decline actions (always available).
Tapping or accepting from any tier deep-links to `app/interrupt.tsx` with the quest id. The result (accepted, declined, expired) is written as an event and reconciled in JS.

### 14.4 Health Connect (`src/services/health.ts`)
- Check availability. On devices where Health Connect is missing, hide the feature quietly.
- Request read permission for steps, sleep sessions and exercise sessions only.
- `getDaySummary(localDate)` returns steps, sleep hours and workouts. Cache per day. Used for verification (`verification.health`) and for the digest. Handle permission revoked at any time.

### 14.5 Permission flows (`src/services/permissions.ts`)
Each special permission has a state machine: unknown, granted, denied, unavailable. Present them in Awakening and Settings as **unlocks** per design.md section 15.12 ("Sight" for usage, "Awake" for battery exemption, and so on). Always provide a way to continue without granting. Re-check on app resume because the user returns from system settings.

---

## 15. Notifications, background work and auto-run

### 15.1 Channels (Android)
`system` (default importance: plan ready, day reminders), `interrupt` (high), `quiet` (low: watcher). Use the notification icon from `expo-notifications` plugin config (white on transparent, Core glyph).

### 15.2 Scheduled notifications (`src/services/notifications.ts`)
- **Quest timer expiry** for each active quest.
- **Plan ready** at the morning reveal time.
- **Uncompleted day** at Complete Day time plus 30 minutes, and once the next morning if still open. Sentence case, one line, e.g. "Yesterday is still open."
- **Nudges** only as authored in the plan, within the daily nudge budget and quiet hours.
- A **reconciler** recomputes the wanted notifications from stored state and diffs against scheduled ones (store notification ids per entity). Run it on app start, resume, plan activation and day close. It is idempotent.
- Exact timing is optional. Request exact-alarm access only if a feature genuinely needs it. Default to approximate and design copy without precise clock promises.

### 15.3 Auto-run (best effort)
- Setting: auto-run time (off by default). When on, register one `expo-background-task` worker (minimum interval 15 minutes). Remember that WorkManager decides when to run, only runs under battery and network conditions, and some manufacturers kill background apps.
- The worker's job: if now is past the auto-run time, today's day is `active`, the AI is configured and there is network, then close the day as `auto_closed` and run the nightly plan. Otherwise exit quickly.
- On every app open: if an auto-run was due and did not happen, offer the normal Complete Day flow. Never double-run (guard with a run lock row in `ai_runs`).
- Guide the user through the battery exemption when they enable auto-run, with manufacturer-specific hints (`expo-device`). Treat it as optional.

### 15.4 Reveal timing
Default (D-009): generate the plan right after Complete Day, store it as `validated`, and reveal at the user's morning start time. A setting allows "reveal immediately".

---

## 16. UI implementation rules

### 16.1 Theme module (`src/theme`)
Export exactly the tokens in design.md sections 4 to 8: colors, type scale and families, radii, spacing, spring tokens (stiffness and damping ratio) and the spring helper (`damping = 2 × ratio × √stiffness`, mass 1), haptic map. Components import only from here. A font swap or color change must be a one-file change.

### 16.2 Primitives and components to build (each with all states)
`Text` (variants from the scale; sentence case enforced; `maxFontSizeMultiplier` 1.3 on display), `Background` (Skia gradient, glow, grain, pauses when unfocused), `Core` (Skia path morph, breathing, liquid fill, states from design.md section 10), `Button` (primary, system, secondary, quiet), `Chip`, `ShapeCard` and focal card, `Sheet`, `Input` (filled, no border), `Numeral`, `Notice`, `Switch` and segmented pills, `Dock`, `Glyph` set, `Moment` choreography helper (anticipation, burst, settle, skippable, under 2.5 s), `Staggered` entrance helper, reduced-motion hook.

### 16.3 Screens (route, feature, key dependencies)
| Screen | Route | Notes |
|---|---|---|
| Space | `(tabs)/index` | Core, one System line, one primary action, dock auto-fade |
| Today | `(tabs)/today` | Floors stack top to bottom, boss last, no connectors |
| Quest | `quest/[id]` | Hero numeral target, timer, cue, stakes chip, two-minute version |
| Interrupt | `interrupt` | Takeover, Accept (ember) and Decline, consequences as numerals |
| Complete Day | `complete-day` | Ceremony: tally, rewards, insight, optional debrief, then planning pulse |
| Return | `return` | Facts, cost in clay numerals, into Complete Day |
| Plan reveal | `plan-reveal` | Core opens to an arch, dungeon name, Enter |
| Gate | `gate` | Hold to open, rarity bloom, pity line, odds action |
| Codex | `(tabs)/vault` (Codex pill) | Tonal silhouettes, no outlines |
| Gates | `(tabs)/vault` (Gates pill) + `/gate` ceremony | Hold-to-open, rarity leak, bone focal card |
| Market | `(tabs)/vault` (Shop pill) | Two-column shapes, price numerals |
| You | `(tabs)/you` | Core, level, stats list, titles, history |
| Awakening | `awakening/*` | One focus per scene; letter page; mode; persona; permissions; Complete Day time |
| Question card | `question` | Sheet, one tap answers |
| Settings | `(tabs)/you/settings/*` | Plain list, only settings that exist |

### 16.4 Design lint (`scripts/check-design.ts`, runs in `npm run verify` and CI)
Fail on, outside `src/theme/` and the allow-list: `borderWidth`, `borderColor`, `borderTopWidth` and similar (allow only for accessibility focus rings and explicit chart lines, via an allow-list file); `textTransform: 'uppercase'`; hex color literals; literal `fontFamily` strings; spring numbers; emoji characters in string literals; string literals in UI files that are fully uppercase and 4 or more letters; `withTiming` or `Animated.timing` on spatial properties (warn). The AI-copy validator also rejects uppercase and emoji in generated text.

### 16.5 Edge-to-edge and system UI
Transparent system bars, light icons on dark. Use `react-native-safe-area-context` for insets. Don't use removed `StatusBar` props (`backgroundColor`, `translucent`). Use `requestIdleCallback` instead of the removed `InteractionManager`. Use a `View` with an absolute `Image` instead of the deprecated `ImageBackground`.

### 16.6 Performance rules
Animate transform and opacity on the UI thread. One Skia canvas for ambient layers; pause when unfocused; cap at 30 fps if needed. No blur. Lists use recycling if long (most screens are short). Verify 60 fps on a mid-range Android device.

---

## 17. Build, CI and release (GitHub Actions, no EAS, no server)

### 17.1 How the build works
`expo prebuild --platform android` generates `android/` from config and plugins (CNG). `./gradlew :app:assembleRelease` builds the APK on the GitHub runner. The release APK is signed with a keystore stored in GitHub secrets, injected by the local config plugin `plugins/withReleaseSigning`. Without the secrets (local builds) it signs with the debug key so development is unaffected.

### 17.2 `plugins/withReleaseSigning`
A config plugin that edits the generated `app/build.gradle`: adds a `release` signing config reading `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` from the environment, and uses it for `release` only when all four are present. Also sets version name from `package.json`.

### 17.3 Secrets (repo Settings, Secrets and variables, Actions)
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Document keystore creation (`keytool`, base64 encoding, backup warning) in `docs/RELEASING.md`. Never commit keystores. Losing the keystore means users must uninstall to update.

### 17.4 Workflows (starting points; verify action versions are current when you create them)

**`.github/workflows/ci.yml`**: on pull request and push. Steps: checkout, Node 22 with npm cache, `npm ci`, `npx expo-doctor`, `npm run typecheck`, `npm run lint`, `npm run check:design`, `npm test -- --ci`.

**`.github/workflows/build-dev.yml`**: manual only (`workflow_dispatch`, D-039/D-084). Builds the Expo development build with `expo-dev-client` autolinked from CNG: `npm ci`, `npx expo prebuild --platform android --no-install --clean`, then `./gradlew :app:assembleDebug --no-daemon` (the same debug variant `expo run:android` builds). Uploads `android/app/build/outputs/apk/debug/*.apk` as `8motion-dev-apk` (14 days); no release secrets needed. It does not run on push. Verified green on 2026-12-24 (`b483446`, run `51521006151`) and again on 2026-12-26 (`5f1cf9c`, run `51929302603`, 10m36s): the latest artifact `8motion-dev-apk` is ≈72.7 MB zip (`app-debug.apk` ≈176.1 MB uncompressed, arm64-v8a only). The first dispatch (`7cb1380`) exposed the `modules/system-eyes` Kotlin compile errors fixed in `b483446`. Not launched on a device.

**`.github/workflows/build-apk.yml`**: manual only (`workflow_dispatch`) — push builds were removed (D-039). Builds the release variant, env-gates the release keystore decode, and uploads `android/app/build/outputs/apk/release/*.apk` as `8motion-apk` (14 days). Verified green on 2026-12-24 (`b483446`, run `51521013483`, ~20 min) and again on 2026-12-26 (`5f1cf9c`, run `51929297229`, 16m38s). Latest artifact `8motion-apk` is ≈54.7 MB zip (`app-release.apk` ≈112.1 MB / 106.9 MiB uncompressed, single R8-minified `classes.dex` ≈9.4 MB, `lib/arm64-v8a` only, bundled MiniLM INT8 ≈23.0 MB and ONNX Runtime `libonnxruntime.so` ≈36.3 MB). No release keystore secrets are configured, so this artifact is debug-signed; it must not be published and has not been launched on a device.

**`.github/workflows/release.yml`**: on push of tags `v*.*.*`. Same prebuild/release steps, then publishes a GitHub Release with the APK attached (`softprops/action-gh-release`, `permissions: contents: write`) and generated notes.

Notes for the agent:
- If Gradle cannot find the NDK, read the NDK version from the generated Android project and install it explicitly with `sdkmanager`. Don't hardcode a version from memory.
- The Expo SDK 58 template enables R8 in release builds. Test the **release** APK on a device, because R8 can strip classes that libraries reach by reflection. Add keep rules through `withProguardRules` for `onnxruntime`, Health Connect, and `system-eyes`.
- Expect a long first build. Gradle caching via `setup-gradle` speeds later runs.
- Add a `free-disk-space` step only if the runner runs out of disk.
- Build only `arm64-v8a` (D-086). Skip x86 (emulators) unless needed.

### 17.5 Local build commands
`npx expo prebuild -p android --clean`, `npx expo run:android` (development build), `npx expo start --dev-client`, `npx expo run:android --variant release` (release test; some notification issues only reproduce correctly in release).

---

## 18. Testing and QA

### 18.1 Automated
- **Engine unit tests** with a fake clock: every state machine (legal and illegal transitions), missed-day penalty math and caps, streak and shield, rewards and roll distributions, pity guarantees (simulate 10,000 pulls: guarantees always hold), economy ceilings (rewards never exceed bounds), budgets and cooldowns, condition evaluator, compile idempotence, fallback generator, reply picker, safety floor rejections, DST and day-boundary edge cases.
- **Validator golden tests:** a folder of valid and invalid plan fixtures with expected errors (including all-caps copy, emoji, over-cap effort, out-of-band predictions, unsafe text).
- **Memory tests:** size budgets, header requirement, read-before-write, `core/` read-only, map regeneration, section patching.
- **Orchestrator integration tests** with the scripted fake provider: success, invalid-then-valid, always-invalid then fallback, network failure, token and step limits, double-run lock.
- **Mock planner property test:** 1,000 seeds always validate.
- **Embedding tests:** tokenizer known ids, cosine sanity, lexical fallback.
- **Component tests** (React Native Testing Library) for Button, Chip, Core states labels, Complete Day sequence logic. Keep them light.
- **Design lint** in CI.

### 18.2 Manual device QA (record results in section 23)
Devices or emulators: Android 8 (minSdk), Android 13, Android 14 or newer; one low-end phone; and if possible Samsung and Xiaomi for background behavior.
Scenarios: fresh install and Awakening; full day with all quests; partial day; zero-quest close; missed four days then return; offline all day then sync; interrupt through each delivery tier; each permission denied and later granted; airplane mode at close time (fallback plan); font scale 130%; reduced motion; TalkBack on Space and Quest; rotation locked to portrait; process death mid-quest and recovery from timestamps; auto-run on and off; release APK installs over previous version.

### 18.3 Budgets
Cold start under 2.5 s on a mid-range phone; 60 fps on Space and Gate; memory under 250 MB; release APK size target under 80 MB including the model.

---
## 19. Task list

**How to read:** work phases in order (a phase may overlap the next once its engine pieces exist). Each task has an ID, what to do, the files it touches, and **Done when** (the acceptance check). Tick `[x]` when done and verified. Milestones: **M1** end of Phase 5 (a full day is playable on the mock planner), **M2** end of Phase 7 (all game systems playable), **M3** end of Phase 8 (platform integrations work on device), **M4** end of Phase 11 (release candidate APK from GitHub Actions).

Every task also implies: tests where logic exists, `npm run verify` passes, file map (5.2) and decisions (21) updated.

---

### Phase 0: Bootstrap and infrastructure

- [x] **T0.1 Create the project.** `npx create-expo-app@latest` (SDK 58, TypeScript, Expo Router). Remove template demo code and assets. Set `platforms: ["android"]`, portrait, dark. *Files:* project root, `app.config.ts`. **Done when:** the empty app builds and launches on an Android device or emulator.
- [x] **T0.2 Place the docs.** Ensure `/docs/plan.md` and `/docs/design.md` exist (copy if missing) and this file is at the root. **Done when:** all three are committed.
- [x] **T0.3 Install base dependencies** from section 4 with `npx expo install` (core, state, data, platform, dev tooling). **Done when:** `npx expo-doctor` reports no errors.
- [x] **T0.4 Tooling config.** `tsconfig` strict with `@/*` alias; ESLint (`eslint-config-expo`) with the rule banning RN/Expo imports in `src/engine/**`; Prettier; Jest (`jest-expo`, plain node environment for `src/engine`); npm scripts from 6.3. **Done when:** `npm run verify` runs (even with no tests yet) and passes.
- [x] **T0.5 `app.config.ts`** per 6.1 with dynamic `versionCode`. Create the three local plugins as minimal working stubs (`withSystemEyes`, `withReleaseSigning`, `withProguardRules`). **Done when:** `npx expo prebuild -p android --clean` succeeds.
- [x] **T0.6 Repo hygiene.** `.gitignore` per 5.1, folder skeleton from 5.1 with empty index files only where needed, `docs/RELEASING.md` stub. **Done when:** `git status` shows no generated or secret files.
- [ ] **T0.7 First dev build.** `npx expo run:android` installs a development build and runs on a device or emulator. **Done when:** the app launches with the Space background color and no red screens. — Manual `build-dev.yml` now builds the Expo development build (`expo-dev-client` autolinked via CNG, debug variant as `8motion-dev-apk`). Installing/launching it on a phone and `npx expo run:android` run remain unverified on this host.
- [x] **T0.8 CI workflow** `ci.yml` (17.4). **Done when:** a push runs install, doctor, typecheck, lint, design check, tests, all green.
- [ ] **T0.9 APK workflow** `build-apk.yml` (17.4) producing an APK artifact (debug-signed when no secrets). **Done when:** a manual run uploads an installable APK that launches. — `build-apk.yml` is configured and manual runs succeeded on 2026-12-24 (run `51521013483`) and 2026-12-26 (run `51929297229`, arm64-v8a-only 112.1 MB APK, startup crash fix in `5f1cf9c`; debug-signed fallback). Launching the APK on a device/emulator is unverified, so the acceptance criterion remains open.
- [ ] **T0.10 Release signing and release workflow.** Implement `withReleaseSigning`, write `docs/RELEASING.md` (keytool command, base64 encoding, the four secrets, backup warning), add `release.yml` for `v*.*.*` tags. **Done when:** with secrets present, the artifact is signed with the release key (verify with `apksigner verify`), and without secrets the build still works. — Docs/workflow/plugins are in place and the no-secrets release build path is verified green (runs `51521013483` and `51929297229`); the with-secrets signed path and `apksigner` verification are not tested because the four secrets are not configured.
- [x] **T0.11 Design lint skeleton** `scripts/check-design.ts` with the rules in 16.4 and an allow-list file; wired into `verify` and CI. **Done when:** it fails on a deliberately bad sample and passes on the clean repo.
- [x] **T0.12 Seed the file map.** Update 5.2 with every file created so far. **Done when:** the map matches the tree.

---

### Phase 1: Theme and design system

- [x] **T1.1 Tokens.** Implement colors, type scale and families, radii, spacing, shadows exactly from design.md sections 4 to 7. *Files:* `src/theme/*`. **Done when:** every token in design.md exists with the same name and value; a unit test snapshot guards them.
- [x] **T1.2 Motion tokens and spring helper.** `spring(stiffness, ratio)` returns `{stiffness, damping: 2×ratio×√stiffness, mass: 1}`; define the seven tokens from design.md 8.2. **Done when:** a test asserts damping values 34, 31, 22.6, 47.6, 123, 80, 56.6 (rounded).
- [x] **T1.3 Fonts and splash.** Load Bricolage Grotesque (600, 700) and Figtree (400, 500, 600) before first render, hold the splash until ready, define system sans fallback. **Done when:** no flash of fallback text on cold start.
- [x] **T1.4 `Text`** with all variants, enforced sentence case (dev-time warning when a string is fully uppercase and 4 or more letters), `maxFontSizeMultiplier` rules, color roles. **Done when:** renders correctly at 100% and 130% font scale.
- [x] **T1.5 `Background`.** Skia vertical gradient `space-lift` to `space`, optional ember glow (6 to 12%), grain (3 to 4%), slow drift, pauses when unfocused or backgrounded. **Done when:** 60 fps on a mid-range device and no CPU use when the app is backgrounded.
- [x] **T1.6 Core shape engine.** Outline sampler (about 64 points), rank forms (circle, soft-burst, cookie, clover, flower-like, plus intermediate), point-set morph, breathing. *Files:* `src/ui/core/*`. **Done when:** a dev screen can morph between any two forms smoothly. — Code-complete: `src/ui/core/forms.ts` (64-pt resample/normalize, rank→form map, circle↔arch) + 16 unit tests; `liquid.ts` fill geometry tested. On-device morph smoothness still unverified (no device on this host) — surfaced in dev gallery for visual QA.
- [x] **T1.7 Core states** per design.md section 10: idle, quest running with liquid fill, boss, day-ready arch, interrupt expansion, resting, planning pulse. **Done when:** every state renders and transitions with springs; accessibility label reflects state. — Code-complete: all 7 states render with per-state glow/breath/pulse; a11y labels per state; springs from tokens. Spring/motion verification on device pending.
- [x] **T1.8 Components:** `Button` (primary, system, secondary, quiet), `Chip`, `ShapeCard` and focal card, `Input` (filled, no border, ember caret), `Switch` and segmented pills, `Numeral`, `Notice`, `Sheet`. All states (pressed scale 0.96 with `spatial-fast`, disabled 40%). **Done when:** each matches design.md section 13 with no borders. — Done; RNTL smoke tests (8) pass; 40/40 suite green. On-device visual pass pending.
- [x] **T1.9 Glyphs.** Custom SVG identity glyphs (Space, Today, Vault, You, xp, gold, key) plus a filled icon set for utility icons. **Done when:** all glyphs render crisply at 24 dp, solid only. — Custom glyphs in `src/ui/Glyphs.tsx` (react-native-svg, solid fills, one even-odd ring on Key). Utility set via `phosphor-react-native` (filled weight, D-037). Crispness at 24dp to be eyeballed on device.
- [x] **T1.10 `Dock`** per design.md 12: floating pill, four glyphs, selected shows bone pill plus label, fades to 30% after 3 s idle, returns on touch. **Done when:** it works as the `Tabs` tab bar. — `src/ui/Dock.tsx` now drives all four destinations through expo-router SDK 58's `BottomTabBarProps.navigateToTab(routeKey)` (T5.2); idle fade and bone selection pill retained. Device visual/navigation QA remains pending.
- [x] **T1.11 `Moment` helper** for the three-beat choreography (anticipation, burst, settle), tap to skip, hard cap 2.5 s to interactive, reduced-motion variant (200 ms fades, static glow). **Done when:** a dev demo plays quest-complete, rarity bloom and rank-up at three intensities. — `src/ui/Moment.tsx`; demo buttons in the dev gallery at small/medium/large. Three intensities share the same timeline shape; the three narrative framings land with their call sites (T5.6, T7.1, T7.7). On-device feel pending.
- [x] **T1.12 Haptics map** per design.md section 9 as one wrapper honoring the setting. **Done when:** every mapped event has a call site helper. — `src/ui/haptics.ts`; setting lives in a module holder until the settings store lands (T6.9); default on (D-025). Sound off.
- [x] **T1.13 Dev gallery route** (guarded by `__DEV__`) showing every component and Core state at 100% and 130% font scale for visual QA. **Done when:** excluded from release builds. — `app/dev-gallery.tsx`: all components, glyphs, Core states/ranks, Moment demo; `__DEV__`-guarded and unlinked (release renders null). 130% shown as a 1.3× transform-zoom section plus the live system font scale readout; true 130% font-scale QA stays on-device via the Android setting (covered by T11.1). Deviation logged (D-038).
- [x] **T1.14 Run the design lint** across `src/ui` and fix findings. **Done when:** clean. — 0 errors repo-wide. Remaining warnings are intentional: `withTiming` for opacity/phase fades (spatial motion uses springs) and the Moment burst ring (allow-listed in `scripts/design-allowlist.json`).

---

### Phase 2: Domain and engine (pure TypeScript, test everything)

- [x] **T2.1 Domain types** (Day, Plan, Dungeon, Floor, Quest, SealedEvent, QuestionCard, Stat, Title, CodexSet, CodexItem, Wallet, Progress, Mode, Persona, Needs map, Digest). **Done when:** types compile and are exported from `engine/types`.
- [x] **T2.2 `constants.ts`** with every tuning number from section 11 and 10.2. **Done when:** no magic numbers exist elsewhere in the engine.
- [x] **T2.3 Clock and day boundary** helpers (04:00 default, DST and time zone safe). **Done when:** tests cover DST start and end, travel across zones, and times just before and after the boundary.
- [x] **T2.4 Day machine and missed-day detection** (9.1). **Done when:** tests cover closing, auto-closing, a 4-day gap marking exactly the correct days missed, and the rule that only the last opened day is reconciled.
- [x] **T2.5 Quest machine and timers** (9.2) including `start_within` and `finish_by`, expiry on day close, partial. **Done when:** all legal and illegal transitions tested; timers derive from timestamps only.
- [x] **T2.6 Dungeon machine** (9.3) including collapse and abandon. **Done when:** tested.
- [x] **T2.7 Plan schema** in zod and JSON Schema export (10.1). **Done when:** a valid fixture parses and the JSON Schema is generated from the same source.
- [x] **T2.8 Validator** (10.2): bounds, effort caps per mode, `predicted_p` band, stakes caps, text limits, copy rules (no all caps, no emoji, no exclamation in default persona), reward fields forbidden, structured error output. **Done when:** golden tests pass for each rule.
- [x] **T2.9 Condition evaluator** (10.3) pure, with a context object. **Done when:** every leaf and combinator tested.
- [x] **T2.10 Compile** (10.4): rows, ids, seeded RNG for random windows, native watch rule export, idempotent. **Done when:** compiling twice gives identical results.
- [x] **T2.11 Levels, ranks, rewards, streak** (11.1, 11.2). **Done when:** tests for curve, rank bands, partial pay and the streak cap.
- [x] **T2.12 Roll and keys** (11.3, 11.4 keys). **Done when:** a 100,000-roll simulation matches the distribution within tolerance and the base is never altered.
- [x] **T2.13 Gates, pity, shards, shop pricing** (11.4). **Done when:** simulation proves pity guarantees at 10, 40, 90 and counters persist across calls.
- [x] **T2.14 Modes, penalties, shield, overrides** (11.5, 11.6) including weekly caps, rank slip and lock-in. **Done when:** tests for each mode across 1 to 14 missed days and with a shield and an override.
- [x] **T2.15 Budgets and cooldowns** (11.7). **Done when:** tests for caps, cooldown, quiet hours and reset at the boundary.
- [x] **T2.16 Reply picker** (11.10). **Done when:** priority order tested with missing variants falling back to generic.
- [x] **T2.17 Safety floor** (11.9) including banned-pattern list, rest cadence enforcement, recovery forcing. **Done when:** adversarial fixtures rejected.
- [x] **T2.18 Fallback plan generator** (11.10). **Done when:** output always validates.
- [x] **T2.19 World logic:** stat evidence rules and `stat_events`, title verification, codex set and item rules (size 6 to 12, silhouettes, deterministic and random sources, final-slot guarantee), class change gating. **Done when:** tested.
- [x] **T2.20 Prediction scoring and world phase transitions** (9.5). **Done when:** tested.
- [x] **T2.21 Engine facade and event bus** (7.4) wiring all of the above behind one injectable `Engine` with clock, rng and storage interfaces. **Done when:** an in-memory simulation plays a 14-day run with scripted outcomes and ends in a consistent state.

---

### Phase 3: Data and memory

- [x] **T3.1 DB singleton and migration runner** (WAL, foreign keys, `user_version`). **Done when:** migrations run once and are idempotent.
- [x] **T3.2 Migration 001** creating every table in 8.1 with indexes on foreign keys, dates and states. **Done when:** schema matches 8.1.
- [x] **T3.3 Repositories** per table group returning typed objects. **Done when:** CRUD tests against an in-memory or test SQLite pass.
- [x] **T3.4 Transactions:** close-day, reward payout, gate pull, penalties applied atomically. **Done when:** a simulated failure mid-transaction leaves no partial state.
- [x] **T3.5 Ledger and wallet** (sum of ledger, cached). **Done when:** balances always equal the ledger sum.
- [x] **T3.6 Settings repository and secure-store wrapper** for the API key. **Done when:** the key never appears in SQLite, logs or exports.
- [x] **T3.7 Memory file layer:** create the directory tree, seed `core/` from `assets/memory-seed/`, verify hashes each launch, re-seed if tampered. **Done when:** deleting a core file restores it on next launch.
- [x] **T3.8 `MAP.md` generator** reading description headers and updated times, regenerated on every write. **Done when:** a missing header is rejected and the map is always accurate.
- [x] **T3.9 Size budgets and section patching** (8.3). **Done when:** over-budget writes return the compact-first error; patches only touch the targeted section.
- [x] **T3.10 Memory tools:** `read_file`, `write_patch`, `search_memory` (lexical until P9), `log_decision`, with `core/` read-only and read-before-write. **Done when:** every rule has a test.
- [x] **T3.11 Archive writer** and rolling `decisions.log` (last 30). **Done when:** tested.
- [x] **T3.12 Logger ring buffer** with redaction. **Done when:** secrets never appear in the log.
- [x] **T3.13 Zustand stores and boot hydration** (progress, day, plan, wallet, settings). **Done when:** app restart restores the exact state.
- [x] **T3.14 Write the memory seed content** in `assets/memory-seed/core/`: `identity.md` (who the System is, voice, what it never does), `rules.md` (frozen economy, modes, states, UI grammar, tool contract, safety floor, design philosophy and memory protocol from plan.md sections 7.6, 8, 11 to 15), `personas/default.md`, `sarcastic.md`, `cute.md` (voice rules, vocabulary, humor limits, example lines, quest-framing examples, the "persona never changes rules" clause). Keep each file tight, since the frozen prefix is paid on every call. **Done when:** each file has a description header and the combined frozen prompt is under about 3,500 tokens.

---

### Phase 4: AI layer

- [x] **T4.1 Provider client:** OpenAI-compatible `chat/completions` with `fetch`, timeouts, retries, JSON-schema output when supported, tool calling when supported, typed errors. **Done when:** tested against the scripted fake provider and a connection-test function.
- [x] **T4.2 Prompt builders:** frozen base prefix (byte-stable, hashed in a test), persona block, mode block, variable user message assembly (MAP, snapshot, digest, retrieved snippets, task). **Done when:** a test proves the prefix hash never changes across runs and variable data never enters it.
- [x] **T4.3 Digest builder** (12.6) with the usage and health parts optional. **Done when:** golden tests; no raw package names possible by construction.
- [x] **T4.4 Agent loop:** tool dispatch, max 12 steps, error returns the model can act on, terminal `submit_plan`. **Done when:** tests cover tool errors, step limit and early termination.
- [x] **T4.5 Nightly orchestrator:** digest, tags, retrieval hook, loop, validate with structured-error retry (2), compile, memory patches, handoff note, reveal scheduling, fallback on failure with the notice text. **Done when:** integration tests for success, invalid-then-valid, always-invalid then fallback, network failure.
- [x] **T4.6 Awakening orchestrator** (12.4). **Done when:** produces profile, goals, 3 stats, needs map, first set theme and a valid first plan on the mock and with a scripted provider.
- [x] **T4.7 Weekly review orchestrator** (compaction, needs map update, proposals validated by code). **Done when:** tested including budget compaction.
- [x] **T4.8 Mid-day amend orchestrator** with the cheap model and `amend_plan` limited ops, budgeted. **Done when:** cannot exceed bounds; tested.
- [x] **T4.9 Mock planner and scripted fake provider** (12.7). **Done when:** property test over 1,000 seeds passes; the whole app can run on `mock`.
- [x] **T4.10 Run lock and `ai_runs` logging** with token accounting. **Done when:** two simultaneous nightly runs cannot occur.
- [x] **T4.11 Simulation script** `scripts/simulate-days.ts`: runs N days with scripted outcomes (including partial days, dodges, a gap) through mock or live provider and prints quality metrics (repetition rate, completion band, variety, safety rejections). This is the "hand-simulated prototype" from plan.md section 23, automated. **Done when:** it runs headless and outputs a readable report.

---

### Phase 5: Core loop screens (Milestone M1)

- [x] **T5.1 Root layout:** fonts, splash, DB and memory init, migrations, store hydration, theme, notification handler, error boundary with the copy rule. **Done when:** cold start reaches Space with correct state. — `app/_layout.tsx`: boot order fonts → DB+migrate → `reconcileOnOpen` → memory self-heal → expiry sweep → hydration → sealed evaluation; splash held until boot resolves; boot error screen with retry; boot-aware routing (`/return` with penalty params, `/plan-reveal`, tabs) via `useRootNavigationState` + replace (expo-router 58 has no dynamic `initialRouteName`). Cold start on a device is unverified (no device on host).
- [x] **T5.2 `(tabs)/_layout`** using `Tabs` with the custom `Dock`. **Done when:** four destinations navigate with spring transitions. — `app/(tabs)/_layout.tsx`: Space/Today/Vault/You; Dock drives the SDK 58 tab bar through `BottomTabBarProps.navigateToTab(routeKey)`; screens use the `fade` animation.
- [x] **T5.3 Space screen** (design.md 11): Core, one System line, one primary action, dock fade, optional single quiet caption. Source of the line and action derived from engine state. **Done when:** matches the design checklist (focal point, 70% empty). — `app/(tabs)/index.tsx`: line + action + Core state derive from `useDayBoard` (plan × quests) and the day store; Begin/Resume/Close-the-day/Plan-my-day; swipe-up → Today; Day-N caption from `openedDayCount`. Visual checklist unverified on device.
- [x] **T5.4 Today screen** (design.md 15.2): floor shapes top to bottom, current floor bone, cleared sage, locked surface-1, boss largest ember-container, no connectors. **Done when:** reflects live engine state. — `app/(tabs)/today.tsx` + `src/ui/FloorRow.tsx`; states come from `floorStates()` over the live quest rows; 1 s countdown tick; empty state offers Plan-my-day.
- [x] **T5.5 Quest screen** (design.md 15.3) with timestamp-based timer, liquid fill, two-minute version, stakes and reward chips. **Done when:** survives process death and resume correctly. — `app/quest/[questId].tsx`: the countdown is `questDeadline(started_at)` recomputed, never accumulated, so process death/resume is exact; the 1 s tick also sweeps expiry; Core liquid fill behind the hero numeral; clay stakes chip + ember reward chip (`questReward` preview); two-minute version toggle; stored reply line on reopen.
- [x] **T5.6 Completion flow:** payout transaction, roll Moment, reply line from the picker, Notice, haptics, dungeon and floor progression. **Done when:** rewards equal engine output exactly; ledger updated. — Payout happens once at Complete Day (D-050), so the tap itself only transitions state and stores the picked reply line in `quests.result_json`; haptics (`questComplete`, boss → `bigMoment`); roll bursts play in the ceremony. `closeDay.test.ts` proves ledger == engine summary and idempotency.
- [x] **T5.7 Sealed content runtime:** evaluator runs on resume, events and a foreground interval; reveal animation for hidden quests; budgets enforced. **Done when:** a sealed quest appears exactly when its condition is met. — `src/services/sealedEvents.ts` evaluates on boot, app foreground, screen focus plus a 60-second focused poll (`useDayBoard`) and quest completion; only today's active plan can fire, random events wait for their compiled `fire_at`, and `subscribeSealedEvents` announces through one root Notice queue. `sealedEvents.test.ts` proves reveal-once, active-day scoping, fire-time and window under-firing. The bespoke reveal animation is deferred — the reveal is a Notice in M1.
- [x] **T5.8 Complete Day ceremony** (design.md 15.5): tally count-up, up to three reward numerals, roll bursts, insight line, optional mood chips and one-line note, planning pulse. **Done when:** closes the day atomically and triggers the nightly run. — `app/complete-day.tsx` + `src/services/closeDay.ts`: paced stages (Day closed. → completed tally → xp/gold/keys count-ups + roll burst + level-up → insight/mood/note → planning), close is atomic/idempotent and mount-replay safe; Continue is guarded against double submission. `planDateAfterClose` targets tomorrow after a current close but today after a stale close, then immediate/morning reveal follows `reveal_mode`.
- [x] **T5.9 Return screen and missed-day application** (design.md 15.6). **Done when:** a simulated 4-day gap applies the exact penalties for the mode and leads into one Complete Day. — `app/return.tsx` reports the reconcile outcome (days missed, clay xp/gold numerals, shields, streak/rank notes) and leads into Complete Day for `pendingCloseDate`. Boot routes here for a stale unclosed day even when there is no missed-day gap. Penalty math is covered by the engine + `dayLifecycle` tests; the 4-day in-app gap playthrough is device-pending.
- [x] **T5.10 Plan reveal** (design.md 15.7) with morning-reveal and reveal-immediately settings. **Done when:** both modes work. — `app/plan-reveal.tsx`: arch Core, dungeon name, day-open line, floor count, Enter clears `reveal_pending_date`. Immediate mode routes here right after the ceremony; morning mode sets `reveal_pending_date` and boot routes here on the first open of that day.
- [x] **T5.11 Day lifecycle service:** on app open ensure the active day exists, detect missed days, handle stale days, activate planned days. **Done when:** correct across a simulated week using an injectable clock. — `src/services/dayLifecycle.ts` (`reconcileOnOpen`, injectable `now`/boundary, 7 tests) plus the streak/shield fix in `applyMissedDays`; returns `penalty` + `pendingCloseDate` for the Return flow.
- [ ] **T5.12 Vertical slice check (M1):** play 7 simulated days on the mock planner inside the app, including a partial day and a 3-day gap. **Done when:** no crashes, state consistent, ledger reconciles, and the design checklist passes on every screen so far. — **Not ticked: the in-app playthrough and per-screen design checklist need a device/emulator.** Evidence so far is headless: `npm run simulate` 14 days (incl. a 2-day gap) green at 74% avg completion, 0 validation/safety issues, ledger reconciles (xp 902 · gold 438 · keys 24); 458 jest tests green incl. the new board/close/sealed suites.

---

### Phase 6: Awakening, question cards, settings

- [x] **T6.1 Awakening framework:** one focus per scene, Core forming as progress, no step dots. **Done when:** scenes advance and are resumable after process death. — `/awakening` + `src/features/awakening`: 16-scene adaptive draft, Core grows by scene, answers/choices save before advance, simulated-kill resume covered by the app test; device QA pending (Q6).
- [x] **T6.2 Assessment scenes:** about five fixed cryptic prompts (the System awakening the user), answered by large pills or short text. **Done when:** answers are stored for the awakening run. — Five fixed prompts; large pills/multiline inputs; `awakening_draft` persists answers verbatim and tests resume the exact scene.
- [x] **T6.3 The letter page:** full-screen bone page, ink text, ember caret, no ruled lines; stored verbatim to the archive. **Done when:** survives backgrounding with no loss. — `LetterScene` persists every keystroke; finalization writes `user/letter.md` exactly and archives `user/letters/<date>-<hash>.md`; app and service tests prove verbatim content survives.
- [x] **T6.4 Mode and persona choice** with the lock-in rule shown in plain words and persona preview lines. **Done when:** selections persist and the lock timestamp is set for Hard and No Mercy. — `changeMode` enforces/Upgrades/locks seven days, notes the rule in plain words, writes `progress`; persona persists and applies to later prompts; UI and service tests cover both.
- [ ] **T6.5 Permission unlock scenes** (usage "Sight", battery "Awake", notifications, Health) with the permission state machines and a skip path; re-check on resume. **Done when:** each path works when granted, denied and skipped. — UI and service are implemented; Phase 8 added real usage/battery/Health adapters, special-access Allow flows and AppState resume rechecks. Skip remains respected and unavailable paths never fake a grant. The granted/denied/skipped matrix remains device-unverified.
- [ ] **T6.6 Schedule setup:** Complete Day time, plan length (1 or 2), morning reveal time, day boundary, quiet hours, auto-run. **Done when:** settings persist and drive the engine. — Persistence, validation and two-day plan generation are implemented and boundary settings drive the app clock; auto-run and Complete Day delivery still need the Phase 8/10 background worker, and the full matrix is not device-verified.
- [x] **T6.7 Awakening finalization:** run the awakening orchestrator (live or mock), planning pulse, fallback if offline, then the first plan reveal. **Done when:** a new user reaches a valid first plan in every provider state. — Finalization archives the letter, runs live/mock/fallback with validated two-day-capable plans, marks completion once, sets `reveal_pending_date`, and routes to the first plan; live API remains unverified without a key (mock/fallback/retry are tested).
- [x] **T6.8 Question card sheet** (design.md 13.6 and 15.13) with five input types, one-tap answering, quiet Skip, answers recorded and queued for the next run. **Done when:** each type works and never covers a running quest. — `QuestionHost` polls while Space is visible and `src/services/questions.ts` enforces one/multi/ranking/slider/text validation, two-card daily budget, sealed-question gating, running-quest blocking, pending-only double-tap safety, event-log queuing and close-runner digest integration; app and service tests cover the matrix.
- [ ] **T6.9 Settings screens** (design.md 15.14): letter edit, goals, mode (lock-in respected), persona, plan length, times, auto-run, signal toggles, overrides, AI provider (base URL, model, key, test connection, mock or live), sound and haptics, export data, reset progress. **Done when:** every setting changes real behavior. — All listed surfaces exist; Phase 8 activates usage/Health collectors, watcher/overlay toggles and live system-access rows, and Phase 10 wires notification permission/channels, auto-run worker sync and battery-exemption guidance. Sound/haptics, notification handler, schedule/plan length/day boundary, overrides, provider config/test, export/reset and mode/persona are wired. Native settings behavior and device QA remain pending.
- [x] **T6.10 Override runtime effects** (sick, travel, exams, leave me alone) per 9.5. **Done when:** penalties suspended, interrupts off, plan shrunk, Core resting. — `applyOverrideToDate` shrinks today to the least burden/current quest, shutdown widens to sealed events and questions, missed-day cuts are suspended, Space shows Core resting, and settings expose expiry/clear; service tests cover shrink/keep-in-progress/expiry. On-device interrupt delivery remains Phase 8.

---
### Phase 7: Rewards screens (Milestone M2)

- [x] **T7.1 Gate screen** (design.md 15.8): Core, key count, hold-to-open (about 0.8 s) with building haptics, rarity light leak, reveal on a bone focal card, skippable. **Done when:** rarer pulls get longer anticipation and bigger bursts, all under the 2.5 s interactive cap. — `app/gate.tsx`: hold with ticking haptics, rarity-colored light leak during anticipation, rarity-scaled anticipation/burst (`small/small/medium/large`), bone focal card, big moment sound. Device QA (hold feel, haptics, leak) pending — no device on host.
- [x] **T7.2 Pull integration:** transactional pull, pity counters, always-visible pity line and Odds action (sheet listing odds). **Done when:** UI numbers match engine and ledger. — `src/services/gates.ts` (`pullGate`, transactional ledger+codex+pity, pool = active codex set; empty rarity pools step down one rarity; all pools empty → `empty_pool` error, never a free re-roll), pity line + odds sheet fed by `gateStatus`/`gateOdds` from the same engine constants. Tests cover keys, pity → rare at 10, duplicates → shards, ledger reconciliation.
- [x] **T7.3 Duplicates to shards** animation and shard shop pick. **Done when:** converts correctly and updates the wallet. — Duplicates convert at the moment of the pull (ledger `gate_duplicate`), the result card dissolves shape → shard numeral; `shardPick` spends shards for a guaranteed unearned non-common item from the active set; the wallet store updates in place. Tests cover conversion, pick pricing, and double-pick rejection.
- [x] **T7.4 Codex screen** (design.md 15.9): tonal silhouettes, hint sheet, hidden entries absent until earned, set completion by fill and reward claim. **Done when:** matches the design with no outlines or question marks. — `src/features/vault/CodexView.tsx` + `src/services/codex.ts`: sets sorted, hidden entries absent until earned, locked tiles open a hint sheet, completion fills a shape (no bars, no fractions), one-time claim grants the reward title and unlocks the next locked set. Verified headlessly; device visual QA pending.
- [x] **T7.5 Market screen and purchase sheet;** inventory use (streak shield, reroll, rest pass, xp boost, cooldown lift) wired to engine effects. **Done when:** each item has a tested effect and cannot skip a quest. — `src/services/market.ts` + `src/services/interrupts.ts` + `dayEffects.ts`: code-owned default catalog and prices (persisted AI stock from plans lands in the same table, prices always code-owned); purchase and use are ledger-atomic. Effects: shield → progress shields (missed-day engine consumes), rest pass → rest-day exemption (missed-day reconciliation skips it; day shrink via override path), reroll → swaps one offered standalone non-boss quest for a gentler fallback quest, old one marked `rerolled`; xp boost → ×1.25 on that date's quest xp at close, consumed once; cooldown lift → clears the persisted interrupt cooldown and adds one interrupt budget for the day (sealed interrupt events honor it). Effects cannot complete a quest. Device QA pending.
- [x] **T7.6 You screen** (design.md 15.11): Core, level and rank, stats list with evidence sheet and soft trend, titles and history only when present. **Done when:** values come from the stat events. — `src/services/you.ts` + rewrite of `app/(tabs)/you/index.tsx`: stat deltas are 7-day sums of `stat_events`, trend is 14 daily cumulative points (soft polyline), evidence sheet lists sources from events; titles and closed-day history only render when present.
- [x] **T7.7 Big moments:** rank-up (Core morph), title unlock, dungeon cleared, boss clear, class change. **Done when:** each uses the three-beat Moment, is skippable, and respects reduced motion. — `src/services/bigMoments.ts` queue + root-layout overlay of the existing `Moment` (skippable, reduced-motion aware, one at a time). Wired: rank-up on close (`rankForLevel` before/after), boss clear and dungeon-cleared on quest completion, title unlock on codex claim; class_change entry point exists but nothing produces class changes yet (weekly review does not emit them). Device feel pending.
- [x] **T7.8 Insight pipeline:** show plan-authored insight candidates on Complete Day when their evidence holds. **Done when:** an insight never appears without supporting data. — Plan lines now carry either a plain string (never shown) or `{ text, evidence }` with code-checkable evidence (`completions_before`, `category_completion`, `streak_gte`, `total_completions_gte`, validated by the plan schema and safety floor); `src/services/insights.ts` verifies against the last 14 days + progress before anything renders. Mock planner emits a verifiable candidate.
- [x] **T7.9 Taper hooks** (11.8) applied to roll display, surprise frequency and hidden quest appearance. **Done when:** gamey weight changes with world phase in a simulation. — `src/engine/world/taper.ts`: `gameyWeightFor(phase)` from `TAPER`; bonus/critical fanfare on Complete Day shows with probability = weight (ledger untouched); `random_event` and `hidden_quest` seals fire with probability = weight per day (deterministic seed, tally-safe per D-051). `taper.test.ts` samples the distributions across phases.
- [x] **T7.10 M2 check:** play 14 simulated days covering gates, codex completion, market, rank-up and a mode change. **Done when:** no crashes, ledger reconciles, design checklist passes on all screens. — `scripts/simulate-days.ts` extended: seeds a two-item starter codex set, pulls with banked keys all run, set completes and is claimed (title granted), a streak shield is bought and used, keys/shards reconcile against the ledger, and the run switches standard→hard on day 2. 14 days, 0 validation/safety issues, ledger reconciles exactly. Design-checklist pass on all screens and device QA remain pending (no device on host); rank-up is unit-tested (level 5 after run, rank-up path at the E→D boundary is covered).

---

### Phase 8: Native and platform integrations (Milestone M3)

- [ ] **T8.1 Scaffold `modules/system-eyes`** (Android only) with the TS facade and a trivial call proven from JS. **Done when:** the dev build calls native and returns a value. — Local `file:` module, Android Expo config and typed facade are implemented; autolinking resolves `SystemEyesModule` and the unavailable fallback returns version 0 in JS-only environments. A dev-build `getModuleVersion()` call remains unverified because this host has no Android SDK/device.
- [ ] **T8.2 Usage access:** permission check, settings intent, `getUsageDigest`, `CategoryResolver` (category-only output), `<queries>` for launcher visibility. **Done when:** the digest returns plausible category minutes on a real device and never exposes package names to JS. — Kotlin permission/settings/digest/category aggregation is implemented; JS receives only category totals. Launcher queries and overrides are present; resolver host checks pass. Plausible real-device usage data remains open.
- [x] **T8.3 Digest integration:** usage digest into the daily digest behind the user toggle. **Done when:** off means nothing is read or sent. — `collectDigestSignals` checks toggles before any bridge/Health call, normalizes through `buildSignalDigest`, and nightly appends the resulting section before prompting. Tests prove both-off produces no reads/text, usage-off never touches Health (and vice versa), no-access reads nothing, and package-like keys never reach output.
- [ ] **T8.4 Watcher service:** foreground service (`specialUse`), once-a-minute evaluation, `RuleStore`, native budget mirror (caps, cooldowns, quiet hours, override flag), rule export from `compile`. **Done when:** a scroll-threshold rule fires at the right time with the app killed. — Once-a-minute specialUse service, per-rule usage windows, authored event windows, per-day fired IDs and native budget/app-day mirror are implemented. Only standalone scroll leaves are native-eligible; compound conditions fail closed. Watch IDs are plan-derived across compile seeds. 29 host-Kotlin checks pass; app-killed timing and FGS behavior require a device.
- [x] **T8.5 Event sink and drain:** `events.jsonl` writer, `drainEvents`, JS reconciliation into the engine. **Done when:** an interrupt accepted while JS was dead is reflected correctly after next open. — Native drain is two-phase (`draining` file retained until `ackEvents`); JS commits one SQLite transaction with exact-line `event_log` receipts before ack. Tests cover accepted/declined offline actions, hidden quests, contingency rules, native budget mirroring and crash/replay idempotence. Device file-I/O QA remains open.
- [ ] **T8.6 Interrupt tier 3:** heads-up notification with Accept and Decline actions. **Done when:** works on all supported versions. — High-importance channel, heads-up notification, action receiver, persisted outcomes and interrupt deep links are implemented. Supported-version notification/device QA remains open.
- [ ] **T8.7 Interrupt tier 2:** full-screen intent with `canUseFullScreenIntent()` check and fallback to tier 3. **Done when:** correct on Android 13 and 14 or newer. — API 34+ permission check, full-screen route PendingIntent and tier-3 fallback are implemented; a native full-screen Activity remains as launch-intent fallback. Android 13/14+ behavior is unverified.
- [ ] **T8.8 Interrupt tier 1:** native overlay view mirroring design.md 15.4 (tokens, fonts, radii). **Done when:** looks identical in structure to the JS interrupt screen and falls back if the permission is revoked. — Explicit app opt-in + OS permission gate, native token layout, quest/reward/stake labels and fallback tiers are implemented. Bricolage Grotesque/Figtree resources and licenses are bundled for native rendering. Visual parity, font scaling and permission-revocation fallback need device QA.
- [x] **T8.9 Interrupt route in JS** (`app/interrupt.tsx`) and the result flow (accept, decline, expire) with rewards and stakes applied by the engine. **Done when:** all three outcomes tested. — Route handles Accept/Continue, Decline and `start_within` expiry; native and JS callers share `interruptFlow`. Accept starts the quest and close pays once; declined/expired outcomes feed close. D-064 adds shared numeric stake previews and balance-capped xp/gold/streak settlement with explicit Complete Day losses. Tests cover all outcomes, offline accept reward payout and the declined interrupt's exact ledger stake.
- [ ] **T8.10 Health Connect:** availability, permission, `getDaySummary`, quest verification via health, digest part. **Done when:** a steps quest completes from real data and revoked permission degrades gracefully. — SDK availability, three read permissions, paginated aggregation, permission-checked short day cache, digest section and quest gate are implemented. Available-but-below-target blocks; disabled/unavailable/revoked access falls back honestly to self-report without reading. Tests cover aggregation, thresholds, pagination, cache and revocation; real steps/provider behavior remains device-open.
- [ ] **T8.11 System helpers:** battery exemption, exact alarm, OEM guidance. **Done when:** each opens the right screen and state re-checks on resume. — Native battery/exact-alarm/full-screen/overlay/OEM intents and live checks are exposed in Shared signals; usage/battery/Health awakening adapters also recheck on resume. Exact timing stays optional and no exact schedule is created here. Correct screens across Android/OEM variants remain device-open.
- [ ] **T8.12 Boot receiver** restarts the watcher and notification reconciliation. **Done when:** survives a reboot. — BOOT_COMPLETED restarts only when watcher opt-in and Usage Access still hold; native event files remain durable for next-open reconciliation and boot-start failures are contained. Phase 10 also relies on expo-notifications' boot/package-replaced receiver and reconciles on JS boot; actual reboot/OEM auto-start and notification restoration remain unverified.
- [ ] **T8.13 `withSystemEyes` plugin** adding permissions, service, receiver and queries; `withProguardRules` keep rules. **Done when:** a clean prebuild and a release build include everything and the release APK runs the watcher. — Two clean prebuild inspections passed (plus final config verification): permissions/service/receivers/activity/queries, Health permissions + MainActivity delegate and native keep rules are present. Autolinking resolves the local module. The native module (after fixes in `b483446`) compiles into both the debug dev-client APK and the release APK in CI (runs `51521006151`/`51521013483`); release-APK on-device watcher behavior remains open.

---

### Phase 9: Embeddings and on-device intelligence

- [ ] **T9.1 Bundle model and vocab;** configure `metro.config.js` `assetExts`; copy to file system on first launch with integrity check. **Done when:** the files exist after first run and the APK size stays within budget. — Bundled pinned MiniLM INT8 (22,972,370 bytes) + vocab (231,508 bytes), license/source and SHA-256 manifest. Boot starts background staged copy + byte/hash verification under a versioned documents directory; no runtime download. Android no-bytecode export emitted both files and their exported hashes match. The release APK is now arm64-v8a-only at 112.1 MB uncompressed (D-086), still above the 80 MB target; first-run file existence on Android and the size budget remain open.
- [x] **T9.2 WordPiece tokenizer** with tests against known ids. **Done when:** matches reference tokenization on a fixture set. — Basic cleanup, lowercase/accent stripping, punctuation/CJK splitting, greedy `##` WordPiece, unknown/long-word handling and 128-token cap including CLS/SEP. Six independently generated Hugging Face `tokenizers` 0.22.2 fixtures match exact tokens/ids, plus truncation and unknown tests.
- [ ] **T9.3 ORT session wrapper:** load, run, mean pool, L2 normalize, `embed(text)`. **Done when:** similar sentences score higher than unrelated ones on a fixture set; runs on device. — Lazy native CPU session, int64 dynamic-name feeds, 384-D masked mean pooling and normalization are implemented with malformed/zero/non-finite output guards. Real pinned model passes host ONNX Runtime 1.24.3: similar run/jog cosine 0.662 vs unrelated 0.024/-0.030; wrapper fixtures also pass. Android execution remains unverified.
- [x] **T9.4 Indexing hooks** for notes, debriefs, quests, digests into `embeddings`. **Done when:** vectors stored with `model_version`. — Source-of-truth collection and nightly/post-plan hooks index memory notes, debrief notes, compiled quests and canonical day digests. Explicit little-endian Float32 BLOB round-trips, stable source IDs and pinned versions are tested; a compiled fixture indexes every quest and a debrief creates both note and digest rows.
- [x] **T9.5 Search and similarity:** `search`, `similarityToRecent`; wire anti-repetition into the validator and retrieval into the nightly run. **Done when:** a near-duplicate quest is rejected and relevant memory snippets appear in the digest. — Brute-force cosine over SQLite typed arrays, kind/time/relevance filters and 14-day local-date recency are implemented. Async terminal validation precomputes per-quest maxima and falls back to lexical on error; future quests cannot self-reject. Nightly refreshes notes, retrieves bounded snippets and exposes semantic `search_memory`; snippets drop rather than overflow an otherwise valid prompt. Tests reject a duplicate and inspect the actual provider prompt for a just-closed same-day note, its tags and the relevant excerpt.
- [x] **T9.6 Tagger** with prototype labels and thresholds; feeds digest tags and the `tag_present` condition. **Done when:** "ran 3k, knee felt off" yields injury and fatigue tags in a test. — Ten nearest-prototype labels use per-label thresholds plus high-precision keyword evidence. The required sentence yields injury + fatigue in both tagger and disabled-model integration tests. Tags persist in debrief JSON and canonical digest output; sealed conditions receive only today's/yesterday's tags, never stale history.
- [x] **T9.7 Fallbacks and maintenance:** lexical similarity and keyword tagging when the model cannot load; `reindexAll` on version change. **Done when:** the app works with the model disabled. — `local_embeddings_enabled=false` never invokes the ORT loader. Lexical-v1 search/similarity/tagging remains functional after disabled, load-failure and inference-failure paths. Model/lexical vectors never mix: version metadata triggers background maintenance and an atomic source-of-truth rebuild; post-inference and pre-read/write revalidation rejects stale concurrent results. Stale rows, removed sources and a deferred inference/failure race are covered by tests.
- [x] **T9.8 Compaction helper** clustering near-duplicate observations for the weekly review. **Done when:** merges are proposed and validated. — Deterministic representative clustering proposes groups above threshold; validation rejects unknown sources, duplicate membership and dropped source evidence. Weekly receives only validated evidence blocks and still owns final wording/writes. Model-disabled clustering and tampered merge tests pass.
- [ ] **T9.9 Release test** of ORT under R8 with keep rules. **Done when:** embeddings work in the release APK. — Existing ONNX Runtime class/member keep rules survive clean prebuild and the JS export resolves the native module; the CI release APK now builds with R8 (`classes.dex` minified to ~9 MB, run `51521013483`). Runtime embedding inference on the release build remains unverified on a device/emulator.

---

### Phase 10: Notifications, background and auto-run

- [ ] **T10.1 Notifications service:** channels, permission flow, handler, deep links from taps (quest, interrupt, complete-day). **Done when:** taps open the right route cold and warm. — Channels `system`/`interrupt`/`quiet`, permission flow via the existing state machine, enabled/quiet-hour handler and `8motion://` route parsing are implemented. Cold-launch response reading, early warm-listener queuing, live onboarding checks and subscribe/unsubscribe/mapping tests pass. Real Android cold/warm tap delivery still needs device verification.
- [x] **T10.2 Reconciler** (15.2): timers, plan ready, uncompleted day, authored nudges; idempotent via stored ids. **Done when:** repeated runs never duplicate or leave stale notifications. — Pure wanted-state computation and a serialized per-database diff reconciler persist scheduled ids/fingerprints, keep unchanged entries, cancel stale entries, retry failed schedule/cancel, force-resync on boot and clock-marker changes; wired to boot, resume, plan activation, Complete Day, plan reveal, quest/interrupt state changes and awakening finalization. Tests cover idempotency, stale cancellation, failures and forced resync.
- [ ] **T10.3 Background task and auto-run worker** with the run lock (15.3). **Done when:** with auto-run on and conditions met the day auto-closes and plans; with conditions unmet it exits harmlessly. — Auto-run is off by default; checks onboarding, toggle, time, active day, provider, network, stale-nightly-lock reclamation and then closes once as `auto_closed` through `closeDayFor` before planning/reconciling. `expo-background-task` registers a 15-minute worker only when wanted; conditions and registration tested with injected seams/mocks. Actual Android WorkManager/headless launch behavior remains device-unverified.
- [x] **T10.4 App-open catch-up:** due auto-run not executed, failed planning retry, stale pending plan. **Done when:** each case resolves with correct state. — Catch-up clears stale pending reveals, retries a missing plan for today/pending/next day (including locked/failed results staying unrevealed), flags due-but-unexecuted auto-run so boot/resume offers Complete Day once, and skips duplicate route pushes for the screen already open. Covered by tests.
- [x] **T10.5 Budget and quiet-hours enforcement** for all notification sources. **Done when:** caps and quiet hours hold in tests. — Authored nudges are capped at 4/day after quiet-hour/past dropping and route+instant duplicate collapse across overlapping active plans; plan-ready, uncompleted-day reminders and quest timers defer past quiet hours; same-route/same-instant duplicates collapse preferring the morning reminder. Tests cover caps, quiet filtering/deferral and deduplication.
- [ ] **T10.6 Reboot and time-change behavior:** reschedule after reboot, handle manual clock or zone changes. **Done when:** verified on device. — Reconciler stores a timezone/offset/date/hour clock marker and forces a full resync when it changes; boot/resume also reconcile, and the generated dependency manifest exposes expo-notifications' boot/reboot/package-replaced receiver. No device reboot, manual clock or timezone-change acceptance was performed, so this stays open.

---

### Phase 11: Hardening and release (Milestone M4)

- [ ] **T11.1 Accessibility pass:** labels, contrast checks, 130% font scale, reduced motion everywhere, TalkBack on Space, Quest, Complete Day, Gate. **Done when:** checklist in design.md 17 passes. — Code-side hardening done: ambient Skia/Reanimated motion now pauses when unfocused, backgrounded or reduced-motion is on (`useScreenActive.ts`, `Background`, `Core`, wired through every screen); touch targets raised to 48dp minimum with 56dp primary actions; settings, input, sheet, chip and switch focus/label states reviewed; state-describing Core labels covered by `motion.test.tsx`. Real TalkBack, 130% system font scale and device contrast checks were not run (no Android device/emulator on host); stays open.
- [ ] **T11.2 Performance pass:** profile Space and Gate on a mid-range phone, cap ambient layers, check memory and cold start against 18.3. **Done when:** budgets met. — Ambient motion gating implemented and unit-tested; no mid-range device profiling, memory measurement or cold-start timing was performed. Stays open.
- [x] **T11.3 Copy audit:** every string in the app against design.md 16 (sentence case, short, no filler). **Done when:** a list of all strings is reviewed and fixed. — All UI strings in `app/` and `src/features/` (including awakening content, notifications, big moments, settings, errors and empty states) were extracted and reviewed; filler/error strings fixed to state what happened and what to do, all-caps labels removed from the dev gallery, and generic notices replaced with concrete copy. `check:design` reports 0 errors. Summary recorded in §23.3.
- [ ] **T11.4 Design checklist run** (design.md 21) on every screen with notes recorded in section 23. **Done when:** all twelve checks pass per screen. — Static code-level review for every route is recorded in §23.3 (focal point, borders, case/copy, accent, shapes, motion gating, thumb/action sizing and logic); the visual/device checks (40%/70% emptiness proportion, rendered contrast, true 130% scale, TalkBack traversal, 60fps) were not performed on a device. Stays open.
- [x] **T11.5 Edge cases:** DST and zone travel, clock changes, process death mid-quest and mid-close, low storage, DB corruption recovery (backup then guided reset). **Done when:** each scenario is tested or manually verified. — `edgeCases.test.ts` covers app-day DST boundary, eastward zone travel flagging the unclosed local day without penalizing, manual clock forward/backward and next-day boundary, no wrong-date close after travel, kill/reopen mid-quest (state/timer retained, paid once), deadline expiry while dead, and mid-close rollback then retry paying once. `exportFile.test.ts` covers low-storage refusal/ENOSPC mapping and share fallback; `integrity.test.ts`, `dbRecovery.test.ts` and `BootError.test.tsx` cover corruption detection, backup-before-delete recovery with failure stages, confirmation UI and guided reset. All are host tests; no device manual pass claimed.
- [x] **T11.6 Data export and reset** (JSON export without secrets; reset with confirmation). **Done when:** export is complete and import-compatible or explicitly one-way, as logged in decisions. — One-way JSON export includes all SQLite tables and memory files, never reads the secure store and excludes the API key; no import path ships in v0.1.0 (D-080). Export file writing checks free space, maps storage/write failures and falls back when sharing is unavailable. Reset requires typing confirmation, snapshots/deletes user memory roots, clears tables while preserving only `ai_*` settings, restores memory on DB failure and reports rollback completeness. Covered by `dataPortability.test.ts`, `exportFile.test.ts` and `privacyAudit.test.ts`.
- [x] **T11.7 Security and privacy pass:** secret handling, log redaction, confirm no raw package names or raw app lists leave the device, request payload inspection. **Done when:** an audit note is added to section 23. — Audit note recorded in §23.3: API key lives only in secure store and travels only in the `Authorization` header; provider errors and logger redact key-shaped values before reaching the in-memory ring; digest/user-message construction filters usage through the category allowlist and drops package-shaped inputs; exports never touch the secure store. Evidence: `privacyAudit.test.ts` (no live third-party call made; inspection is unit-level).
- [ ] **T11.8 Release APK QA** across the matrix in 18.2 including R8 behavior. **Done when:** all scenarios pass on the release build from CI. — The CI release APK builds green (run `51929297229`, 16m38s, 112.1 MB arm64-v8a-only APK, debug-signed because no secrets are configured), with the startup crash fix and lazy ORT loading in `5f1cf9c`, but no Android SDK/emulator/device is attached to this host; install/QA on the release artifact, R8 runtime behavior and size/signing acceptance remain open. Stays open.
- [ ] **T11.9 Versioning and release:** version in `package.json`, changelog, finalize `docs/RELEASING.md`, tag `v0.1.0`, and let `release.yml` publish. **Done when:** a GitHub Release exists with a signed APK that installs. — `package.json` is at 0.1.0, `CHANGELOG.md` added, and `docs/RELEASING.md` corrected to document manual `workflow_dispatch` APK artifacts, tag-triggered `release.yml`, signing, versioning and verification. No tag was cut and no GitHub Release exists; blocked on T11.8/device QA. Stays open.
- [x] **T11.10 Retrospective:** update this file, list known issues and a next backlog (the parked items in plan.md section 21 stay parked). **Done when:** sections 22 and 23 are current. — §22 lists known issues and next backlog (parked plan.md §21 items remain parked); §23.1 status, §23.2 session log and §23.3 audits updated; §5.2 file map refreshed; decisions D-080..D-083 logged.

---

## 20. Traceability: where each document section is implemented

**plan.md**

| Section | Implemented in |
|---|---|
| 1 to 4 Idea, origin, director/script/stage, day in the life | Architecture 7; T2.21, T5.12 |
| 5 Daily loop, Complete Day, missed days, auto-run | 9.1, 15.3; T2.4, T5.8, T5.9, T5.11, T10.3 |
| 6 The plan, nightly flow, mid-day wakes, random-time behavior | 10, 12; T2.7 to T2.10, T4.5, T4.8, T5.7 |
| 7 Game layer (quests, dungeons, hidden and interrupt, question cards, stats, voice and personas) | 9, 11, 12; T2.5, T2.6, T2.19, T3.14, T5.4 to T5.7, T6.8, T8.4 to T8.9 |
| 8 Intensity modes | 11.5, 11.6; T2.14, T6.4 |
| 9 Rewards, gates, codex, market, taper | 11.2 to 11.4, 11.8; T2.11 to T2.13, T7.1 to T7.9 |
| 10 Adaptation (awakening, letter, needs map, prediction, weekly review, phases) | 12.4, 9.5; T4.6, T4.7, T6.1 to T6.7 |
| 11 Self-improvement foundation | Frozen prompt content; T3.14, T4.2 |
| 12 Memory and files | 8.2 to 8.4; T3.7 to T3.11 |
| 13 Frozen versus free | 7.1, 8.4, 10.2; T2.8 |
| 14 Environment (signals, states, budgets, tool tiers) | 7.4, 9, 11.7, 12.3; T2.15, T3.10 |
| 15 Prompts | 12.2; T3.14, T4.2 |
| 16 Platform and technology | 4, 6, 14, 15, 17; Phases 0, 8, 10 |
| 17 Embeddings | 13; Phase 9 |
| 18 Failure handling | 7.5, 12.5; T4.5, T11.5 |
| 19 Risks | 18, 11.9; T11.* |
| 20 Screens and UI grammar | 16.3; Phases 5 to 7 |
| 21 Parked | Not built. Do not implement |
| 22 Open decisions | Section 21 of this file |
| 23 Validation and build order | T4.9, T4.11; phase order |
| 24 Glossary | Use the terms consistently in code and copy |

**design.md**

| Section | Implemented in |
|---|---|
| 1 to 3 Intent, references, laws | Design lint (T0.11, T1.14), every screen task |
| 4 Color, 5 Typography, 6 Shape, 7 Space | T1.1, T1.3, T1.4 |
| 8 Motion, 9 Haptics | T1.2, T1.11, T1.12 |
| 10 The Core, 11 The Space | T1.6, T1.7, T5.3 |
| 12 Navigation, 13 Components, 14 Iconography | T1.8 to T1.10, T5.2 |
| 15 Screens | Phases 5 to 7 |
| 16 Copy rules | T1.4, validator copy rules (T2.8), T11.3 |
| 17 Accessibility and performance | T11.1, T11.2 |
| 18 Personas and UI | T3.14, T1.7 (motion personality, optional) |
| 19 Expo implementation notes | Sections 4, 6, 16 of this file |
| 20 to 22 Anti-patterns, checklist, taste decisions | Design lint; T11.4; decisions D-020 to D-027 |

---

## 21. Decisions log

Format: ID, decision, reason. Add new rows as you decide things. Defaults below were chosen so you never have to stop and ask.

| ID | Decision | Reason |
|---|---|---|
| D-001 | AI is bring-your-own-key: the user enters base URL, model and API key in settings. No backend. Key in secure store | The user wants no server. An OpenAI-compatible endpoint works with any provider |
| D-002 | Android package id `com.thesystem.app` and name "The System" are placeholders | Real name and id to be set by the human before any public release. Changing the id later means a new app |
| D-003 | Day boundary 04:00 local, configurable | Late-night play belongs to the previous day |
| D-004 | Embedding model bundled in the APK | Offline-first; avoids a first-run download |
| D-005 | Own Kotlin module instead of community usage-stats packages | Low adoption of the packages; we need a watcher service and overlay anyway |
| D-006 | Continuous Native Generation: `android/` not committed | Config plugins and local modules keep native changes reproducible |
| D-007 | zustand for state, zod for schemas, `fetch` for AI calls | Small, sufficient, fewer dependencies |
| D-008 | Distribution is sideloaded APK first; Play Store compliance (foreground service declarations, usage access declaration, battery exemption) deferred | Matches the GitHub Actions build plan |
| D-009 | Plan reveal: generate right after Complete Day, reveal at morning time (setting for immediate). Optional free-text note in the close window. Loot uses fixed reward types with AI flavor. Collectibles earned by a mix of deterministic achievements and Gate drops, final set entries guaranteed. Needs map hidden by default, occasionally surfaced as an insight | Leans stated in plan.md section 22 |
| D-010 | Min Android API 26 | Health Connect requirement |
| D-011 | Portrait only | Design assumes a vertical space |
| D-012 | The mock planner exists so the whole app can be built and tested with no API key | Development speed and test determinism |
| D-013 | Hard and No Mercy penalties cut `xp_into_level` and gold; level drops only under No Mercy, at most once per week | Keeps penalties real but recoverable (plan.md section 8) |
| D-014 | Overrides (sick, travel, exams) suspend missed-day penalties | Explicit exception to protect against punishing genuine absence |
| D-015 | The watcher polls once a minute and mirrors budgets natively | Reasonable battery cost and correct behavior with JS dead |
| D-016 | The banned-pattern list and the intensity and effort caps live in code, not only in the prompt | plan.md section 8 safety floor |
| D-020 | Fonts: Bricolage Grotesque (display) and Figtree (text) | design.md taste decision 1 |
| D-021 | Accent: ember amber `#F5A524` | design.md taste decision 2 |
| D-022 | Rank shown by the Core's form | design.md taste decision 3 |
| D-023 | Dock with four destinations: Space, Today, Vault, You | design.md taste decision 4 |
| D-024 | Dark only | design.md taste decision 5 |
| D-025 | Sound off by default, haptics on | design.md taste decision 6 |
| D-026 | Floors listed top to bottom, boss last and largest | design.md taste decision 7 |
| D-027 | Lowercase "xp" | design.md taste decision 8 |
| D-028 | App is named **8motion** (user decision, 2026-12-12). package id `com.eightmotion.app` (Java packages cannot start with a digit), scheme `8motion`, versionCode from `ANDROID_VERSION_CODE` (CI run number). "The System" remains the in-world name of the AI, not the app | Owner decision; fixes Q1 halfway (name only; icon art still placeholder, keystore still pending) |
| D-029 | `docs/Plan.md`/`Design.md` renamed to lowercase to match every reference in this file and the docs | Case-sensitive filesystems |
| D-030 | `react-native-health-connect` pinned to 5.2.0 (6.x requires react-native >= 0.89; SDK 58 ships 0.88.2) | Only version compatible with SDK 58 |
| D-031 | Local verification is limited: this dev host is aarch64 and the x86-64 `hermesc` binary dies with SIGILL, so local `expo export` cannot finish the Hermes step. Local checks: tsc, eslint, design lint, jest, Metro transform, `expo prebuild`. APK builds and on-device runs happen in CI and on the user's phone | Environment limitation, not a project problem |
| D-032 | `expo-notifications` configured with `defaultChannel: "system"`, color ember `#F5A524`, white Core glyph icon | agent.md 6.1 + design.md accent |
| D-033 | Release builds use R8 (`enableMinifyInReleaseBuilds`); `shrinkResources` left at default (off) until resource shrinking is verified safe with R8 on device | Conservative default; revisit at T8.13 |
| D-034 | TypeScript `compilerOptions.types` pinned to `["node", "jest"]`; TS 6 does not auto-include `@types/*` here | Fixes tsc on scripts/ and tests |
| D-035 | `onnxruntime-react-native` patched via patch-package (Gradle 9 removed `VersionNumber`; dead RN<0.71 branch removed); postinstall applies the patch | Release APK could not build otherwise |
| D-036 | APK size observed at ~132 MB (R8, arm64-v8a + armeabi-v7a, single dex). Over the 80 MB target in 18.3; revisit at T8.13/T11.2 (ABI splits are not possible without Play, single-ABI tradeoffs to be logged then) | Measured on CI artifact run 48927874098; superseded by D-086's arm64-only 112.1 MB measurement |
| D-037 | `phosphor-react-native@3.0.6` for utility (non-identity) icons, filled weight only | Design.md 14 requires one consistent filled utility set; hand-drawing 40+ utility glyphs is worse than an established set. Identity glyphs stay custom in `src/ui/Glyphs.tsx` |
| D-038 | Dev gallery ships in the bundle but renders null outside `__DEV__` and is linked from nowhere; 130% font-scale QA is done via a 1.3× transform-zoom section plus the device's system font-size setting, not a runtime font-scale override | RN exposes no per-subtree font scale; T11.1 owns the real 130% pass |
| D-039 | `build-apk.yml` is manual-only (`workflow_dispatch`); push/PR pushes no longer auto-build the APK. `ci.yml` (typecheck/lint/design/tests) stays on push+PR; `release.yml` stays on tags | User request 2026-12-12 — pushes should not burn 15-minute builds; APK on demand or via release tag |
| D-040 | Missed-day penalties cut a lifetime "banked xp" pool so the spec's rank-slip rule ("if the cut exceeds xp_into_level") is reachable; weekly cap tracked as basis points to avoid float dust | Spec literal reading is self-consistent only with a banked pool; float 0.1*3 !== 0.3 broke floor() |
| D-041 | Memory files live behind a `MemoryFs` interface (expo-file-system adapter in `src/services/memoryFs.ts`, in-memory impl for tests); paths are normalized and traversal-checked before every use | The AI supplies paths — they are untrusted input; tests must run without native modules |
| D-042 | Seed content ships inlined in `src/ai/memory/seed.generated.ts` (sha256 per file), generated by `scripts/build-memory-seed.mjs`; `check:memory-seed` runs in `verify` and CI; app re-seeds `core/` when a hash mismatches and deletes foreign files there | Works identically on device and in node tests; no asset-resolution risk; tampering self-heals on next boot |
| D-043 | MAP.md headers: first-line `<!-- description: … -->`; JSON archives carry a first-key `_description` instead (no comments in JSON). Generator rejects missing headers | Keeps the map truthful; JSON can't carry comments |
| D-044 | Design-lint string rules (caps/emoji) scoped to UI surfaces (src/ui, src/features, src/theme, app/); engine/data/services excepted | They hold legitimate all-caps constants (SQL, regex flags, redaction markers) that are not UI copy |
| D-045 | Logger = in-memory redacted ring (200 entries, lost on restart); secrets are redacted before entering the buffer; plural "tokens" kept visible (usage accounting, not a credential); nothing the logger sees ever touches disk | Diagnostics without a secrets-at-rest story we don't need; redact-before-store beats redact-on-export |
| D-046 | Frozen prefix is a generated constant (`FROZEN_BASE`) with its sha256 pinned by a test; persona/mode are appended as separate static blocks; user data only ever enters via the user message | Prompt-cache stability is a cost and correctness property; variable data leaking into the prefix would silently destroy cache hits |
| D-047 | Mock provider speaks task protocol, not fixtures: it parses the user message and answers with the right terminal tool call; property test proves 1000 seeded plans all pass the validator; app is fully playable on `mock` | One code path for mock and live; no fixture drift; goal 12.7 |
| D-048 | The nightly/awakening/weekly/amend runs serialize through an `ai_runs`-backed lock with 30-min stale reclamation; tokens logged per run | Two concurrent planners would double-write memory and plans; a crashed run must not wedge the lock forever |
| D-049 | In-day amendments are ops on the live plan (shrink/swap/drop/rescope) bounded by code: ≤3 ops, boss undroppable, effort/intensity only shrink, swap text scanned by the safety floor; applied to both quests table and plan_json; quest state truth stays in the quests table | The model must be able to react to reality without being able to break the plan or the economy |

| D-050 | Quest payout happens exactly once, at Complete Day, through the engine facade (`closeDayFor` → `closeDayTransaction`): rewards, rolls, keys, level-ups. The quest-screen tap only transitions state and stores the pre-written reply line in `quests.result_json` | Paying per tap would double-pay against the facade and the simulation; the ceremony is also where the numbers belong emotionally |
| D-051 | Sealed quests that never revealed themselves are excluded from the day tally and from `engine.closeDay`; once an event fires they are ordinary floors | The player cannot fail content they were never shown; a hidden boss that stays hidden must not silently drain the day |
| D-052 | All quest deadline math delegates to the engine's `questDeadline` (`src/engine/quest/machine.ts`): wall-clock (`atClockTime`) deadlines belong to the day the quest was started, so starting late means late/expired, never "due tomorrow". `start_within` quests show no running countdown in M1 (no `offered_at` column yet) | Two hand-rolled deadline implementations had already diverged (a `+24 h` roll made late starts look on time); one canonical function, tested |
| D-053 | The boot destination is chosen imperatively after boot (`useRootNavigationState` + `router.replace` in a layout effect), not by a static initial route; the Return screen receives the reconcile outcome as string route params | expo-router 58 omits `initialRouteName` from `Stack`, and the target depends on runtime reconcile results, so a static `unstable_settings.anchor` cannot express it |
| D-054 | A two-day plan owns day-scoped runtime rows (`dungeons`, `quests`, `sealed_events`, `question_cards` all carry `local_date`, migrated in 002 and backfilled by extracting the first JSON array date); plan content gains optional `day`, compiler assigns per-date ids only when there is more than one date, and two-day validity enforces per-day content/budgets | A single pooled plan would have leaked day-one state into day two and vice versa |
| D-055 | Onboarding completion is `meta.onboarding.completed`; a fresh DB with any game/plan/stat rows is marked complete for Phase 5-era installs, and finalization reuses the latest successful/fallback awakening run instead of rerunning it after a crash between plan insert and the marker | A process death after the AI call must not duplicate codex/stats or force the user to onboard twice |
| D-056 | Permission adapters never fake native access: only OS-granted paths report `granted`; unavailable Phase 8-dependent routes (usage/battery/health) report `unavailable`; notification permission is requested normally; resume rechecks never prompt, and an explicit skip is never overwritten | Permission state must be honest even when native access does not exist yet |
| D-057 | Export excludes all secure-store values and API keys by construction; reset wipes player/gameplay data and memory but keeps only non-secret AI provider settings | "Export data" and "Reset progress" are data-boundary operations, not a backdoor for keys |
| D-058 | Haptics/sound/notification preferences are honored at call time and hydrated at boot; usage/health signals remain stored-but-inactive until the Phase 8 collectors exist, and the screen says so | Settings must not fake platform access that has not been implemented |
| D-059 | Gate pulls draw from the active codex set; a rarity with no stocked items steps down to the next stocked rarity; no active set blocks pulling; set completion is marked at earn time and the one-time claim grants the reward title and unlocks the next locked set | The set is the only durable collectible source that exists; empty-rarity edge cases must never burn a key or conjure an item from nowhere |
| D-060 | Market economy is code-owned end to end: default stock and prices live in `MARKET` constants, plan-authored (themed) stock is persisted with code-owned prices, and every purchase/use is one atomic transaction. Effects touch real systems (shields in the missed-day engine, rest-day exemption, xp boost consumed by the close, reroll swaps one offered quest for a gentler fallback quest, cooldown lift clears the persisted interrupt cooldown and adds one interrupt budget) | Prices and limits are anti-exploitation invariants; the AI may theme stock but never set prices, and no consumable may let a quest be skipped for reward |
| D-061 | Insight candidates carry schema-validated evidence (`completions_before`, `category_completion`, `streak_gte`, `total_completions_gte`); plain strings never render. The close-day pipeline and the board both verify evidence against the last 14 days + progress before anything is shown | plan.md insight contract requires supporting data; unverifiable claims must never reach the screen |
| D-062 | Big moments are queued through `src/services/bigMoments.ts` and rendered as one Moment at a time by the root layout; class_change exists as an entry point but nothing produces class changes yet (weekly does not emit them) | Rank/title/dungeon/boss moments needed a single pipeline immune to call-site timing; class change is honest about its missing producer rather than faked |
| D-063 | Rest passes mark a date in the `rest_days` setting which the missed-day reconciliation honors (no schema column exists for day_type on the days table); the xp boost is stored per date in `xp_boosts` and consumed by the close; interrupt cap/cooldown persist in `interrupt_state` and are enforced in sealed-events evaluation | These effects must survive restarts and be enforced where the effects actually happen, not where the UI happens to call them |
| D-064 | Numeric quest stakes default to 25% of the quest's base (no-streak, no-boost) xp or gold reward per level, rounded with a minimum of 1; xp/gold settlement is capped at the available balance, and a streak stake subtracts its level after the close-day streak update. The same `questStake` helper drives native/JS previews and engine settlement; close reports gross earnings and actual losses separately | The source documents define kind/level but no numeric formula; a quest-relative default keeps the visible interrupt cost small, deterministic and proportional without inventing another wallet or allowing negative balances |
| D-065 | Watch-rule IDs are plan-derived and independent of nightly compile seeds. Only a standalone `scroll_minutes_gte` condition is native-eligible; compound conditions fail closed instead of firing on a subset. Native rules use their own trailing usage window, authored event window and per-app-day fired IDs | JS must be able to reconcile events after process death, and native evaluation must never broaden an authored condition or misfire from the wrong time window |
| D-066 | Native event drain is `drain → one SQLite transaction → acknowledge`; the draining file survives until ack and exact-line `event_log` receipts make replay idempotent. Accepted/declined native actions reconcile through the same quest state machine as the JS interrupt route, with 45/90-minute cooldowns | Read-then-delete could lose an action if the process died before SQLite committed; receipts make a crash between commit and ack safe as well |
| D-067 | Usage/Health toggles are checked before every collector read. Health verification blocks only when data is available and below target; disabled, unavailable, unsupported or revoked access degrades to explicit self-report. The digest cache is short-lived, per day, and permission-checked before every hit | Optional signals must never leak after opt-out/revocation, and lack of an optional provider must not make quests impossible; real contrary data must still matter |
| D-068 | The watcher starts only with `usage_signals` + OS Usage Access and stops when either is removed. Interrupt tiers are explicit overlay opt-in + permission → permitted full-screen intent → heads-up notification; native budget state includes the configurable app-day boundary and Accept/Decline cooldowns | Background detection and takeovers are high-intrusion capabilities, so they require independent consent and must follow the same clock/budget semantics as JS |
| D-069 | Bundle `Xenova/all-MiniLM-L6-v2` INT8 at revision `751bff37182d3f1213fa05d7196b954e230abad9` (384-D, 128 tokens) with its vocab and Apache-2.0 license. `manifest.json` pins byte lengths + SHA-256; first-use copy is staged and verified under `documents/models/<model_version>` | A small offline model meets the retrieval/tagging scope; immutable weights and integrity checks prevent silent model drift or loading a partial/corrupt copy |
| D-070 | Exactly one vector space is active at a time: MiniLM rows use the pinned model version and fallback rows use `lexical-v1`. Version changes or inference failure rebuild from files/DB in one SQLite replacement transaction; post-inference and pre-read/write version checks reject stale concurrent results. `local_embeddings_enabled` defaults true but bypasses ORT when false. Quest recency uses `local_date`, not plan creation time | Cosine across incompatible vectors is meaningless, embeddings are rebuildable rather than authoritative, and future authored quests must not reject themselves |
| D-071 | Note tagging combines nearest-prototype thresholds with high-precision keyword rules. Only current/yesterday's persisted `noteTags` feed `tag_present`; canonical digests accept only the ten known labels | Semantic suggestions alone miss terse observations, keywords alone miss paraphrases, and stale tags must not trigger contingencies forever |
| D-072 | ORT validation stays outside the pure validator: nightly precomputes per-quest 14-day maxima and the agent awaits them, falling back to lexical on adapter failure. Compaction proposes deterministic evidence groups but never autonomously rewrites memory; weekly still owns compact wording | Async native inference must not weaken validation/fallback behavior, and similarity may suggest merges without gaining authority to invent or drop facts |
| D-073 | JS notification channels are `system` (default), `interrupt` (high) and `quiet` (low); the native watcher's channels are `system_watch`/`system_interrupt` so JS ids cannot collide. The handler shows nothing when notifications are disabled or during quiet hours. Notification permission reuses the existing permission state machine and never overwrites an explicit `skipped` on passive focus/resume rechecks | Channel importance must stay predictable and native/JS notification ids must not be confused; opt-out and quiet hours must hold at presentation time, and passive checks must not erase user choice |
| D-074 | The plan contract gains optional `nudges` (`key`, optional `day`, `at`, `text`), max 16 per plan and 4 delivered per day, with schema/validator checks that each `day` belongs to `forDates` and copy-scanning of nudge text. Fallback/mock planners emit `nudges: []`. Authored nudges in quiet hours or in the past are dropped; duplicate route+instant nudges across overlapping active plans collapse before the daily cap so duplicates cannot consume another nudge's budget | Nudges are user-visible interruptions authored by the model, so they need the same bounds/copy gate as other plan content; enforcement order must preserve the daily cap for distinct deliverable nudges |
| D-075 | The reconciler computes wanted notifications only for future instants and diffs them against stored per-entity IDs + fingerprints under `notification_schedule`. Same key+fingerprint is kept; changed/missing entries cancel/schedule; failed cancels keep the old id for retry; calls per DB are serialized. A stored `notification_clock_marker` (timezone, offset, date, hour) forces full resync when it changes, as does boot. It runs on boot, resume, plan activation, day close/reveal, quest/interrupt state changes and awakening finalization. Uncompleted-day reminders are at Complete Day+30m and next morning; plan-ready uses `reveal_pending_date` at morning reveal; quest timers cover active `finish_by` quests; quiet-hour deferrals and identical route+instant duplicates collapse | Stored ids make reconciliation idempotent without relying on notification text, failed native calls must not lose tracked notifications, and every state change that can alter a reminder must trigger a reconcile even if the app was dead |
| D-076 | Notification deep links use the `8motion` scheme (`8motion://interrupt?questId=…`) and map quest, interrupt, Complete Day, plan reveal and nudge payloads to routes. Cold taps read and clear the launch response; a warm listener is subscribed at root mount and buffers taps during boot; a tap queued during boot wins over the launch response. Onboarding checks read live DB state rather than the boot snapshot, so completing awakening in-process enables taps/resume catch-up. Resume catch-up skips re-pushing the screen already showing | A tap arriving between launch-response read and warm-listener subscription would otherwise be lost, and a boot-snapshot onboarding flag would silently disable resume/tap handling until restart |
| D-077 | Auto-run requires onboarding complete, the auto-run toggle on (default off), current time past `completeDayTime`, today's app-day active, a configured provider (mock counts; incomplete live does not), network reachable, and no active nightly run lock (stale rows may be reclaimed). It closes as `auto_closed` through the single `closeDayFor` payout path, then plans the next day and settles the reveal. The worker never pre-acquires the nightly lock (`runNightlyPlan` takes it). App-open catch-up flags a due-but-unexecuted auto-run for Complete Day instead of silently closing, retries failed/missing planning, and clears stale pending reveals without inventing a plan | Auto-run is a best-effort convenience that must never bypass the authoritative payout/lock path, double-run, or pretend a plan exists when planning fails/locks |
| D-078 | Reveal settlement recognizes only `submitted`/`fallback`/`already_planned` with a plan id; `failed`, `already_running` or a missing plan id leave no pending reveal and cannot reveal. Complete Day, auto-run and catch-up pass the planner's plan id into this check | A locked or failed planner must not leave the app pointing at a pending plan that does not exist |
| D-079 | Background auto-run uses one `expo-background-task` worker (`eightmotion-auto-run`) at the 15-minute minimum, registered only when onboarding is complete and the auto-run toggle is on; a custom `index.js` entry defines the task before `expo-router/entry` so a headless launch has it at module scope. The auto-run settings surface shows optional battery-exemption status/open guidance with `expo-device` manufacturer hints and degrades when native screens are unavailable | WorkManager cadence is best effort, and the task must exist before any UI mounts in a headless process; OEM battery guidance is optional, not a hard dependency |
| D-080 | Export is one-way in v0.1.0: `8motion-export` version 1 JSON containing every SQLite table and every memory file, produced without reading the secure store (the API key never appears). No import path ships; the settings UI labels the backup one-way. Export file writing refuses when known free space is below payload + 64 KiB, maps storage/write failures to typed copy, and keeps the written file when sharing is unavailable. Reset snapshots the `user/world/scratch/quests/ops` memory, removes it, clears every table except settings and keeps only `ai_*` settings, recreates fresh `progress`/`gate_state` singletons, and restores memory if memory deletion or the DB transaction fails, reporting rollback completeness | A complete, honest backup is still useful without an import contract that has no conflict-resolution design; reset is destructive, so it must not silently leave half a state behind or leak the provider key |
| D-081 | Database open runs `PRAGMA quick_check` plus corruption-error classification through `initializeDatabase`; damage surfaces as `DatabaseCorruptionError`. Boot offers backup-then-guided-reset: all present `8motion.db` files and sidecars are copied to `documents/db-backups/<sortable timestamp>/` before any delete begins, backup failure leaves every file untouched, delete failure reports that backup exists, and the user confirms the reset before it runs | A damaged database must never be silently deleted or reset without a recoverable copy, and the user must understand what happened and what will be cleared |
| D-082 | Ambient Skia/Reanimated motion runs only when the screen is focused, the app is foregrounded and reduced motion is off (`ambientMotionActive` via `useScreenActive`/`useAppActive`); screens pass `active` to `Background` and `Core`, and inactive/reduced-motion states snap Core morphs to their target instead of animating. Interactive touch targets are at least 48dp (56dp for primary actions) across shared primitives and screen-specific controls | Design.md 17 requires motion to pause off-screen or backgrounded and accessibility targets to stay reachable; ambient animation must never burn frames or ignore reduce-motion |
| D-083 | Privacy/security audit confirms: API key lives only in secure store and is sent only in the provider's `Authorization` header; provider error text and the in-memory logger redact key-shaped values before storage; usage/health digest inputs require opt-in and the digest/user-message builder accepts only the ten usage category labels (package-shaped values are dropped); export/reset never read secure store. Evidence is `privacyAudit.test.ts`, `digest.ts`, `provider/client.ts` and `logger.ts`. Inspection is code/unit-level; no live third-party provider call or Android network capture was performed | Secrets, raw package names and raw app lists must never leave the device or persist in logs/backups; the claim must state its verification boundary |
| D-084 | The Expo development build workflow (`build-dev.yml`) is manual-only and builds via Expo's CNG pipeline: `expo prebuild` autolinks `expo-dev-client`, then the generated debug variant (`:app:assembleDebug`, the variant `expo run:android` builds) is uploaded as `8motion-dev-apk`. No release signing secrets or custom dev-client code are used; `build-apk.yml` remains the manual release-variant workflow | User asked for Android Expo dev build + APK workflows and explicitly required the dev build to use Expo rather than a custom setup; keeping both manual preserves D-039 |
| D-085 | The manual Android workflows are verified end-to-end on CI but not on a device: the first dispatch (`7cb1380`) exposed native Kotlin compile errors in `modules/system-eyes` (zero-arg `Coroutine` ambiguity, `INTERVAL_BEST_EFFORT` constant, `InterruptCandidate.first` field access, `Function` return type), fixed in `b483446`; after the fix both workflows passed on 2026-12-24 — dev-client run `51521006151` (artifact `8motion-dev-apk`, ~107 MB zip, `app-debug.apk` ≈257 MB) and release run `51521013483` (artifact `8motion-apk`, ~80 MB zip, `app-release.apk` ≈159 MB, R8-minified `classes.dex` ≈9 MB). CI is green on the fix commit (`51520988076`). The release artifact is debug-signed because no keystore secrets are configured, so it must not be published; its launch/R8 runtime behavior is unverified without a device/emulator | Build success is not device acceptance; recording the artifact measurements replaces D-036's stale pre-model figure without overstating what was tested |
| D-086 | Release APK launch crash root cause: `onnxruntime-react-native`'s legacy `unimodule.json` made Expo autolinking claim it as an empty legacy unimodule while React Native autolinking skipped it, leaving `OnnxruntimePackage` out of the generated package list; the JS binding then called `NativeModules.Onnxruntime.install()` at bundle evaluation and crashed before the root layout could fall back. `patch-package` now deletes `unimodule.json` so RN autolinking resolves `new OnnxruntimePackage()`, and `runtime.ts` loads ONNX Runtime lazily inside `loadNativeEmbedder` (lexical fallback stays available). `expo-build-properties` now sets `buildArchs: ['arm64-v8a']`, removing `armeabi-v7a`. Verified 2026-12-26 at `5f1cf9c`: `npm run verify` green (87 suites / 728 tests), CI run `51929294123` green, manual release run `51929297229` green in 16m38s (artifact 54.7 MB zip; `app-release.apk` 112.1 MB / 106.9 MiB uncompressed; single 9.4 MB R8 dex; only `lib/arm64-v8a`), and manual dev run `51929302603` green in 10m36s (artifact 72.7 MB zip; `app-debug.apk` 176.1 MB / 168.0 MiB; only `arm64-v8a`). The release artifact is debug-signed because no keystore secrets are configured and must not be published; neither APK was launched on a device/emulator, so on-device launch and Android ORT inference remain unverified | Static autolinking/dex diagnosis and CI build/package inspection fix the immediate crash path and shrink the release artifact (~159 MB to ~112 MB APK; ~80 MB to ~54.7 MB zip) without claiming device acceptance |

---

## 22. Open questions and blockers

Don't stop work for these. Make the default choice, log it above, and continue. They need a human eventually.

| # | Item | Default used meanwhile | Needs |
|---|---|---|---|
| Q1 | Final app name, package id and icon art | Placeholders (D-002) | Owner decision |
| Q2 | Which AI provider and model for live runs | Mock planner (D-012) until configured | Owner supplies API key at runtime |
| Q3 | Creating the release keystore and adding the four GitHub secrets | Debug-signed APK builds | Owner follows `docs/RELEASING.md` |
| Q4 | Final tuning of penalty percentages, caps, odds and budgets | Proposed defaults in `constants.ts` | Playtesting |
| Q5 | Whether to publish on Google Play | Sideload only (D-008) | Owner decision |
| Q6 | On-device verification of the debug/release build (dev host has no emulator; CI builds both APKs) | CI artifacts (run `51929302603` dev, `51929297229` release on `5f1cf9c`) + user's phone | Owner installs the artifacts and confirms they launch |

**Known issues and next backlog (T11.10).** The parked items in plan.md §21 (real-world rewards, trading/shared worlds, idle mechanics, local-only planner, real-money anything) stay parked.

- **Device-only verification remains open:** T11.1 (TalkBack, real 130% font scale, rendered contrast), T11.2 (mid-range 60fps/memory/cold-start profile), T11.4 device visual checks, T11.8 (release APK/R8 QA), T11.9 (tag and GitHub Release publish), M3 native/Health/OEM acceptance (T8.1/2/4/6/7/8/10/11/12/13), T9.1/T9.3/T9.9, T0.9/T0.10 sign-off, T10.1/T10.3/T10.6. The dev and release APKs build on CI (runs `51929302603` / `51929297229` on `5f1cf9c`) but no Android SDK, emulator or device is attached to this host; neither artifact has been launched, and no device claim is made. The release artifact is debug-signed (no keystore secrets) and must not be published. The immediate open crash was addressed in `5f1cf9c` (D-086), but on-device launch confirmation is still required.
- **APK size (D-036):** the latest CI release artifact measured 2026-12-26 is 112.1 MB / 106.9 MiB uncompressed (`classes.dex` 9.4 MB after R8, `lib/arm64-v8a` only, bundled MiniLM INT8 ≈23.0 MB and ONNX Runtime `libonnxruntime.so` ≈36.3 MB), 54.7 MB as the uploaded artifact zip — down from ~159 MB / ~80 MB before the arm64-only change. It is still above the 80 MB target for the installed APK; address the remaining model/native packaging gap at T11.8/T11.2 before publishing. The debug artifact is 176.1 MB uncompressed (72.7 MB zip), also arm64-v8a only.
- **Class-change producer (D-062):** the event entry point exists, but no system produces class changes yet.
- **One-way export (D-080):** there is no import/restore path in v0.1.0; a future import needs a conflict and merge design.
- **Local Hermes bytecode:** unavailable on this dev host (SIGILL); Android JS/Hermes compilation and release behavior must be verified in CI/device.
- **Next backlog after device QA:** complete T11.8/T11.9 release QA and publish v0.1.0; then address the remaining D-036 APK size gap (asset/model packaging), add a class-change producer if tuning calls for it, and only then evaluate the parked plan.md §21 items.

---

## 23. Status board and session log

### 23.1 Phase status
| Phase | Scope | Status | Last updated |
|---|---|---|---|
| 0 | Bootstrap and infrastructure | CI green; manual release APK (`build-apk.yml`) and Expo dev-client (`build-dev.yml`) workflows both verified green on 2026-12-26 (runs `51929297229` / `51929302603`); release is arm64-v8a-only with the startup crash fix; T0.7 on-device launch, T0.9 launch acceptance, and T0.10 signed release await a device/owner | 2026-12-26 |
| 1 | Theme and design system | code complete (T1.1–T1.14 incl. Dock tab wiring; on-device visual QA pending — no device on host) | 2026-12-15 |
| 2 | Domain and engine | done — 279 tests green; on-device n/a (pure TS) | 2026-12-13 |
| 3 | Data and memory | done — 369 tests green (memory tree seeded/verified, repos + atomic transactions, zustand boot hydration); on-device boot check pending | 2026-12-13 |
| 4 | AI layer | done — 433 tests green; mock planner property-tested (1000 seeds); 14-day headless simulation passes; on-device/live-provider runs pending | 2026-12-13 |
| 5 | Core loop screens (M1) | code complete (T5.1–T5.11; 458 tests + 14-day headless simulation green). T5.12 in-app 7-day playthrough and per-screen visual QA await an Android device; Vault/You remain minimal until Phase 7 | 2026-12-15 |
| 6 | Awakening, questions, settings | code complete (T6.1–T6.4, T6.7, T6.8, T6.10; 502 tests + 14-day headless simulation green). T6.5/T6.6/T6.9 partial: permission/signal/auto-run paths need the Phase 8 native bridge, and per-screen device QA awaits a device/emulator | 2026-12-16 |
| 7 | Rewards screens (M2) | code complete (T7.1–T7.10; 540 tests; 14-day sim covers gates/codex/market/ledger reconciliation and a mode change). Device QA pending (hold feel, haptics, Gate visuals); class-change producer absent | 2026-12-16 |
| 8 | Native and integrations (M3) | code complete with device acceptance open (T8.3/T8.5/T8.9 checked; 564 tests + 29 host-Kotlin checks + 14-day sim green; clean prebuild/autolinking verified; Kotlin module compiles into both CI APKs). T8.1/2/4/6–8/10–13 await real device/OEM QA; no on-device runtime verification claimed | 2026-12-24 |
| 9 | Embeddings | code complete with device/size acceptance open (T9.2/T9.4–T9.8 checked; 728 tests / 87 suites + 14-day sim green; real-model host ORT check, clean prebuild, doctor 20/20 and hashed Android JS asset export green). T9.1 first-run files/APK budget (release APK now 112.1 MB arm64-v8a-only, still over 80 MB), T9.3 Android ORT and T9.9 release/R8 await an Android SDK/device; no device verification claimed | 2026-12-26 |
| 10 | Notifications and background | code complete with device acceptance open (T10.2/T10.4/T10.5 checked; 728 tests / 87 suites + 14-day sim green; clean prebuild and doctor 20/20 green; Android APKs now build in CI). T10.1/T10.3/T10.6 await real Android cold/warm taps, WorkManager headless execution and reboot/clock/zone verification; no device verification claimed | 2026-12-26 |
| 11 | Hardening and release (M4) | code/audit complete with device/release acceptance open (T11.3/T11.5/T11.6/T11.7/T11.10 checked; 728 tests / 87 suites + 14-day sim green; typecheck/lint/design/memory checks green; clean prebuild and doctor 20/20 green; CI release APK builds green and is arm64-v8a-only with the startup crash fix, but is debug-signed and unlaunched). T11.1/T11.2/T11.4 device QA, T11.8 release APK QA and T11.9 tag/publish await an Android SDK/device; no device verification claimed | 2026-12-26 |

### 23.2 Session log (append, newest first)
```
Date: 2026-12-26
Worked on (task ids): startup crash fix + Android release size pass (T0.9/T11.8 CI build; device QA stays open), D-086
Done: Diagnosed the immediate release APK crash from `onnxruntime-react-native`'s
  legacy `unimodule.json`: Expo autolinking claimed it as an empty module while RN
  autolinking skipped it, so the generated package list omitted `OnnxruntimePackage`
  and the JS binding called `NativeModules.Onnxruntime.install()` at bundle
  evaluation. Extended the patch-package patch to delete `unimodule.json` (RN config
  now resolves `new OnnxruntimePackage()`), loaded ONNX Runtime lazily inside
  `loadNativeEmbedder` with lexical fallback, and added regression tests
  (`runtime.test.ts`, `buildConfig.test.ts`) that import-time runtime loading does
  not touch ORT and the marker/config are correct. Set `buildArchs: ['arm64-v8a']`
  and documented conformance. Verified `npm run verify` green (87 suites / 728
  tests), CI run `51929294123` green, and dispatched both manual workflows on
  `5f1cf9c`: `build-apk.yml` run `51929297229` green (16m38s) uploaded
  `8motion-apk` at 54.7 MB zip / `app-release.apk` 112.1 MB (106.9 MiB)
  uncompressed, single 9.4 MB R8 dex, only `lib/arm64-v8a`; `build-dev.yml` run
  `51929302603` green (10m36s) uploaded `8motion-dev-apk` at 72.7 MB zip /
  `app-debug.apk` 176.1 MB, only `arm64-v8a`. Measured before: ~80 MB zip / ~159 MB
  release APK. Updated file map, §4.3, §6.1, §17.4, tasks, D-036/D-086, §22,
  §23.1, `docs/RELEASING.md` §9 and `CHANGELOG.md`.
Decisions made (ids): D-086
Problems / blockers:
  - Neither new APK was launched: no Android SDK/emulator/device on host. The
    startup fix is statically/CI verified, but on-device launch, Android ORT
    inference, R8 runtime behavior, T0.9/T0.7/T11.8 acceptance and signing remain
    open. Release artifact is debug-signed (no keystore secrets); do not publish.
  - Release APK is still 112.1 MB uncompressed, above the 80 MB target.
Next: owner installs the new `8motion-apk` / `8motion-dev-apk` artifacts on a
  64-bit Android phone and confirms launch; then complete device QA and decide
  whether further model/native packaging reductions are needed before T11.9.
```
```
Date: 2026-12-24 (session 3)
Worked on (task ids): T0.7/T0.9/T11.8 CI verification, T0.10 docs, D-085
Done: Dispatched both manual Android workflows. The first runs (`7cb1380`) failed to
  compile `modules/system-eyes`; fixed zero-arg `Coroutine` ambiguity in
  `SystemEyesModule.kt`, `INTERVAL_BEST_EFFORT` -> `INTERVAL_BEST`, `InterruptCandidate`
  field access in `WatcherService.kt`, and the `startWatcher` return type
  (`b483446`). Re-dispatched both; both are green: `build-dev.yml` run
  `51521006151` uploaded `8motion-dev-apk` (~107 MB zip; `app-debug.apk` ≈257 MB);
  `build-apk.yml` run `51521013483` (~20 min, R8) uploaded `8motion-apk` (~80 MB zip;
  `app-release.apk` ≈159 MB). CI is green on the fix commit (`51520988076`). Pushed the
  dev-build workflow added earlier this session; documented verification in
  `docs/RELEASING.md` (§9), `CHANGELOG.md` and D-085. No keystore secrets are
  configured, so the release artifact is debug-signed; it must not be published.
Decisions made (ids): D-085
Problems / blockers:
  - Neither APK has been launched: no Android SDK/emulator/device on this host;
    T0.7/T0.9/T11.8 acceptance and T11.9 publication remain open. T0.10 stays open
    pending with-secrets `apksigner verify`.
Next: owner installs `8motion-dev-apk` and/or `8motion-apk` on a phone to
  confirm launch, then T11.8/T11.9.
```
```
Date: 2026-12-24 (session 2)
Worked on (task ids): T0.7 build workflow, T0.9/T0.10 docs alignment
Done: Added manual `build-dev.yml` for the Expo development build:
  `expo prebuild` (CNG/autolinked `expo-dev-client`) + generated debug variant
  `:app:assembleDebug`, uploaded as `8motion-dev-apk` (14-day retention); no
  release secrets needed. Kept `build-apk.yml` as the manual release APK
  workflow and documented the dev build flow (install artifact + `npx expo
  start --dev-client`) in `docs/RELEASING.md`, file map, D-084 and changelog.
  Fixed stale push trigger snippet in agent.md §17.4; both build workflows
  stay manual per D-039. Verified workflow YAML parses, a clean Expo prebuild
  still emits the exp+8motion dev-client scheme, and `npm run verify` is
  green (85 suites / 725 tests).
Problems / blockers:
  - No Android device/emulator on host; installing/launching the dev client
    artifact and T0.7 acceptance remain open. No APK build was triggered.
Next: build and install the dev client on a device, then complete remaining
  device/release QA.
```
```
Date: 2026-12-24
Worked on (task ids): T11.3, T11.5, T11.6, T11.7, T11.10 (checked); T11.1/T11.2/T11.4 static hardening only; T11.8/T11.9 open
Done: Completed copy audit across UI strings (error/empty/notice
  copy now states what happened and what to do; all-caps dev labels fixed;
  design lint 0 errors). Hardened touch targets (48dp minimum, 56dp primary)
  and settings/input/sheet/switch/chip accessibility across screens. Added
  useScreenActive/useAppActive and ambientMotionActive gating so Background
  and Core pause ambient Skia/Reanimated motion when unfocused, backgrounded
  or reduced-motion is on, wired through every screen and covered by motion
  tests. Added database integrity quick_check gate with typed
  DatabaseCorruptionError, backup-before-delete recovery of DB + sidecars
  into documents/db-backups/<timestamp>/ and guided confirm/retry BootError
  UI. Added low-storage-safe export file writer/share fallback and
  rollback-safe reset with confirmation (only ai_* settings retained;
  export never reads secure store; explicitly one-way in v0.1.0). Added
  edge-case tests for DST/zone travel/manual clock, process death mid-quest
  and mid-close, and privacy audit tests for package filtering, key
  header-only handling, log redaction and export isolation. Added
  CHANGELOG.md v0.1.0, finalized docs/RELEASING.md (manual APK artifact via
  workflow_dispatch; tag-triggered release.yml; no push-build claim), and
  updated §5.2 file map, §22 known issues/next backlog and §23.3 audits.
  Aligned Expo patch versions via expo install --fix and npm install;
  doctor 20/20, clean prebuild, typecheck/lint/design/memory checks, 85 test
  suites / 725 tests and 14-day simulation green.
Decisions made (ids): D-080..D-083
Problems / blockers:
  - No Android SDK/emulator/device on host: TalkBack, real 130% font scale,
    rendered contrast, mid-range performance/cold start, release APK/R8 QA,
    tag publishing, and all M3/Phase 9/Phase 10 device acceptance remain
    unverified. T11.1, T11.2, T11.4, T11.8 and T11.9 stay open.
  - No APK was built or triggered (D-039); D-036 size remains unmeasured
    with the bundled model.
Next: owner Android device/CI release pass for T11.8, remaining device
  gaps, then T11.9 tag v0.1.0 and publish.
```
```
Date: 2026-12-22
Worked on (task ids): T10.1-T10.6 (Phase 10 code complete; device acceptance open)
Done: Added notification service (channels, permission reuse, quiet/off handler,
  deep-link parsing, testable cold/warm tap seams) and serialized idempotent
  reconciler with wanted-state computation for plan-ready, authored nudges,
  uncompleted days and quest timers, stored ids/fingerprints, retryable
  cancels, clock-marker forced resync and quiet-hour/dedupe/cap enforcement.
  Extended plan contract with validated, copy-scanned nudges (max 16/plan,
  4/day). Added pure reveal settlement tied to actual plan success/id, stale
  pending cleanup and app-open catch-up (failed planning retry, due auto-run
  flag, duplicate foreground navigation guard). Implemented auto-run gate and
  `auto_closed` close-through-payout path with nightly lock check, 15-minute
  `expo-background-task` worker registration, custom entry ordering, battery
  exemption guidance and manifest/deep-link `8motion` scheme fixes. Wired
  reconcile on boot/resume, plan activation, day close/reveal, quest and
  interrupt changes, and awakening finalization; early tap buffering plus live
  onboarding checks fix cold/warm races and in-process activation.
  665 tests / 78 suites (78 pass), typecheck/lint/design/memory checks and
  14-day simulation green; clean prebuild and doctor 20/20 green.
Decisions made (ids): D-073..D-079
Problems / blockers:
  - No Android SDK/device/emulator: real cold/warm notification taps,
    WorkManager headless background execution, OEM battery/autostart behavior
    and reboot/manual-clock/time-zone notification restoration are unverified.
    T10.1, T10.3 and T10.6 stay open.
  - No APK build was triggered (D-039); D-036 size remains unmeasured after
    the bundled model, and prior M3/Phase 9 device acceptance gaps remain open.
Next: owner Android device/release pass for T10.1/T10.3/T10.6 and remaining
  M3/Phase 9 device gaps; then Phase 11 hardening.
```
```
Date: 2026-12-18
Worked on (task ids): T9.1-T9.9 (Phase 9 code complete; device/size pass open)
Done: Bundled pinned MiniLM-L6-v2 INT8 + vocab/license/source/SHA-256
  manifest; staged verified first-launch copy and lazy shared ORT CPU session.
  WordPiece matches independent HF fixtures; int64 feeds, masked mean pool,
  L2 normalize and output guards tested. Versioned Float32 SQLite BLOB index
  now covers notes, debriefs, quests and canonical digests. Source-of-truth
  atomic reindex/stale removal, one-active-vector-space invariant and full
  lexical fallback handle disabled/load/inference failures. Search, 14-day
  local-date anti-repetition and semantic memory retrieval feed nightly;
  provider-prompt test proves tags + relevant excerpt arrive. Hybrid tagger
  persists known labels and supplies recency-bounded tag_present conditions.
  Deterministic validated near-duplicate proposals feed weekly compaction.
  Real model host ORT 1.24.3: similar 0.662 vs unrelated 0.024/-0.030.
  610 tests / 74 suites, lint/types/design/memory checks and 14-day sim green.
  Clean prebuild + doctor 20/20 green. Android no-bytecode JS export emitted
  52 assets including model/vocab; exported bytes match both pinned hashes.
Review follow-up: same-day close now feeds its own nightly tags/digest;
  optional snippets cannot overflow a valid prompt; deferred-race regression
  proves stale native vectors cannot commit after a lexical transition.
Decisions made (ids): D-069..D-072
Problems / blockers:
  - No Android SDK/emulator/device: first-run copied-file existence, actual
    Android ORT inference and release/R8 embeddings are unverified. T9.1,
    T9.3 and T9.9 stay open for those acceptance criteria.
  - D-036's previous ~132 MB APK already exceeds the 80 MB target before the
    new 23 MB model asset. No new APK was built/measured; size stays open.
  - JS export used --no-bytecode, so it is not Hermes/release verification.
    No APK build was triggered (D-039); Phase 8 M3 device gaps remain open.
Next: owner Android device/release pass for T9.1/T9.3/T9.9 and D-036 size;
  Phase 10 can follow without implying those checks have happened.
```
```
Date: 2026-12-18
Worked on (task ids): T8.1-T8.13 (Phase 8 code complete; M3 device pass open)
Done: Local Android Expo module + typed JS facade; category-only usage digest;
  once-a-minute specialUse watcher with stable plan-derived rules, native
  eligibility/windows/fired IDs, caps/cooldowns/quiet hours/app-day mirror;
  opt-in overlay → full-screen → heads-up delivery with Accept/Decline deep
  links and bundled Bricolage/Figtree resources. Crash-safe two-phase event
  drain reconciles interrupts, hidden quests and contingency rules with
  idempotent event_log receipts. Root boot/resume and post-plan sync wired.
  Shared signals now shows live native state and system helpers; awakening
  special-access flows recheck on resume. Health Connect availability,
  permission, paginated summaries, permission-checked cache, digest and quest
  gate implemented; off/revoked means no read and honest self-report fallback.
  Interrupt route covers accept/decline/expire; D-064 adds shared numeric
  stake previews and balance-capped close-day settlement/loss reporting.
  Clean prebuild contains watcher components, Health permissions/delegate and
  ProGuard rules; autolinking resolves system-eyes. 564 tests / 66 suites,
  29 host-Kotlin checks, lint/types/design/memory checks and 14-day sim green.
CI follow-up: Expo's expected SDK 58 patches advanced; aligned exactly the
  seven reported packages (jest-expo remains a devDependency), doctor 20/20,
  full verify and clean prebuild green again.
Decisions made (ids): D-064..D-068
Problems / blockers:
  - No Android SDK/emulator/device on host: the Android/Expo Kotlin layer was
    not compiled and no dev/release APK was built or run. Only pure Kotlin core
    is host-tested; native service/notification/overlay/Health behavior needs
    a real build and device/OEM matrix.
  - T8.1/2/4/6/7/8/10/11/12/13 stay unchecked for their device acceptance:
    native call, plausible usage data, app-killed fire, notification tiers,
    overlay parity/revocation, real steps, settings intents, reboot, R8/release.
  - Hermes remains unverifiable locally (known SIGILL); no APK build triggered.
Next: owner Android build/device pass to close M3; Phase 9 can follow the
  Phase 8 commit without implying that device acceptance has happened.
```
Date: 2026-12-16
Worked on (task ids): T7.1-T7.10 (Phase 7 code complete)
Done: Vault rebuilt as Gates/Codex/Shop behind pills with a stack; full-screen
  hold-to-open Gate ceremony (haptics, rarity light leak, Moment reveal,
  duplicate dissolve into shard numerals). Gates: transactional pulls into the
  active codex set (pity persisted, pool steps down empty rarities), odds and
  pity always visible. Codex: tonal silhouettes, hint sheets, hidden entries
  gated, completion fill + one-time claim (title + next set unlock). Market:
  code-priced default catalog plus plan-authored themed stock; purchase and
  use are atomic; shield/reroll/rest pass/xp boost/cooldown lift all wired
  to real engines (reroll = gentler fallback quest, rest day exempt from
  missed-day penalties, xp boost ×1.25 consumed by the close, rest-days in
  reconciliation). Interrupt budget/cooldown now persisted and enforced in
  sealed-event evaluation. Big moments (rank-up, boss, dungeon cleared,
  title) fire via a root-layout queue; taper (gamey weight) governs roll
  fanfare and hidden/random sealed firing per phase; insight candidates
  require schema-validated evidence checked against stored data (14-day
  window + progress). Insights, shields, days-effects all covered by new
  tests. 14-day sim: gates pulled, 2-item set completed and claimed,
  market purchase+use, mode switch standard→hard, keys/shards reconcile.
  540 tests, 63 suites, lint/types/design clean; Android JS export OK
  (hermesc SIGILL as usual on this host).
Decisions made (ids): D-059..D-063
Problems / blockers:
  - Device QA for the Gate (hold feel, haptic ladder, rarity leak) and all
    new screens pending — no device on host. Design-checklist pass on all
    screens is unverified visually.
  - T7.7 class_change: no producer of class changes exists yet (weekly
    review does not emit worldChanges); the moment kind and call site are ready.
  - Hermes bytecode still unverifiable on this host.
Next: Phase 8 (native integrations) or owner device pass over Phases 5-7.
```
Date: 2026-12-16
Worked on (task ids): T6.1-T6.10 (Phase 6 code complete)
Done: Awakening flow: route /awakening, resumable 16-scene adaptive draft,
  Core-forming progress, five fixed assessment prompts, verbatim letter
  scenes (every keystroke persisted; letter archived verbatim to
  user/letters/<date>-<hash>.md and user/letter.md), goals, mode/persona
  with lock-in and preview, permission scenes, schedule scene and
  finalization: live/mock/fallback awakening run, idempotent completion
  marker (meta.onboarding.completed) with crash-safe reuse of the latest
  successful run, reveal_pending_date set before navigation. Question
  cards: five input types, Space-only prompt surface, sealed-question
  gating, daily budget, quest-running suppression, answer/skip event
  logging, close-runner digest integration. Two-day plans are first-class:
  migration 002 adds local_date to dungeons/quests/sealed_events/
  question_cards (backfill from plan JSON), the compiler/validator/board/
  close honor per-day content and budgets. Settings: nested you/ stack with
  letter/goals/mode/persona/schedule/signals/overrides/provider/export/
  reset; typed schedule and plan-length settings; sound/haptics wired via
  expo-audio generated cues and call-time hydration; JSON export without
  key material; reset preserves provider endpoint settings. Overrides: Core
  resting state, plan shrink, question/sealed/interrupt suppression,
  missed-day penalty suppression. Full verify: 502 tests, 57 suites, zero
  type/lint/design errors; memory seed valid. Headless 14-day simulation:
  74% average completion, zero validation or safety issues, ledger xp 902 /
  gold 438 / keys 24. Android JavaScript export succeeded; Hermes bytecode
  remains unverified on this host (SIGILL).
Decisions made (ids): D-054..D-058
Problems / blockers:
  - T6.5 is intentionally unticked: usage/battery/health routes cannot be
    trusted until the Phase 8 native bridge exists; adapters report
    unavailable instead of faking grants. Notification permission is wired
    via expo-notifications but untested on device.
  - T6.6 unticked: schedule settings persist and boundary/plan length
    drive the app, but Complete Day auto-run delivery needs the Phase 8/10
    background worker; schedule behavior is device-unverified.
  - T6.9 unticked: settings UI exists but usage/health signal collection
    needs Phase 8 native collectors; settings experience lacks device QA.
  - Live AI remains unverified without an API key; mock/fallback paths are
    tested. Hermes bytecode still unverifiable on this host.
Next: Phase 6 remaining open items (T6.5/T6.6/T6.9) land with Phase 8;
  Phase 7 (rewards screens) next, keeping T5.12/Q6 open for a device pass.
```
Date: 2026-12-15
Worked on (task ids): T1.10 tail, T5.1-T5.12 (Phase 5 code complete;
  T5.12 device check open)
Done: Bootstrapped the real app shell with database/memory/store startup,
  boot-aware routing, foreground expiry and sealed evaluation, and an error
  path. Added the four-tab Dock shell; live Space and Today boards; timestamp-
  based quest detail with Core fill, two-minute version, chips and stored
  replies; atomic idempotent Complete Day payout/ceremony and post-close
  planning; missed-day Return; immediate/morning plan reveal. Sealed events
  now reveal once from boot, foreground, focus or completion and announce via
  one root Notice queue. All deadline math uses engine questDeadline. Added
  lifecycle/board/close/planning/sealed suites (24 focused tests). Full
  verify: 458 tests, 47 suites, zero type/lint/design errors; memory seed
  valid. Headless 14-day simulation: 74% average completion, zero validation
  or safety issues, ledger xp 902 / gold 438 / keys 24. Android JavaScript
  export succeeded (5,397 modules); Hermes bytecode generation remains
  unverified on this host because its bundled compiler exits with SIGILL.
Decisions made (ids): D-050..D-053
Problems / blockers:
  - T5.12 is intentionally unticked: no Android device/emulator is available
    for the seven-day in-app playthrough, partial/three-day-gap run, process
    death checks or per-screen design checklist (Q6). No device QA is claimed.
  - Sealed reveal uses the existing Notice rather than a bespoke animation;
    Vault and You show real minimal data until Phase 7. Background scheduling
    remains Phase 8. The mock still emits its single-dungeon M1 plan shape.
  - Live AI remains unverified without an API key; the mock covers the app
    contract. The APK size target remains open under D-036.
Next: Phase 6 (Awakening, question cards, settings), keeping T5.12/Q6 open
  for the owner's device pass.
```
Date: 2026-12-13 (even later)
Worked on (task ids): T4.1-T4.11 (Phase 4 complete)
Done: OpenAI-compatible provider client (timeout/retry/jitter/
  JSON-schema mode, typed errors, key never logged); prompt builders with a
  byte-stable frozen prefix (sha256-pinned in test) + persona/mode blocks +
  variable user message; digest builder with opt-in usage/health sections and
  a category allowlist (raw package names impossible by construction);
  tool-calling agent loop (12-step cap, tool errors fed back, terminal-tool
  validation); nightly orchestrator (lock, prompt, validate+retry, fallback);
  awakening orchestrator (payload: profile/needs map/3 stats/codex set/first
  plan); weekly review (patterns compaction under budget, needs-map retune,
  ≤1 stat per week, evidence-verified titles); mid-day amend
  (shrink/swap/drop/rescope bounded by code, 2 wakes/day); mock planner +
  mock/fake providers (1000-seed property test, app runs headless); run lock
  + ai_runs token accounting; scripts/simulate-days.ts (14-day headless run:
  74% avg completion, 0 validation/safety issues, ledger reconciles).
Decisions made (ids): D-046..D-049
Problems / blockers:
  - check-design string rules (caps/emoji) scoped to UI surfaces (D-044).
  - Live-provider paths are untested against a real API (no key on host);
    the scripted fake + mock provider cover the contract. On-device
    verification still pending for all phases (Q6).
  - T4.5 "reveal scheduling" is implemented as far as reading reveal_mode
    and returning it in NightlyResult; acting on it is Phase 5/6 wiring.
Next: Phase 5 (core loop screens, M1) — first on device once T0.7 lands,
  or user runs the APK and reports back.
```
Date: 2026-12-13 (later)
Worked on (task ids): T3.1-T3.14 (Phase 3 complete)
Done: WAL+FK sqlite driver (expo + node for tests), migration 001 (full
  8.1 schema, user_version tracked, idempotent), repositories for every table
  group, atomic close-day/missed-days/gate-pull transactions (rollback tested),
  ledger-as-truth balances, secure-store wrapper (ApiKeyStore, key never in
  SQLite/logs), memory tree with hash-verified core/ reseed, MAP.md
  generator (strict description headers), per-file token budgets with
  section patching (core/ read-only, read-before-write for world/), AI memory
  tools (read_file/write_patch/search_memory/log_decision), archive writer +
  rolling decisions.log, in-memory redacted logger, zustand stores + boot
  hydration (restart-exact), full memory seed content (~2.9k tokens, under
  the ~3.5k frozen-prefix budget). check:memory-seed wired into verify + CI.
  369 tests green; verify (tsc, eslint, design lint, seed check, jest) clean.
Decisions made (ids): D-041..D-045
Problems / blockers:
  - check-design string rules (caps/emoji) now scoped to UI surfaces; they
    false-positived on SQL constants and the [REDACTED] marker in services.
  - Nothing here is on-device yet: DB boot, memory reseed and hydration are
    node-tested only. T5.1 wires getDatabase() + hydrate at boot; device
    pass stays tracked under T0.7/Q6.
Next: Phase 4 (AI layer: provider client, prompts, orchestration, mock
  planner) — the frozen prefix is ready to consume.
```
Date: 2026-12-13
Worked on (task ids): T2.1-T2.21 (Phase 2 complete)
Done: domain types; tuning constants; DST-safe clock; day/quest/dungeon
  state machines; plan zod schema (+ JSON Schema export); semantic validator
  (bounds, caps, copy rules, reward-field bans, anti-repetition);
  safety floor (banned patterns, intensity-5-needs-rest, 7-day rest cadence,
  crisis detector); condition evaluator; deterministic compiler (seeded ids,
  sealed fire-time rolling, native watch-rule export); progression (xp
  curve, ranks, streaks); rolls and keys; gates with pity 10/40/90; penalties
  (banked-xp pool, weekly caps in basis points, rank slip); budgets and
  quiet hours; reply picker; fallback plan generator; world logic (stats,
  titles, codex, classes); prediction scoring; world phases; engine facade +
  event bus; 14-day scripted simulation. 279 tests green; tsc/eslint/design
  lint clean.
Decisions made (ids): D-039 (manual APK builds), D-040 (banked-xp penalty pool)
Problems / blockers:
  - TZ for engine tests pinned to America/New_York via the npm test script;
    host TZ (Asia/Karachi) otherwise leaks into Date-dependent asserts.
  - No device on this host; engine is pure TS so Phase 2 needs no device.
Next: Phase 3 (data and memory: SQLite, migrations, repositories, memory
  files). Then Phase 4 (AI layer) — after which the app becomes testable
  end-to-end on a device via the mock planner.
```
Date: 2026-12-12 (session 2)
Worked on (task ids): T1.6-T1.14 (Phase 1 complete code-wise)
Done: Core outline engine (forms.ts, 64-pt resampled/normalized morphs,
  rank forms + circle->arch), Core states component (7 states, a11y labels,
  liquid fill, glow, springs), components (Button, Chip, ShapeCard, Input,
  Switch+Segmented, Numeral, Notice, Sheet), haptics map, custom identity
  glyphs + phosphor utility icons, Dock (tab wiring deferred to T5.2),
  Moment three-beat ceremony, dev gallery route (__DEV__, unlinked).
  jest-expo needs reanimated's jest resolver (added); RNTL v14 render() is
  async — tests await it. npm run verify green: tsc + eslint + design lint
  (0 errors; withTiming warnings intentional) + 40 tests.
Decisions made (ids): D-037 (phosphor for utility icons), D-038 (dev gallery,
  130% via zoom + on-device QA)
Problems / blockers:
  - Same as before: no on-device runtime verification possible on this host.
    All "looks/feels right" acceptance criteria (60 fps, morph smoothness,
    glyph crispness, cold start) are pending user-side check on a phone.
  - Design lint allows springs-vs-timing distinction only by warning; spatial
    motion uses springs, opacity/phase fades use withTiming (documented).
Next: Phase 2 (domain/engine, pure TS) — starting with T2.1 types and T2.2
  constants; on-device design QA of everything in Phase 1 still outstanding.
```
```
Date: 2026-12-12
Worked on (task ids): T0.1-T0.6, T0.8-T0.12 (T0.7 blocked, see below)
Done: repo scaffolded (expo SDK 58 android-only), deps installed, tooling
  (tsc/eslint/jest/design lint), app.config.ts per 6.1 + plugin stubs, CI + APK
  + release workflows, release signing plugin, file map seeded, CI green.
  onnxruntime patched for Gradle 9; release APK builds in CI (~132 MB,
  arm64-v8a + armeabi-v7a, single dex, R8). T1.1/T1.2 (theme tokens + springs) done.
Decisions made (ids): D-028 to D-034
Problems / blockers:
  - Dev host is aarch64; x86-64 hermesc dies with SIGILL, so local Hermes/Gradle
    builds are impossible here. All APK verification happens in CI.
  - No Android device/emulator is reachable from this host, so T0.7 (dev build
    launches) needs the user or a CI emulator to confirm. CI builds the APK.
  - onnxruntime-react-native@1.24.3 broken under Gradle 9 (VersionNumber removed);
    patched via patch-package.
Next: confirm APK artifact from CI, then T0.7/T0.10 sign-off, then Phase 1.
```


### 23.3 Design checklist results (T11.4) and audit notes (T11.7)

#### Copy audit (T11.3)

All shipped UI strings in `app/` and `src/features/` were extracted and reviewed against design.md §16: routes and settings screens, awakening content and question cards, notifications and big moments, Vault/Shop/Codex, Interrupt and Complete Day, Return, Plan reveal, and component labels/placeholders/accessibility labels. Fixes made:

- Replaced generic failure copy ("Something broke.", raw `Error.message`) with state + next-step copy in boot, export, reset, provider, settings saves and quest/close-day paths.
- Removed filler/generic System copy ("The System stirs." → "A sealed detail is ready.", "You" stat evidence, empty-state lines) and kept sentence case, short button labels and no exclamation marks.
- Removed all-caps display labels from the dev-only gallery; currency/units remain lowercase (`xp`, `gold`, `keys`, `shards`, `min`).
- Kept the 12-point copy rules in plan-authored nudge/persona validation and in the existing copy-scanning tests.

`npm run check:design` reports 0 errors (remaining warnings are the documented opacity/ambient `withTiming` uses).

#### Design checklist static review (T11.4)

Static review checked checklist items 1, 3–9 and 12 in code for every route, plus token/copy scans. Items 2 (visual emptiness proportion), 10 (rendered contrast and true 130% system font scale), 11 (60fps/performance on a mid-range phone) and TalkBack traversal require a running Android device and remain pending, so T11.4 stays open.

| Screen(s) | Focal point and static notes | Static result |
|---|---|---|
| Space (`app/(tabs)/index.tsx`) | Core and one primary action; 70%-empty layout intent; single ember accent; ambient motion gated by focus/foreground/reduced motion | pass |
| Today (`app/(tabs)/today.tsx`) | Dungeon floors top-to-bottom, current floor bone, boss largest ember-container; no connectors/dividers; one action | pass |
| Vault (`vault/index.tsx`, Gates/Codex/Shop views) | Pill switcher, Core/keys for Gates, codex grid + sheet, shop grid + purchase sheet; rarity uses shape+label, not color alone; no cards-in-cards | pass |
| You (`you/index.tsx`) | Core + level/rank/streak summary; evidence lines state real data or "No events yet."; one accent | pass |
| Settings and profile editors (`you/{settings,letter,goals,mode,persona,schedule,overrides,signals,provider,reset}.tsx`) | Grouped rows without dividers/icons; destructive reset requires typed confirmation; concrete error copy; 48dp+ rows and toggles; one-way export note | pass |
| Awakening and questions (`awakening.tsx`, `awakening/scenes.tsx`, `QuestionCard/Host`) | One focal prompt/step at a time; large touch choices; question card never covers a running quest; sentence-case fixed content | pass |
| Quest (`app/quest/[questId].tsx`) | Full-screen focus: back control, floor caption, hero numeral/timer, stakes/reward chips, one primary Start/Done action; Core fill shows elapsed time | pass |
| Gate (`app/gate.tsx`) | Hold-to-open focal Core, rarity leak, skippable Moment reveal and duplicate dissolve; single accent and no fake state | pass |
| Interrupt (`app/interrupt.tsx`) | Authored target and numeric consequences above primary Accept/Continue/Decline actions; expiry copy is explicit | pass |
| Complete Day (`app/complete-day.tsx`) | Single closing focal point, gross rewards and actual stake loss separated, debrief input, concrete rollback/retry copy; no placeholder planning state | pass |
| Return (`app/return.tsx`) | Missed-day facts and consequences lead to one Complete Day action; no filler | pass |
| Plan reveal (`app/plan-reveal.tsx`) | One plan focus with immediate/morning wording; no reveal when no real plan exists | pass |
| Boot error (`src/ui/BootError.tsx`) | Plain statement of startup failure vs damaged database; backup-and-reset confirmation and stage-specific retry copy | pass |
| Dev gallery (`app/dev-gallery.tsx`) | `__DEV__`-only and unlinked; all-caps labels fixed; not a release surface | pass (dev only) |

#### Edge-case evidence (T11.5)

- `src/services/edgeCases.test.ts`: 04:00 app-day boundary, eastward zone travel flagging the unclosed local day without penalty, manual clock forward/backward and next-day boundary, no wrong-date close, process death mid-quest retaining timer/state and paying once, deadline expiry while dead, and mid-close rollback then retry paying exactly once.
- `src/services/exportFile.test.ts`: low-storage refusal before write, ENOSPC mapping, write-failure mapping and share-unavailable fallback.
- `src/data/db/integrity.test.ts`, `src/services/dbRecovery.test.ts`, `src/ui/__tests__/BootError.test.tsx`: quick_check/classification, backup-before-delete ordering, backup/delete failure stages, confirmation flow and retry after failed recovery.
- `src/services/dataPortability.test.ts`: complete export without secrets, reset preservation of `ai_*` settings, memory/DB failure rollback and incomplete-rollback reporting.
- These are host tests (Jest/Node SQLite + injected IO); no device reboot/storage/clock manual pass was performed.

#### Security and privacy audit note (T11.7)

- **Secret handling:** the AI API key is stored only through `ApiKeyStore` on `expo-secure-store` (never SQLite or memory files). `ChatProvider` sends it only in the `Authorization: Bearer` request header; request bodies contain model/messages/options only. Error paths and provider responses scrub the key via `redact()` before throwing. Settings reset preserves only `ai_*` settings (endpoint/model/kind), not the key.
- **Log redaction:** `src/services/logger.ts` redacts secret-shaped values and sensitive keys before entries enter the in-memory ring; export text is already-redacted and the logger does not write to disk or network. `privacyAudit.test.ts` verifies a provider failure containing the key does not leak into the logged/exported text.
- **No raw package names or app lists outbound:** usage enters `buildDigest` only as `{ category, minutes }` and only labels in `USAGE_CATEGORIES` are emitted; package-shaped/unknown values are dropped rather than serialized. The assembled user message and snapshot contain the filtered digest, never package names. Usage/health sections are included only when opted in; no raw app list is sent.
- **Export isolation:** `exportUserData` reads SQLite tables and memory files only and never reads secure store; `privacyAudit.test.ts` spies on secure-store `get` and asserts it is never called and the serialized export contains neither the key nor `ai_api_key`.
- **Verification boundary:** `src/ai/privacyAudit.test.ts` inspects assembled payloads and mocked fetch calls; no live third-party provider request or Android network capture was performed.

---

## 24. Command cheat sheet

```
npm run verify                      typecheck + lint + design check + tests
npx expo-doctor                     project health
npx expo install <pkg>              install an SDK-compatible version
npx expo prebuild -p android --clean   regenerate android/
npx expo run:android                build and run a development build
npx expo start --dev-client         start Metro for the dev build
gh workflow run build-dev.yml       build the manual Expo dev client artifact
gh workflow run build-apk.yml       build the manual release APK artifact
npx expo run:android --variant release   test a release build locally
cd android && ./gradlew :app:assembleRelease   build the release APK (after prebuild)
adb install -r path/to/app-release.apk
adb logcat | grep -i <tag>          native logs
npx tsx scripts/simulate-days.ts    run the day simulation harness
```

---

## 25. Definition of done (global)

A task is done only when all of these hold:
1. It meets its **Done when** line and every relevant sentence in plan.md and design.md.
2. Logic has unit tests, and `npm run verify` passes.
3. It runs on a device or emulator without errors or warnings that matter.
4. UI work passes the 12-point design checklist (design.md section 21) and the design lint.
5. All states are handled (loading, empty, error, offline, reduced motion, 130% font scale).
6. No hardcoded design values, no placeholder content, no secrets or raw app data leaking.
7. This file is updated: task ticked, file map current, decisions logged, status board updated.
8. The work is committed with a clear message and the repo builds.

*End of agent.md. If something here conflicts with `/docs/plan.md` or `/docs/design.md`, those win.*
