# THE SYSTEM: App Concept & Plan

*Working title. This document explains what the app is, how it thinks, how it behaves, and why. It is a plan of the product, not a build spec.*

**Status:** concept locked, pre-build
**Platform:** Android only
**Core bet:** the quality of the AI's nightly plan is the entire product

---

## 0. How to read this document

- Everything we discussed and agreed on is written as settled.
- Where I filled a gap we never explicitly settled, it is marked *(proposed)*. Those are the first things to challenge.
- The last sections list the decisions that are still open and a way to test the idea before building the app.
- Terms are defined in the glossary at the end.

---

## 1. The idea in one page

**A gamified Android app that is the visible face of an AI brain.**

In Solo Leveling and similar manhwas, a "System" appears around the hero. It issues quests, tracks stats, hands out rewards, springs hidden quests and warns when you slack. It is cold, it speaks first, and it seems to know you. This app builds that System for real life.

The twist that makes it different from every existing "Solo Leveling habit tracker": **the game is not fixed.** An AI designs the game itself, per person. A basketball player gets stats like Court Vision and Vertical. A student gets Focus and Recall. Someone rebuilding their sleep gets something else entirely. Same engine, different world, and the AI learns the user over time and keeps reshaping it.

Three pillars:

1. **Personal.** The stats, dungeons, quests, titles, collectibles and tone are authored by the AI for one specific person, based on who they are and what they actually do.
2. **Alive.** The System initiates. It cuts in while you scroll, springs hidden quests, asks you questions, remembers things and surprises you with true observations. The user never sees the machinery, only its results.
3. **Efficient.** The AI thinks once per day, writes a plan, and plain code runs that plan all day, even offline. The expensive thing (thinking) is rare, and the cheap thing (executing) is constant.

One line to remember: **the AI is the director, the plan is the script, and the app is the stage.**

---

## 2. Where the idea came from and the gap it fills

**The inspiration.** Manhwa Systems (Solo Leveling first, but also The Gamer, Omniscient Reader and Max Level Returner-style stories). Their common behaviors:

- Cold and procedural. It states facts and never explains, comforts or chats.
- It speaks first, at its own timing.
- Quests have a rigid anatomy: title, objective, measurable target, deadline, reward, often a penalty.
- Rewards are visible and immediate: XP, stat points, items, skills.
- Hidden and event quests appear unannounced. These are the dopamine spikes.
- Things unlock when the System decides you are ready.
- Difficulty tracks your growth and keeps you at the edge.
- Failure has consequences (Solo Leveling's Penalty Zone).
- It is strict about its own rules and does not negotiate.

Different stories use different System personalities: the **Taskmaster** (Solo Leveling), the **Passive Interface** (The Gamer), the **Observer** (Omniscient Reader) and the **Hidden Guide**. Ours is a Taskmaster at its core, with the observer's habit of quietly knowing more than it says. Alternative personas (sarcastic, cute and others) can be layered on top without changing any rule.

**The gap.** Existing apps of this kind are static: a habit tracker with a blue-window skin. You type goals in and it prints a task list. You can see the machinery, so it never feels like a System. Some have bolted on AI, but as a chat box or a task generator, not as the thing that runs the game.

**What we do differently.** The AI is the brain of the whole game, it hides its reasoning, and it works through a file-based memory that it keeps and prunes itself, like an agent.

---

## 3. Core principle: director, script, stage

| Role | What it is | When it runs |
|---|---|---|
| **Director** | A strong cloud AI model. It reviews the user's day, learns, and writes the plan. | Once per closed day, plus rare mid-day exceptions |
| **Script** | The plan: a structured, validated document containing the day's dungeons, quests, timers, sealed hidden content, rules, lines and questions | Written once, read all day |
| **Stage** | The Android app and its plain code: timers, state machines, rewards, penalties, notifications, interrupts | Constantly, offline-capable, no AI calls needed |

Why this matters:

- **Cost.** The expensive part happens once per day. A user can play a full day with zero model calls.
- **Offline.** Everything the user touches during the day runs on the phone against the stored plan. Completions are logged locally and synced when there is a connection.
- **Aliveness.** A hidden quest at 9pm feels like the System was watching, and in a real sense it was: it predicted you the night before. Games work this way. The world is authored ahead of time and triggered by conditions, and players still feel it respond to them.
- **Predictability.** Because the AI's only job is to write a plan that code validates, the product cannot go off the rails mid-day.

The user can use the app like a normal app (check quests, stats, codex, market). The states, rules and content are all set by the AI, so it still feels alive.

---

## 4. A day in the life (example)

*A user who plays basketball and is studying for exams.*

**Night before, 10:05pm.** The user opens the app at their set time and taps **Complete Day**. A short result screen shows the tally, rewards claimed and one insight: *"Best focus window this week: 7 to 9am."* Behind the screen, the AI is planning tomorrow.

**6:40am.** A notification: the new plan is live. The main dungeon, a rank-C chain called something like *The Hollow Court*, has three floors: a mobility warm-up, a shooting block, and a boss floor (a timed study session). Each quest has a timer, a cue ("after your first glass of water") and a tiny two-minute version.

**2:30pm.** A sealed random-time event fires inside its authored window: a question card asks how their energy is. They tap an option and move on. The answer is filed into memory.

**4:10pm.** They finish the shooting floor and mark it done. A pre-written reply appears, matching "on time, personal best": short and cold. A visible roll resolves: normal, bonus or critical.

**9:15pm.** The phone detects 47 minutes of social-app scrolling. A sealed interrupt written the night before fires: *"Emergency Quest. Stand. 20 squats. 3 minutes."* Accepting pays a bonus. Declining costs a small, visible stake. The cooldown starts either way.

**10:00pm.** They tap **Complete Day** again. Two of five quests were left undone. That is fine. It is simply the day's result, and the AI learns from it.

---

## 5. The daily loop in detail

### 5.1 The loop

1. **Plan is live.** Today's dungeons, quests and timers are on the stage.
2. **User plays the day.** They mark quests done as they go, or the phone verifies them. Hidden quests and interrupts trigger from the plan's own rules.
3. **User ends the day.** At their set time they open the app and tap **Complete Day**.
4. **Close.** The day is sealed. Rewards and penalties are applied by code. A digest goes to the AI.
5. **AI plans.** One planning call reads the day and writes the next plan.
6. **Next plan arrives.**

This is the same loop every game with daily quests has trained people on: log in, clear the day, claim, come back tomorrow.

### 5.2 What "Complete Day" means (and does not mean)

**Complete Day does not mean "I did everything."** It means *"this day, this run, is over, and here is what happened,"* like the result screen at the end of a run in a game.

- The truth lives in the individual quests. Each quest ends in its own state: completed, partial, declined or expired.
- Complete Day is the **trigger** for the AI's planning call, and the moment that seals the day.
- A day closed with 2 of 5 quests done is a normal, useful input. It teaches the AI the user's real capacity.
- The close window is a small debrief: the tally, rewards claimed, and light optional inputs about how the day went and anything done off-plan. A short optional free-text note ("ran 3k, knee felt off") is valuable because no sensor can supply it *(proposed: include it as optional)*.
- It is also a self-report checkpoint where the user can confirm or correct anything the phone could not verify.

### 5.3 Day states

`planned → active → closed`, or `missed` (never opened or never closed, see below).

Unfinished quests expire at close. Their base reward is simply not paid, and any stakes attached to them are applied according to the user's mode.

### 5.4 Auto-run and notifications

- **Auto-run.** The user can set a background auto-run time in Settings so the nightly step happens on its own. It requires the "don't kill the app" (battery optimization exemption) permission. This is a best-effort convenience. Some manufacturers kill background apps aggressively, so the design never depends on it. Complete Day is always the fallback.
- **Uncompleted-day notification.** If a day is left open, the app sends a notification telling the user a day is uncompleted. The user has to come back and close it. There is no complicated heartbeat or recovery logic: **the day waits for the user, and the AI only runs when a day gets closed.**

### 5.5 Missed days and the return flow

If the user comes back after a gap, even four days later:

1. **Code marks the unopened days as missed** and applies the fixed penalty for each (see Modes). The AI is not involved in this.
2. **The user closes only one day: the last day they actually opened.** The missed days are not reconciled one by one, and the AI never replays a backlog.
3. A single **Return screen** shows the missed-day tally and what it cost, then leads into the one Complete Day window.
4. **One planning call** runs. The digest includes the usual day data plus `days_missed: N`.
5. The AI plans forward from the user's current state.

How the AI reads the gap *(proposed)*: one missed day is a normal wobble. Several missed days mean either the plan was too heavy or life got in the way, and the AI decides which from the evidence. In Standard mode the default response is a smaller re-entry dungeon. In Hard and No Mercy the default is to hold difficulty and call out the absence, unless the evidence shows genuine overload.

Edge case: if the user opened the app on the last day, did nothing and vanished, that day closes as near-empty. The digest labels it *"opened, no activity"* so the AI does not read it as strong evidence about the user's ability.

**Showing up beats missing.** A day closed with zero quests done still counts as a day the user showed up for. The streak survives it, subject to the quest-level stakes of the mode. Only days that never get opened and closed are "missed."

---

## 6. The plan: the heart of the product

The plan is the AI's entire output and the contract between brain and stage. If the plan is strong, the product is strong. If plans feel generic by week two, the illusion is dead.

### 6.1 What a plan contains

- **Day type and focus.** Normal, boss day, recovery, rest or catch-up, and the main area of life it focuses on.
- **Dungeons.** Themed chains of quests with floors and a boss floor (see section 7.2).
- **Quests.** Each with objective, target, timer, reward intent, cue, two-minute version, identity vote, need tag, stakes, verification method and predicted completion chance.
- **Sealed reserve content.** Hidden quests and interrupts that are written ahead of time but locked behind conditions or random time windows.
- **Contingency rules.** If-then rules evaluated by plain code: "if everything is done by noon, reveal the bonus quest"; "if scrolling passes 40 minutes after 6pm, fire the interrupt."
- **Question cards.** Short interactive questions the System may ask (section 7.4).
- **Reply lines.** Pre-written response variants per quest: on time, late, partial, streak, personal best, dodged. Written in the user's chosen persona.
- **Gate theme and market stock.** What this day's or week's summons and shop are themed around.
- **Wake triggers.** The rare conditions under which code should call the AI mid-day.
- **Predictions.** Expected completion per quest and for the day, so the AI can later score its own judgment.

The AI picks magnitudes (difficulty, reward size, timer length) but only inside bounds that code enforces.

### 6.2 Plan length

One or two days per plan, according to a user setting. A longer plan reduces AI calls but reacts more slowly.

### 6.3 The nightly planning flow

1. **Digest built.** Code compiles the day: per-quest outcomes and timings, predictions versus actuals, the usage digest (only if permitted), the user's debrief inputs, and `days_missed`.
2. **Pre-digest.** On-device helpers tag free text and usage patterns ("knee issue," "low energy," "38 min social scroll") and retrieve the few most relevant past notes and similar past days.
3. **Planner reads.** The strong cloud model receives the frozen prompt, the file map and a small state snapshot, plus the digest. It pulls only the files it decides it needs.
4. **Score the day.** The AI compares what it predicted to what happened. If it predicted 80% and the user hit 40%, it learns it misjudged them. This is the learning signal.
5. **Update memory.** It patches the profile, patterns, stats, codex and needs map, and writes handoff notes.
6. **Draft the plan.** The next day's (or two days') script.
7. **Validate.** Code checks the plan against schema, budgets, bounds and safety. A local similarity check rejects quests that are too close to recent ones. Failures are bounced back with specific errors for a limited number of retries.
8. **Set wake triggers and log decisions.** A short note on why it planned what it planned.

### 6.3b If the planning call fails

Code runs a scaled-down version of the previous plan so the world never goes dark. The user sees a normal day.

### 6.4 Mid-day AI wakes

Rare and budgeted. Valid reasons: the user reports illness, travel or a big schedule change, the user asks for a replan, or a plan-authored wake trigger fires. Mid-day wakes are the exception, not the loop.

### 6.5 Random-time behavior

The AI can ask for things at "random" times, such as questions, hidden quests and interrupts. These are authored into the plan as sealed events with a time window and conditions. Code rolls the exact moment within the window. It feels random to the user but was planned the night before.

---
## 7. The game layer

### 7.1 Quests

**Anatomy of a quest:**

| Field | Purpose |
|---|---|
| Title and objective | What the System demands, stated in cold, concrete terms |
| Measurable target | Always concrete ("20 squats," "45 minutes of study," "3 km") |
| Timer | Every quest has one (see below) |
| Reward intent | XP, gold, Gate Keys, within code ceilings |
| Stakes | What is lost if it is dodged or expires, scaled by mode |
| Cue | The trigger that makes it obvious: a time, a place, or a stack on an existing routine ("after you brush your teeth") |
| Two-minute version | The tiny fallback, used by re-entry plans and hard days |
| Identity vote | A line tying the action to who the user is becoming ("Dawn Runner: vote cast") |
| Need tag | Which area of the user's life it serves |
| Verification method | Self-report, usage data, or Health Connect |
| Predicted completion | The AI's own estimate, scored later |

**Quest states (owned by code):** offered, accepted, in-progress, completed, partial, declined, expired, rerolled.

**Timers.**
- Every quest has a timer. Code sets minimum and maximum bounds so the AI cannot issue something absurd like "10 km in 20 minutes."
- Two types: *start within X minutes* and *finish by X*. The AI picks the type.
- Timers pause during quiet hours and sleep.
- A quest that runs out of time enters the `expired` state.

**Verification.** The phone cannot ask the AI for help mid-day, so each quest declares how it is verified when it is written. Self-report is the default. Usage Access and Health Connect (steps, sleep, workouts) are optional extra signals. The AI learns from the data it gets, so a user who ticks quests dishonestly is only corrupting their own plans. The AI should therefore write many quests that are easy to do honestly, and may occasionally include a higher-trust check *(proposed)*.

### 7.2 Dungeons

Dungeons are what make the app feel like clearing a game and not working through a to-do list.

- A dungeon is a themed chain of quests: name, rank, theme, entry condition and reward.
- 2 to 5 floors, each a quest, ending in a **boss floor**, the hardest or most meaningful task.
- Each has a time window.
- The AI designs the dungeon: the goal, the theme, the floors and the difficulty. It learns what kinds of dungeons the user actually clears.
- **Code caps** floors, total daily effort and the number of active dungeons (normally one at a time).
- **States:** locked, discovered, open, entered, floor-cleared, boss, cleared, collapsed, abandoned.
- **Failure.** A dungeon that is not cleared in time *collapses*. Depending on mode, the consequence is that it reopens smaller, or the user's rank slips (see Modes).
- Dungeon rank scales with the user's level and is a place where the taper over time shows up.

### 7.3 Hidden, event and interrupt quests

These are the signature moves.

- **Hidden quests.** Written the night before, sealed, and revealed when a condition is met ("everything cleared by noon," "after a 7-day streak").
- **Interrupt quests.** The user is sitting there scrolling, and the screen cuts in with a quest, a penalty and a reward. The System caught them. Detection uses Android Usage Access (foreground app and duration), compressed by code into a digest before the AI ever sees it. Delivery uses a high-priority or full-screen notification or a draw-over-apps overlay.
- **Interrupts are small and immediate.** "Stand up, 20 squats, 3 minutes." Anything big just gets dismissed.
- **Visible stakes.** The user sees what they gain by accepting and what they lose by declining.
- **Rarity is the feature.** Code caps interrupts (for example 1 to 2 per day), enforces quiet hours and applies a cooldown after a decline. The cap values are tuning numbers *(proposed)*. The AI chooses the moment inside those limits through its plan conditions.
- **Context makes it eerie in a good way.** "You have been idle for 47 minutes" lands harder than any generic reminder, and the memory is what makes it possible.
- **Random-time events** (section 6.5) use the same sealed mechanism.

### 7.4 Question cards

The System can ask the user things the way a chat assistant shows live UI.

- Input types come from a small fixed set: single choice, multi-select, slider, ranking, short text.
- The AI writes the content. Code renders the card.
- Each card carries a hidden reason ("learning: evening energy") so the answer is filed to the right memory location.
- The user taps, the answer is stored, and it feeds the plan.
- Code caps how many appear per day. They can be sealed random-time events.

### 7.5 Stats, ranks, classes and titles

- **Stats are AI-created and per-user.** If the user likes sports, it builds sports stats. Every stat must **declare what real evidence moves it**, such as workouts, steps, sleep, study hours or quest history, so growth is earned and never arbitrary.
- **Restraint principle.** Start with about 3 stats, add at most one per week, and only when observed behavior earns it *(proposed numbers)*. Left alone, the AI would invent 15 stats and a wall of lore.
- **Ranks** (E to S, or whatever fits the user's world) show competence visibly.
- **Titles** are earned from real patterns ("Never-Missed-Twice," "Dawn Runner"). They are identity, not decoration.
- **Class changes** are gated events that the System decides the user is ready for.
- Names and flavor belong to the AI. Thresholds, XP curve and limits belong to code.

### 7.6 The System's voice and personas

- Cold, terse, second person, no chattiness. The restraint is what makes it feel real.
- Replies on quest completion are **pre-written by the nightly plan**: variants for on-time, late, partial, streak, personal best and dodged. Code picks the matching one. It costs nothing at runtime but feels personal.
- A **live AI call** is reserved for rare, special moments and is budgeted.
- The voice adjusts by mode (see below) and by persona (next). The AI reads the person within the mode.

#### Personas

The voice described above is the **default persona: The System**. It is the cold Taskmaster from the manhwas, and it is what every user gets unless they choose otherwise. On top of it the user can pick an alternative persona. A persona is a different character wearing the same System, and it is a small addition that makes the app feel alive.

**Starting roster** *(proposed, and meant to grow)*:

| Persona | Voice | What it does to the content |
|---|---|---|
| **The System** (default) | Cold, terse, procedural | Grounded quests, classic dungeon themes, stat and title names in the manhwa tradition |
| **Sarcastic** | Dry, deadpan, mocks the situation and the user's excuses | Absurd framing, ridiculous dungeon and boss names, quests worded as running bits |
| **Cute** | Warm, bubbly, playful, dramatically sad about a skipped quest | Whimsical themes, mascot-style names, tiny cheerful quests, collectibles that feel like charms |

More can be added later: a hype coach, an ancient sage, a rival. Each one is just another style guide.

**A persona shapes the whole presentation layer, not only the replies:**

- Quest titles and how objectives are worded
- Dungeon, floor and boss names and themes
- Every reply line variant, notification, interrupt, warning and insight
- Question card wording
- The flavor of stat, title, class, relic and Gate names
- The framing of quests. A Sarcastic persona may issue something that sounds absurd: *"Your chair has filed a complaint. Stand up for 3 minutes."* Or a boss floor described as *"25 minutes of studying, defended against your phone, which has been scheming."* A Cute persona may issue *"Tiny quest! The water goblin demands one glass of water."*

**A persona never changes the rules.** Absurd is flavor, not content.

- Every quest from every persona still has a measurable target, a timer inside code bounds, a verification method, stakes and a reward inside the ceilings.
- Funny must not mean harder, longer, riskier or less verifiable. If a joke cannot be expressed inside the bounds, the validator rejects that quest like any other.
- The XP curve, odds, penalties, mode targets, budgets, states and the safety floor are identical for all personas.
- **Mode and persona are independent.** The mode decides how hard the System pushes. The persona decides how it sounds. Sarcastic with No Mercy means relentless roasting of the user's dodges with exactly No Mercy's penalties. Cute with Hard means a cheerful voice delivering real stakes (*"Aww, skipped again. That's minus XP. We try again!"*).
- **Blunt about behavior applies to every persona.** Sarcasm aims at what the user did and at their excuses, never at who they are.
- If the safety floor's crisis handling ever triggers, the System drops the persona and speaks plainly *(proposed)*.

**How personas work in practice:**

- **Style guides.** Each persona has a read-only style guide in `core/` covering voice rules, vocabulary, humor limits and example lines. The chosen persona is recorded in the user's profile, and the planner reads the guide when it writes the plan.
- **No extra cost.** Reply lines are pre-written in the plan, so a persona adds no AI calls.
- **Choosing.** The user picks a persona in the awakening scene next to the mode, and can change it any time in settings. There is no lock-in, unlike Hard and No Mercy. A switch applies from the next plan, because the current plan's lines are already written *(proposed)*.
- **Consistency.** The AI does not blend personas. The weekly review checks that the voice stayed in character.
- **Staying fresh.** Sarcasm and cuteness go stale fast, so the local anti-repetition check also runs on reply lines and quest framings, not only on quests *(proposed)*.
- **Fit learning.** If a user keeps ignoring or dismissing a persona's lines, the AI can offer a switch through a question card *(proposed)*.

---

## 8. Intensity modes

The user picks how hard the System pushes. This happens in the awakening scene itself, framed as the System asking *"How hard do you want me to push?"*, so choosing it is the first commitment ritual.

| | Standard | Hard | No Mercy |
|---|---|---|---|
| Voice | Cold, terse | Blunt, no cushioning | Blunt, calls out every dodge |
| Expected quest completion | ~75% | ~60% | ~50% |
| Missed day | Lose that day's XP and gold, streak resets | Lose XP and gold, streak resets, a slice of banked XP is cut | Larger cut, rank can drop |
| Vetoes | A few per week | Rare | None |
| Dodged quest | Noted | Called out, stakes raised | Stakes raised, and the same quest returns until cleared |

The Voice row above describes the default persona. Other personas express the same mode in their own style (see 7.6), with identical rules and penalties.

**Rules that make the modes work**

- **Lock-in.** Once the user picks Hard or No Mercy they cannot drop down for 7 days. Without lock-in people bail at the first sting and the mode means nothing. Going up is always instant.
- **The AI reads the user inside the mode.** The mode sets the ceiling and the AI decides how much of it to use. A user who dodges until pushed gets the full push. A user who is already overperforming gets bigger quests, not nagging.
- **Real losses.** Banked XP and gold actually get cut, because loss aversion is where much of the motivation comes from. Penalties are percentage-based with a cap per day and a cap per week, so a bad stretch hurts but does not bury the user.
- **Starting tuning values** *(proposed, to be tuned in playtests)*: Standard forfeits the missed day's earnings and resets the streak with no cut to banked totals. Hard cuts roughly 10% of banked XP and gold per missed day, capped near 25% per week. No Mercy cuts roughly 20% per missed day, capped near 40% per week, and can drop one rank step.
- **Penalty ceiling.** Nobody should be so far in the hole that climbing out feels pointless.
- **Blunt about behavior.** "You skipped leg day three times" works. Attacking the person ("you're pathetic") makes users delete the app, so the voice stays on what the user did.
- **Safety floor.** One short line lives in code: no starvation or dehydration-style quests, no training through reported injury, intensity caps, a rest cadence and crisis handling. It limits what the System asks. It does not soften how it asks.
- **Streak Shield.** A market item that absorbs one missed day, which gives the shop an emotional purpose.

---

## 9. Rewards and economy

### 9.1 The five layers

1. **Instant feedback (every quest).** XP, the terse "Quest Complete" moment, a visible roll (normal, bonus or critical), and Gate Keys. This is the dopamine hit right after effort.
2. **Progress you can see (cumulative).** Stats, levels, ranks and earned titles. This is the identity layer and it can only be earned.
3. **Gate loot (the gacha layer).** Collectibles, light utilities and rare unlocks.
4. **Access rewards.** New quest chains, class changes, boss events and harder difficulty tiers. The market sells progress options, not stuff.
5. **Insight rewards.** The System tells the user something true about themselves that they did not know: *"Your best days start before 7am." "You have never failed a quest on days you trained first."* The memory makes these nearly free, and they point at real life instead of the app.

### 9.2 Why gacha works, and how we aim it at effort

Gacha is not addictive because of the items. It is addictive because of the seconds before the reveal.

- **Anticipation beats reward.** The suspense, animation and pause are the product.
- **Variable ratio rewards** build strong habits.
- **Near misses and pity** make every pull feel like progress.
- **Collection and identity** pull people toward completion.
- **Scarcity and ritual** (limited banners, daily logins) create routine.
- **Sunk cost** makes people reluctant to walk away.

We attach the same psychology to *doing*, not spending:

- **Uncertainty sits on the effort.** Completion triggers a visible roll. The suspense lands right after the work, so the brain links effort to the thrill.
- **Completion has ritual.** Sound, animation and terse System text make finishing a quest feel as good as a pull.
- **Progress is never wasted.** Visible counters ("3 more completions until a Gate opens") make consistency the thing being chased.
- **Collect identity, not loot.** Titles and codex entries record who the user has become.
- **Scarcity from behavior.** Rare windows unlock from patterns, such as a hidden Gate after a 7-day streak.
- **The base reward is guaranteed.** Randomness only affects the extras.

### 9.3 Gates (summons)

- **Pull currency comes only from completed quests**, as Gate Keys (or whatever the AI themes them). **No real money, ever.**
- **Code owns the odds:** rarity tiers, fixed probabilities, a visible pity counter and the effect caps. The odds are shown to the user.
- **The AI fills the loot pool** with items themed to that user's world. A basketball player pulls a "Baseline Sprinter's Anklet." A student pulls a "Scholar's Seal."
- **Banners** are AI-designed events ("this week's Gate is themed on your weakest stat"). The AI picks the theme and code picks the schedule.
- **Duplicates convert to shards.** Shards are spent in the shop for guaranteed picks, which gives the economy its sink.
- **Interrupt quests** can roll a bonus draw.
- **Loot stays mostly collectible, cosmetic or lightly useful**: streak shields, quest rerolls, rest-day passes, short XP boosts, titles, UI themes, hidden-quest unlocks. Nothing may let the user skip the work.

### 9.4 Collectibles and the codex

- Collectibles are **souvenirs of real events**. A "Relic of the First Dawn" drops after the user's first 6am workout, and its description references what they actually did. The item becomes a memory.
- **Sets are themed to the user's world** by the AI, each with a code-capped size of about 6 to 12 items. A new set unlocks only after the last is finished.
- **Visible gaps.** The full grid is shown from the start with locked silhouettes and cryptic hints (*"Earned by finishing a quest on a day you didn't want to"*). Hints make people play toward items deliberately.
- **Tiers inside sets.** Common, rare and a few legendary entries. The final slots take real milestones or long streaks.
- **Hidden entries** do not appear until earned.
- **Completion rewards.** Finishing a set grants a title, a rank-up trial or a new quest chain.
- **No pure-luck traps.** The final entries are guaranteed by specific achievements or by pity, so nobody gets stuck hunting the last slot.
- **Guard against grind.** Entries must come from varied, meaningful actions, never from repeating one easy quest 50 times.

### 9.5 The market

- **What the user gets from it:** suspense, surprise and expression first, and some utility second.
- **Stock:** Gate summons, streak shields, quest rerolls, rest-day passes, short boosts, lifted interrupt cooldowns, access unlocks (quest chains, class trials, difficulty tiers) and shard exchanges.
- **The AI names and themes stock per user.** Code sets prices within bounds, effects and limits.
- **Sinks keep currency scarce** so levels and gold stay meaningful, and the AI cannot inflate the economy.

### 9.6 The taper

The user should end up hooked on *progress*, not on the game layer.

- The gamey layers (rolls, frequent loot) fade in frequency as a habit solidifies.
- Identity, insight and real-world results (a faster 5K, more hours studied) grow in weight.
- The healthy metric is real-world outcomes, not time in app. The app should slowly recede into the background as the habit takes over.

---

## 10. Adaptation: how the System learns the user

### 10.1 Onboarding: the Awakening

The first minutes decide whether the illusion holds, and the first three days decide retention.

- **A scene, not a form.** The System "awakens" the user with a few cryptic assessment prompts and infers the rest.
- **The letter.** A custom window where the user writes a short letter about themselves. Free text carries what no form can. The AI distills it into the profile and archives the original. The user can rewrite it every few months, since people change.
- **AI-authored questions** in the first days fill gaps, using the question cards.
- **Mode choice** (section 8) as the commitment ritual.
- **Persona choice** (section 7.6): who the user wants to hear from. The default is The System, with alternatives such as Sarcastic and Cute. It can be changed later.
- **Permissions as unlocks.** Granting Usage Access is framed as the System "gaining sight," optional and user-controlled.
- **Initial setup:** one or two specific goals, baseline, schedule, what has failed before, the Complete Day time, plan length and whether auto-run is on.
- **The first plans must be strong with almost no data**, leaning on the letter and answers.

### 10.2 What the System learns from

The letter, the question cards, per-quest completions and skips, timing, the debrief notes, usage digests, Health Connect data, and prediction-versus-actual results.

### 10.3 What it writes down

- **A profile on the user**, written slowly and used constantly: goals, constraints, patterns, what works, what fails, what to avoid.
- **Observed patterns** (best times of day, quest types completed versus skipped, what triggers dodging).
- **A needs map** (see below).
- All stored as small, compactable files, rewritten rather than only appended.

### 10.4 The needs map (adaptive Maslow)

Maslow's five areas (physiological, safety, belonging, esteem, self-actualization) are used as a **starting lens, not a rulebook.**

- The profile holds a needs map in which each area has a **weight**, a **confidence** and the **evidence** behind it. For one user belonging is the strongest driver, for another it is money stress.
- The AI may **rename or split** areas to fit the person ("Craft," "Faith").
- It is learned from the same sources as everything else: if someone ignores every fitness quest and finishes every creative one, the map shifts.
- It is updated in the weekly review, and confidence starts low.
- It acts as **soft priority and diagnostic**, not a gate. If a foundation looks weak (wrecked sleep), the plan can weight toward it, but the user's own goals stay in charge.
- Each plan carries a `focus_need` and each quest a need tag, so the weekly review can check balance.
- Belonging gets attention too. Quests like "message someone you haven't talked to in a while" make the System feel like it cares about the whole life.
- **Whether the needs view is surfaced** (as an insight like "Foundation unstable: sleep averaging 5h40") or kept hidden is an open decision.

### 10.5 Prediction versus actual

Every quest and day carries the AI's prediction. After close, the AI scores itself. Over time this calibrates difficulty to the mode's target (about 75%, 60% or 50%) and sharpens its model of the person. If the user completes everything, quests ramp up. If they miss a lot, the AI either shrinks them or holds the line, depending on mode and evidence.

### 10.6 The weekly review

A longer session run by the strong model. It rewrites patterns, compacts memory, merges near-duplicates, checks the balance of needs, reviews which quest types and timings worked, retunes how much of the mode's ceiling to use, and may unlock a new stat, title, set or class.

### 10.7 World phases

Awakening, calibration, growth, plateau and maintenance. The taper happens across these.

---

## 11. The self-improvement foundation

The System encodes a coaching loop assembled from methods with reasonable research support. These are working foundations, not gospel: effect sizes vary by study.

| Method | What it contributes | Where it lives in the app |
|---|---|---|
| **Specific, challenging goals plus feedback** (Locke & Latham) | Vague goals underperform | Quests have measurable targets and fast feedback |
| **Self-monitoring** | One of the most effective behavior-change techniques | Stats, the day tally, the System watching and reporting back |
| **Implementation intentions** (Gollwitzer) | "If X, then Y" plans improve follow-through | Cues and contingency rules |
| **Tiny starts and cue-anchoring** (Fogg, Lally) | Habits form through repetition in a stable context, and the timeline varies | Two-minute versions, no "21 days" promises |
| **Deliberate practice and flow** | Growth lives just past current ability | Mode-calibrated completion targets |
| **Self-determination theory** | Sustained motivation needs autonomy, competence and relatedness | Mode choice, veto allowance, visible competence, belonging quests |
| **Self-compassion after failure** | Spiraling after a slip makes the next slip likelier | A clean reset path, "never miss twice," behavior-focused callouts |
| **Atomic Habits** (Clear) | The mechanics of making it stick | See below |
| **Adaptive Maslow** | What to work on | The needs map |

**Atomic Habits in the plan:**
- **Identity.** Every action is a vote for who you are becoming. Each quest carries an identity vote.
- **Four laws.** *Obvious*: every quest has a cue. *Attractive*: dungeon theming and the anticipation roll. *Easy*: the two-minute version. *Satisfying*: the instant Quest Complete moment and reply lines.
- **Environment design.** The AI can issue setup quests like "put your shoes by the door tonight" or "move the game off your home screen." With usage data it can eventually spot which apps pull the user into scrolling.
- **Goldilocks rule and never miss twice** match the calibrated difficulty and the re-entry logic.

**Where we deliberately depart from the science.** Penalties often backfire in real behavior change, and heavy extrinsic rewards can erode intrinsic motivation. We chose pressure anyway, because many users need it and loss aversion is well documented. We manage the risks through opt-in modes, capped penalties, behavior-focused voice, the taper away from game rewards and a shift toward real-world results.

---

## 12. The brain: memory and files

The AI works like an agent with a folder of small files, so it only loads what it needs.

### 12.1 Always loaded (small, cacheable)

- The **frozen system prompt**, cached so repeat runs barely pay for it.
- **MAP:** an index of every file with a one-line description and last-updated time, regenerated automatically by code so it never drifts.
- A **tiny state snapshot:** level, active quests, why this run happened, the time.

### 12.2 The folders

```
core/     identity, rules, persona guides       (read-only, frozen)
user/     profile, patterns, goals             (includes the letter's distillation and the needs map)
world/    stats, classes and titles, codex, lore   (the "world bible")
quests/   active, history summary, archive
ops/      schedule, events, decisions log
scratch/  notes to self
```

### 12.3 Rules

- **Each file starts with a one-line description header,** which is how the map stays accurate.
- **Size budgets per file,** enforced by code. If a file exceeds its limit, the AI must compact it before adding more.
- **Section reads and patch writes,** so it never loads or rewrites a whole file for a small change.
- **Handoff notes.** Every run ends with a line or two in notes to self, so the next run starts with context without rereading history.
- **Raw history lives in the archive** and is almost never opened. The AI reads summaries.
- **Decision log.** A short "why I issued this" record, which feeds the weekly review and makes debugging easy.
- **`core/` is read-only at the tool level**, not just by instruction. The AI can evolve the world but never its own constraints.
- **Read-before-write for key decisions.** Changing a stat or issuing a hidden quest requires a prior read of the world bible. If the AI skips it, the tool returns an error telling it to check first.
- **World bible.** The stats, sets and rules the AI invented, and why. This prevents renaming, forgetting and contradiction.

---
## 13. Who owns what: frozen versus free

The system prompt is the gold, but it only works if the boundary is crisp. **Enforcement lives in code, not just in the prompt.**

| Frozen (code-enforced) | Free (the AI's sandbox) |
|---|---|
| The UI grammar: a small set of components the AI can fill and arrange but not invent | Which stats exist, what they are called, how they are derived |
| The economy: XP curve, level thresholds, reward ceilings, shop price bounds | Quest content, chains, hidden quests, boss events |
| Rarity odds, pity, effect caps | Classes, titles, ranks and set themes, named to fit the user |
| State machines for days, quests, dungeons and plans | Dungeon design and floors |
| Penalties, caps and mode rules | Loot pool contents and flavor |
| Budgets (nudges, interrupts, questions, tokens, quiet hours) | Reply lines, quest framing and voice details within the mode and persona |
| Safety floor | When to appear and what to ask |
| Wake limits and the permitted trigger types | What to remember, and how it is organized |
| `core/` files | Its own wake rules and thresholds, inside the outer bounds |

---

## 14. The environment the AI lives in

### 14.1 Signals (what the system perceives)

Every signal arrives as an event with a reason for the run.

- `quest_accepted`, `quest_completed`, `quest_declined`, `quest_expired`
- `idle_detected`, `scroll_threshold_hit` (computed by code from usage)
- `schedule_trigger_fired`, `day_closed`, `weekly_review_due`
- `app_opened`, `health_data_synced`
- `user_message` and `question_answered`

### 14.2 States (owned by code; the AI reads, it does not set)

| Area | States |
|---|---|
| **Day** | planned, active, closed, missed |
| **Quest** | offered, accepted, in-progress, completed, partial, declined, expired, rerolled |
| **Dungeon** | locked, discovered, open, entered, floor-cleared, boss, cleared, collapsed, abandoned |
| **Plan** | drafting, validated, active, amended, closed, reviewed |
| **Day type** | normal, boss day, recovery, rest, catch-up |
| **User** | active, idle, scrolling, in-quest, resting, sleeping, away |
| **User overrides** | sick, travel, exams, "leave me alone" mode (must exist from day one and the System must respect them) |
| **World phase** | awakening, calibration, growth, plateau, maintenance |
| **System mode** | planning, executing, intervening, reviewing, dormant |

### 14.3 Budgets: the physics of the world

Maximum nudges and interrupts per day, a question-card cap, a token budget, a cooldown after a declined interrupt, quiet hours, a rest cadence and mid-day wake limits. Numbers are tuning values *(proposed)*. When a budget is spent, tool calls fail with a clear message and the AI adapts.

### 14.4 Tool permission tiers

- **Free:** read file sections, write notes, patch memory, semantic search.
- **Validated:** submit a plan, propose a new stat, set or class. Code checks bounds and requires prior reads.
- **Gated:** interrupts, hidden quests, class changes. Budgets and cooldowns apply.
- **Forbidden:** editing `core/`, setting XP directly, changing odds, altering penalties.

Creative acts (new stats, new sets, a new dungeon) are authored as proposals inside the plan or the weekly review, and code validates every one.

---

## 15. The prompts (the gold)

The system prompt is the product's core asset. It is a description of the world the AI lives in, so the sections above are its raw material.

**The frozen system prompt contains:**
1. **Identity and voice.** Who the System is, the persona style guides, and what it never does.
2. **The world rules.** The frozen economy, UI primitives, modes and states.
3. **The tool contract.** What it can do, when, and what it cannot touch.
4. **Design philosophy.** Restraint, grounding in real evidence, calibration to the mode's target, surprise, and the coaching loop from section 11.
5. **Memory protocol.** What to record, how to compact, and to read before acting.
6. **The safety floor.** One short, non-negotiable block.

**Separate task prompts** *(proposed)*: the nightly planning prompt, the weekly review prompt and the awakening prompt for onboarding. They share the frozen base and add the task. The nightly planning prompt, which defines the plan structure the AI must produce, is the single most important text in the project.

---

## 16. Platform and technology

### 16.1 Android only

- **Usage Access** reports the foreground app and usage time. It is opt-in, so it is framed as the System gaining sight. The user can also choose to give the AI app-usage context or not.
- **Interrupt delivery:** high-priority or full-screen notification, or a draw-over-other-apps overlay for the strongest effect (extra permission).
- **Scheduling:** WorkManager and exact alarms. Doze mode makes timing fuzzy, so design for "around 6am," not "6:00:00."
- **Health Connect** for steps, sleep and workouts, which also helps verification.
- **Background auto-run** is best-effort and subject to manufacturer app-killing.
- **Play Store policy** must be checked early. The battery-optimization exemption, Usage Access and overlay permissions can all draw review attention.
- **Offline-first.** The stored plan runs on the device. Completions log locally and sync later.

### 16.2 The AI stack

- **The planner is a strong cloud model.** A small local model cannot hold the memory, the rules and a valid plan at once, and plan quality is the whole product, so local planning is off the table.
- **OpenAI-compatible API,** so the provider is a swappable setting. Design for a strong model and do not compromise the plan for a weaker one.
- **Prompt caching** on the frozen prompt and the map.
- **Structured output or JSON-schema mode** where the provider supports it, plus a validate-and-retry loop.
- **Cost.** One strong-model call per day per user should land around cents per month. Confirm with real token counts once the prompt exists.
- **Cheaper model for rare mid-day wakes** *(proposed)*.

### 16.3 Small on-device models as stagehands

Small local models do the narrow, cheap jobs that make the planner's job easier. The big model does the thinking, the small one does the filing.

### 16.4 Privacy

- The planner sees a **summarized digest**, never a raw app list.
- Usage data is summarized and kept on-device where possible.
- The user can see and toggle which signals are shared.
- This matters for trust and for Play Store review.

---

## 17. Embeddings: what small models are used for

Embeddings turn text into vectors so similar meaning lands close together. That gives cheap, offline, no-LLM semantic matching.

1. **Memory retrieval.** As months of notes pile up, the planner searches ("days like tomorrow," "times the user mentioned their knee") and gets 5 snippets instead of whole files. This is the biggest token saver.
2. **Anti-repetition.** Every quest and dungeon is embedded, and code rejects a new one that is too close to recent ones. This directly attacks the "generic by week two" risk.
3. **Reading free-text notes offline.** "Ran 3k, knee felt off" matches tags like injury or fatigue, so contingency rules can react with no network.
4. **Picking reply lines.** Match the user's situation to the pre-written variants.
5. **Memory compaction.** Cluster near-duplicate observations so the weekly review can merge them.
6. **Similar past days as evidence,** to sharpen prediction versus actual.

Practical notes: models in the tens of megabytes (MiniLM, BGE-small or E5-small class, multilingual if needed; verify which are current before choosing) run fine on Android via ONNX Runtime or TFLite. No vector database is needed: a few thousand vectors in SQLite with brute-force cosine similarity is instant. **The files remain the source of truth and embeddings are a rebuildable index.** Pin the model version, since swapping it means re-embedding. Embeddings find *similar*, not *true*, so they suggest and the AI and structured files decide.

---

## 18. Failure handling

- **Planning call fails or returns garbage:** retry with specific validation errors a limited number of times, then run a scaled-down version of the previous plan.
- **Tool call rejected:** the AI receives a clear error and adapts.
- **User ignores everything for a week:** missed-day penalties apply by code, and the return flow handles the rest.
- **Model unreachable:** pre-generated fallback content keeps the day running.
- **Background auto-run killed:** Complete Day still works.
- **Map or memory drift:** the map is regenerated by code, and the weekly review compacts and reconciles files.

---

## 19. Risks and how the design answers them

| Risk | Response |
|---|---|
| **Plan quality is the whole product.** Generic plans by week two kill the illusion. | Strong model, rich memory, prediction-versus-actual, anti-repetition filter, weekly review |
| **First three days decide retention.** The System knows nothing yet. | A strong awakening, the letter, question cards, plans built to work with little data |
| **Self-report honesty.** Fake ticks corrupt learning. | Per-quest verification methods, Health Connect and usage signals, quests that are easy to do honestly |
| **Novelty fade.** Game layers wear off. | Insights, identity and real-world results grow while gamey layers taper |
| **Drift and inconsistency.** The AI renames things and forgets rules. | World bible, read-before-write, auto-generated map |
| **Over-creativity.** Fifteen stats and a lore wall. | Restraint principle and set-size caps |
| **Ungrounded stats.** Growth that is not earned. | Every stat declares its evidence |
| **Economy inflation.** | Code owns rewards, prices and odds, plus sinks |
| **Loot undermining the work.** | Light utilities only, nothing skips quests |
| **Hard modes causing churn.** | Opt-in, lock-in, capped penalties, behavior-focused voice, the AI reads the user inside the mode |
| **Personas breaking the rules** (an absurd quest that is unsafe, unverifiable or out of bounds). | Persona is flavor only. The same validator, bounds and safety floor apply to every persona |
| **Gacha ethics.** | Keys from effort only, odds shown, pity, no real money |
| **Android policy and OEM quirks.** | Check early, treat auto-run as best-effort, keep Complete Day as the fallback |
| **Cost.** | Once-a-day planning, caching, on-device helpers |
| **Privacy.** | Digests instead of raw data, on-device where possible, visible toggles |

---

## 20. Screens and UI grammar

The AI composes only from a fixed set of components. The user never sees the reasoning, only the results.

- **Awakening** (onboarding scene, letter, mode choice, persona choice, permission unlocks)
- **Notification and interrupt overlay**
- **Quest window** (objective, timer, reward, stakes, two-minute version)
- **Dungeon map** (floors, boss, progress)
- **Stat panel and status bar** (level, rank, streak, currency)
- **Warning and title-unlock windows**
- **Question card** (the five input types)
- **Complete Day window** (tally, debrief, rewards, insight)
- **Return screen** (missed days, penalties, then Complete Day)
- **Plan reveal**
- **Gate (summon) screen** (odds, pity counter, reveal)
- **Codex** (sets, silhouettes, hints)
- **Market**
- **Profile and settings** (letter, goals, mode, persona, plan length, auto-run time, signal toggles, overrides)

---

## 21. Parked and out of scope

- **Real-world, user-defined rewards** ("an hour of gaming"). Dropped for now because it requires too much personal input.
- **User-to-user trading and shared worlds.** A possible later phase.
- **Idle-game mechanics** (progress while away). We borrow the collection instinct only.
- **A local-only planner.** Rejected on quality grounds.
- **Real-money anything.** Never.

---

## 22. Open decisions

1. **Plan reveal timing.** Show tomorrow's plan right after Complete Day, or hold it for a "new day begins" moment at the morning wake time. *Lean:* generate at close, reveal at morning.
2. **Close-window note.** Include the optional free-text note or keep the ritual tap-only. *Lean:* include it, optional.
3. **Loot design.** The AI freely names and designs items, or chooses from fixed reward types (collectible, shield, unlock, insight) and customizes flavor only. *Lean:* fixed types with AI flavor, since it is safer to balance.
4. **How collectibles are earned.** Deterministic achievements, random Gate drops, or a mix. *Lean:* a mix, with final set entries guaranteed.
5. **Surface or hide the needs map.** Silent triage, or occasionally shown as an insight.
6. **Persona roster and tone range.** The default System voice plus Sarcastic and Cute are the starting personas. Which others ship, and how much the AI may vary tone inside a persona, is still open.
7. **Scope at launch.** The System is adaptive to any area of life by design. Whether the first release should steer users toward one or two goals to keep plan quality high is undecided.
8. **Tuning numbers.** Penalty percentages, interrupt caps, budgets and set sizes are starting values to be tuned in testing.

---

## 23. Validation and build order *(proposed)*

**Before any app code, run a hand-simulated prototype in a plain chat window.**

1. Write the frozen system prompt and a starter set of memory files.
2. Write a nightly planning prompt that outputs a plan in the agreed structure.
3. Play 5 to 7 fake days: report what you did, including partial days, dodged quests and a gap.
4. Judge the plans. Do they adapt, avoid repetition, feel personal and keep their predictions honest? Do hard modes feel motivating or just annoying?

This tests the hardest part, plan quality, in an afternoon at no cost.

**Then build, roughly in this order:**
1. The plan structure and the validator (the contract).
2. The stage: day loop, quest and dungeon state machines, timers, rewards and penalties, Complete Day and the return flow.
3. The memory files, map and tool layer.
4. The awakening, letter and question cards.
5. Gates, codex and market.
6. Interrupts, usage digest and Health Connect.
7. On-device embeddings.
8. Auto-run, polish and Play Store readiness.

---

## 24. Glossary

- **System.** The AI's in-world persona and the whole game it runs.
- **Persona.** The character the System speaks as. The default is The System itself, with alternatives such as Sarcastic and Cute. It changes voice, naming and quest framing, never the rules.
- **Plan.** The structured script the AI writes, covering one or two days.
- **Day.** One run of the plan, closed with Complete Day.
- **Complete Day.** The window that says "this run ended, here is what happened" and triggers planning.
- **Dungeon.** A themed chain of quests with floors and a boss floor.
- **Quest.** A task with a target, timer, reward and stakes.
- **Interrupt quest.** A tiny, immediate quest that cuts in when the user is idle or scrolling.
- **Sealed content.** Hidden quests and events written ahead and locked behind conditions.
- **Gate.** The summon where earned Keys are spent on a draw.
- **Gate Keys.** Pull currency earned only from completed quests.
- **Codex.** The user's collection of themed sets.
- **Relic.** A collectible, tied to a real achievement.
- **Pity.** The guarantee of a top-tier drop after N pulls without one.
- **Taper.** The gradual fade of game rewards as real habits solidify.
- **Needs map.** The adaptive, weighted view of what areas of life matter to this user.
- **World bible.** The record of the stats, sets and rules the AI has invented.
- **Safety floor.** The short set of code-enforced limits on what the System may ask.
- **Frozen / free.** Code-owned versus AI-owned parts of the system.
