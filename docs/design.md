# THE SYSTEM: Design Guide

*For the agent building the app in Expo (React Native). Visual companion to `the-system-app-concept.md`. Copy and voice rules live there. Look, space, type and motion live here.*

**How to use this file.** Treat it as law. When a screen is not described here, design it from sections 1 to 4 and check it against the checklist at the end. When this file and your instinct disagree, this file wins. When two rules in this file seem to collide, the lower-numbered section wins.

---

## 1. Design intent

The app should feel like **a quiet space with one living thing in it**, not like an app made of screens and widgets. You open it and there is room to breathe, a single focal object, one line of text, and one thing to do.

Five words for the feeling: **calm, confident, warm, tactile, alive.**

The game feel does not come from HUD clutter, frames or glowing panels. It comes from four things:

1. **Motion** that has weight, overshoot and settle.
2. **Moments**: quest complete, rank up, a Gate opening, an interrupt cutting in. Each is choreographed like a game beat.
3. **Big, satisfying numbers and shapes** that react when touched.
4. **Restraint.** Everything not on screen makes what is on screen feel important.

It is **not** a terminal, not cyberpunk, not a blue holographic window, not a dashboard, not a habit tracker with cards.

---

## 2. What we took from the references

The three reference images share a vibe, and the vibe is what we copy. Never copy their layouts.

| Reference | What to take |
|---|---|
| **Planform** (black, cream, big rounded tiles) | Cream shapes sitting on near-black. Huge corner radii. Fields and buttons are solid fills, with no outlines. Lots of dark empty space. One confident wide grotesque for the identity. |
| **Yova** (warm brown, soft interlocking cards, mustard accent) | Warm, not cold, darks. Organic shapes that nestle into each other. One punchy accent color used sparingly. Big light greeting type. A small floating dock instead of a tab bar. |
| **Murasaki** (cream and black, chunky friendly type, mascot) | Two-tone confidence. Chunky, readable letterforms with personality. Rounded panels that feel like objects. Warmth and humor in the shapes, never in clutter. |

What they have in common, in one sentence: **warm near-black and bone-cream, solid soft shapes with no borders, one accent, big type, generous emptiness.**

What we add: a living focal object, spring motion, and game moments.

---

## 3. The laws (non-negotiable)

1. **No borders.** Never outline a container, button, input, card or chip. Shapes are defined by fill tone and by space around them. No hairlines, no dividers, no dashed lines, no neon strokes, no corner brackets. The only allowed strokes are data lines (a chart line), the system focus indicator for accessibility, and glyph icons.
2. **No ALL CAPS.** Not in titles, buttons, labels, chips, tabs or banners. Sentence case everywhere. No `textTransform: uppercase`, no small-caps, no wide-tracked labels. The only exceptions are single-letter ranks (E, D, C, B, A, S) shown in the display font.
3. **Every element earns its place.** If removing an element loses no information and no direction, remove it. No decorative icons, no filler labels ("Welcome back!", "Your tasks"), no section headers that restate the obvious, no placeholder text that explains the obvious.
4. **One focal point per screen.** The eye knows where to land in under a second. Hierarchy is made with size, tone and space, not with boxes.
5. **Empty space is a feature.** At least 40% of every screen is empty background. The home screen is at least 70% empty.
6. **Everything has logic.** Every element sits where it sits for a reason: primary actions in the thumb zone, related things grouped, one alignment grid, consistent spacing. If you cannot say why something is where it is, move it or delete it.
7. **Fills, not frames.** Cards inside cards are forbidden. Maximum one layer of container between the background and content.
8. **Text must be readable first.** Minimum contrast and size rules (section 17) beat style.
9. **Nothing snaps.** Every state change moves, using springs (section 8). Nothing appears or disappears instantly except by explicit rule.
10. **Dark is the world.** One theme, a warm dark space with bone-cream objects. No pure black, no pure white, no cold grays, no electric blue.

---

## 4. Color

Color is rare so that it means something. Most of the screen is Space and Bone. The accent appears only where the System is asking for attention or paying out.

### 4.1 Core palette

| Token | Hex | Use |
|---|---|---|
| `space` | `#100D0C` | The background of the whole app |
| `space-lift` | `#17130F` | Top of the background gradient, behind the Core |
| `surface-1` | `#1B1715` | Quietest raised shape (default container) |
| `surface-2` | `#262120` | Raised shape, chips, inputs |
| `surface-3` | `#322C29` | Pressed, selected, or highest raised |
| `bone` | `#F1EBDD` | The hero color: focal shapes, primary buttons, the Core |
| `bone-dim` | `#DDD5C4` | Pressed bone, secondary bone shapes |
| `ink` | `#14110F` | Text and icons on bone |
| `text-1` | `#F1EBDD` | Primary text on dark |
| `text-2` | `#B0A79A` | Secondary text on dark |
| `text-3` | `#867E73` | Quiet hints on `space` and `surface-1` only. Never carries required information |

### 4.2 Accent and meaning

| Token | Hex | Use |
|---|---|---|
| `ember` | `#F5A524` | The System's attention: the active quest, the primary System action, rewards and positive numerals, the liquid fill of a running timer |
| `ember-container` | `#3A2B10` | Tinted fill behind ember-meaning content |
| `on-ember-container` | `#FFD08A` | Text on that fill |
| `clay` | `#E8684A` | Stakes and loss only (penalties, skipped cost, rank slip). Never decoration |
| `clay-container` | `#3A1C16` | Tinted fill for stakes |
| `on-clay-container` | `#FFB4A3` | Text on that fill |
| `sage` | `#9CCB8F` | Cleared, completed, safe |
| `sage-container` | `#1E2B1B` | Tinted fill for cleared items |
| `on-sage-container` | `#C9EDBE` | Text on that fill |

### 4.3 Rarity (Gates and Codex only)

| Tier | Color |
|---|---|
| Common | `bone-dim` |
| Rare | `#8DB7E0` |
| Epic | `#B79CE6` |
| Legendary | `ember` |

Rarity colors appear in reveal moments and on collected items, nowhere else.

### 4.4 Rules

- **One accent per screen.** `ember` is the default. `clay` may appear next to it only to show stakes.
- **The signature pairing** is bone shapes on space. The main focal element of a screen is usually bone. Everything else is tonal dark.
- **The background** is a vertical gradient from `space-lift` (top) to `space` (bottom), with an optional very soft `ember` radial glow behind the Core at 6 to 12% opacity, and a faint film grain at 3 to 4% opacity. Nothing else decorates the background.
- **No gradients on text or buttons.** Fills are flat.
- Color never carries meaning alone. Pair it with a glyph, a word or a shape change.

---

## 5. Typography

Fonts matter most. Two families only.

### 5.1 Families

| Role | Family | Weights | Why |
|---|---|---|---|
| **Display** (titles, numerals, the System's lines) | **Bricolage Grotesque** | 600, 700 | A grotesque with character in its details but fully readable. It gives the app a voice that is not generic. |
| **Text** (body, labels, buttons, captions) | **Figtree** | 400, 500, 600 | Friendly geometric sans, very readable at small sizes, calm next to the display face. |

Both are on Google Fonts and available for Expo through the `@expo-google-fonts` packages (Bricolage Grotesque ships static weights 200 to 800). Check the exact package name and weight imports for Figtree at install time.

If after seeing it on a device the pair does not feel right, swap candidates by changing the font tokens only. Alternatives to try: **Gabarito** (chunkier, more playful, closer to the Murasaki feel), **Familjen Grotesk** (drier), **Instrument Sans** (cleaner text face). Never mix more than two families.

### 5.2 Scale

| Token | Size / line | Family and weight | Use |
|---|---|---|---|
| `display-xl` | 64 / 64 | Display 700 | Hero numerals (timer, tally, level) |
| `display-l` | 44 / 48 | Display 600 | The System's main line on Space, ceremony text |
| `display-m` | 32 / 38 | Display 600 | Screen subjects, quest titles |
| `title` | 24 / 30 | Display 600 | Section subjects, item names |
| `body-l` | 18 / 27 | Text 400 or 500 | Primary reading text |
| `body` | 16 / 24 | Text 400 | Default text |
| `label` | 14 / 20 | Text 500 | Buttons, chips, small labels |
| `caption` | 12 / 16 | Text 400 | Hints. Never smaller than 12 |

### 5.3 Rules

- **Sentence case always.** "Quest complete", not "Quest Complete" and never "QUEST COMPLETE".
- **Display tracking** is slightly tight (minus 1 to 2%). Text tracking is zero. Never add positive tracking to labels.
- **Left-aligned by default.** Center only in ceremonial moments (Complete Day, Gate reveal, rank up, awakening). Never justify.
- **Line length.** Display text wraps at about 20 to 28 characters per line. Body text at 40 to 60.
- **Numerals are heroes.** Show important numbers large, in the display font, with a small unit beside them only when the unit is not obvious. Use tabular figures where the font supports it. Otherwise give timers fixed-width slots so they do not jitter.
- **Weight carries emphasis,** not color or underline. Max two weights per screen.
- **Text on bone** is always `ink`. Text on dark is `text-1` or `text-2`.
- Respect the user's system font size. Layouts must survive 130% scale without clipping.

---

## 6. Shape and surfaces

Shape is the main visual language, since there are no borders.

### 6.1 Shape vocabulary

Four shapes only:

- **Pebble.** A soft, organic rounded form. Used for hero objects and floor nodes.
- **Pill.** Fully rounded rectangle. Buttons, chips, the dock, notices.
- **Arch.** A tall form with a rounded top, like a doorway. Used for dungeons, Gates and the plan reveal.
- **Circle.** Currency glyphs, avatars of nothing, small status dots only when they carry meaning.

### 6.2 Radius scale

| Token | dp | Use |
|---|---|---|
| `r-sm` | 16 | Small chips inside a shape |
| `r-md` | 24 | Inputs, small tiles |
| `r-lg` | 32 | Cards, tiles |
| `r-xl` | 44 | Focal cards, bottom sheets (top corners) |
| `r-full` | 999 | Pills and circles |

Inner radius equals outer radius minus the padding between them, so nested shapes stay concentric.

On Android, `borderRadius` draws circular arcs. For hero shapes and focal cards, draw smooth superellipse corners with Skia or SVG paths so they look softer than stock rounded rectangles. Ordinary containers can use `borderRadius`.

### 6.3 Surfaces and elevation

- **Elevation is tone, not shadow.** Higher means lighter: `surface-1`, then `surface-2`, then `surface-3`, and `bone` for the hero.
- **Shadows** are allowed only on floating elements (the dock, bottom sheets, interrupt takeover): large blur, low opacity, warm-black.
- **No glassmorphism or blur** in v1. It costs performance and adds visual noise.
- **No cards inside cards.** A container holds content directly. If you feel you need a nested container, use spacing or tone change instead.

---

## 7. Space and layout

- **Base unit 4.** Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Screen margins:** 24 horizontal. Respect safe areas. The app is edge-to-edge, with a transparent navigation bar.
- **Vertical rhythm:** gaps between unrelated groups are at least 32. Within a group, 8 to 16.
- **Thumb zone.** Primary actions live in the bottom third, full width minus margins. Information lives in the upper two thirds.
- **Touch targets:** at least 48dp, and 56dp for primary actions.
- **One alignment grid.** Everything left-aligns to the 24dp margin unless it is deliberately centered for a ceremony.
- **Fill the screen with emptiness first,** then place the focal object, then add the minimum supporting content. Never start by filling the screen and then deleting.
- **Scrolling** only when content truly exceeds the screen. Prefer one-screen layouts.

---

## 8. Motion

Motion is what makes it feel premium and alive. The approach follows Material 3 Expressive: **spring physics, not tweened curves.**

### 8.1 Two kinds of spring

- **Spatial springs** move things: position, size, scale, shape morphs. The expressive set overshoots a little and settles.
- **Effects springs** change appearance: opacity and color. They never overshoot.

Use the **default** speed for most motion, **fast** for small elements, **slow** for large ones.

### 8.2 Spring tokens

Values are the Material 3 Expressive spring tokens (stiffness plus damping ratio, mass 1). The last column is the damping value to pass to Reanimated's `withSpring`, which expects a damping coefficient and not a ratio. The conversion is `damping = 2 × ratio × √stiffness`.

| Token | Stiffness | Damping ratio | Reanimated damping | Use |
|---|---|---|---|---|
| `spatial-fast` | 800 | 0.6 | 34 | Small things: presses, chips, toggles, icon pops |
| `spatial-default` | 380 | 0.8 | 31 | Most movement: sheets, cards, the Core |
| `spatial-slow` | 200 | 0.8 | 22.6 | Large things and hero moments: full-screen transitions, Gate reveal |
| `spatial-calm` | 700 | 0.9 | 47.6 | Standard non-bouncy movement (lists reordering, scroll-linked motion) |
| `effects-fast` | 3800 | 1.0 | 123 | Small fades and color changes |
| `effects-default` | 1600 | 1.0 | 80 | Most fades and color changes |
| `effects-slow` | 800 | 1.0 | 56.6 | Slow fades, glow changes |

Define these once in the theme and never hardcode spring numbers in components. Tune by feel on a real mid-range Android device, since the conversion assumes mass 1.

### 8.3 Behaviors

- **Press.** On touch down, scale to 0.96 with `spatial-fast` plus a light haptic. On release, spring back with overshoot.
- **Entrances.** Elements rise 16 to 24dp while fading in. Stagger by 40 to 60ms, max 6 staggered items, total under 600ms.
- **Exits** are quicker than entrances (about 70% of the time) and never bounce.
- **Screen transitions.** Prefer a container transform: the tapped shape grows into the destination screen. Where that is not practical, use a `spatial-default` slide-and-scale plus an `effects-default` fade. Never a hard cut.
- **Shape morphing.** The Core and key shapes morph between forms by interpolating sampled outlines, never by crossfading.
- **Numbers** count up with `effects-default` easing when they change, and never jump.
- **Text** appears line by line, rising and fading. **No typewriter effect** (that reads as terminal).
- **Lists** animate insert, remove and reorder with layout animations.

### 8.4 Ambient motion

- The Core breathes: scale change of 3% or less, cycle of 6 to 10 seconds.
- The background glow and grain drift extremely slowly, with cycles of 12 to 20 seconds.
- Ambient motion pauses when the app is backgrounded or the screen is not focused.

### 8.5 Moment choreography (the game beats)

Every major moment follows three beats:

1. **Anticipation** (0.5 to 1.2s). The scene dims a little, the Core contracts, a quiet hold. The pause is the product.
2. **Burst.** `spatial-fast` overshoot, a color bloom in the relevant color, a radial light, a heavy haptic.
3. **Settle.** Text rises, numbers count up, and the scene returns to calm.

Moments: quest complete (small, 400ms total), roll result (bonus or critical gets a bigger burst), dungeon cleared, rank up, title unlock, Gate reveal (the biggest), Complete Day ceremony, plan reveal.

Rules for moments:
- **Always skippable** with one tap.
- **Never longer than 2.5 seconds** before the user can act.
- **Scale with importance.** A common quest gets a short beat and a legendary pull gets the full one.

### 8.6 Reduced motion

When the system reduce-motion setting is on: no overshoot, no ambient loops, no bursts. Replace motion with 200ms fades and a static glow. Information must never depend on motion.

---

## 9. Haptics and sound

**Haptics** (via `expo-haptics`) are part of the feel and on by default.

| Event | Haptic |
|---|---|
| Chip or toggle change | Selection tick |
| Button press | Light impact |
| Accept a quest | Medium impact |
| Quest complete | Success notification |
| Boss cleared, rare or better reveal, rank up | Heavy impact, then success |
| Interrupt arrival | Warning notification |
| Ambient motion | Nothing |

**Sound** is optional and off by default in v1. If added later, keep it short, soft and organic (wood, glass, soft chimes), never synthetic bleeps.

---
## 10. The Core

The Core is the one living thing in the app. It is the visual identity of the System and the user's presence in the world.

**What it is.** A single soft organic form, `bone` colored, drawn with Skia as a closed path that can morph. About 38% of the screen width on Space. It has a very subtle inner tonal gradient (bone to bone-dim) so it reads as an object, not a flat sticker.

**What it shows.**

| State | Look |
|---|---|
| Idle | Slow breathing, soft ember glow behind it at about 6% |
| Quest running | A liquid fill in `ember` rises inside it as the timer runs down, and the remaining time sits below in `display-xl` |
| Boss day | Larger, slower breathing, glow at about 12% |
| Day ready to close | The form opens into an arch (a gate), inviting the user to close the day |
| Interrupt | Ripple through the screen, the Core expands to take over the full screen |
| Resting or override | Dimmed, no glow, no breathing |
| Planning (after Complete Day) | Slow pulse, glow tightening and loosening. No "AI is thinking" text |

**Rank is shown by the Core's form, not by a badge** *(proposed, see section 22)*. The form progresses with rank: E is a smooth circle, then each rank adds lobes and softens into richer shapes (circle, soft-burst, cookie, clover, flower-like), echoing Material 3 Expressive's shape set. Rank-up is a visible morph into the next form.

**Interaction.**
- Tap the Core: it does the primary thing for the current state (open the current quest, open the close-day flow).
- Press and hold: it contracts, then reveals one quiet line of context (for example the streak or time until the next window).
- It reacts to touch with a small squash and spring.

**Implementation.** Sample the outline as about 64 points. Morph by interpolating point sets. Render in a Skia canvas, with the liquid fill clipped to the path. Pause when not focused.

---

## 11. The Space (home screen)

The main screen is a space of its own. It has only these things:

1. **The Core**, center or slightly below center.
2. **One System line** above it, in `display-l`, at most 10 words. It changes with state: *"Three floors today."* *"Eleven minutes left."* *"Day is ready to close."* It rises in line by line when it changes.
3. **One primary action** in the thumb zone, a `bone` pill. The label changes with state: *Begin*, *Resume*, *Close the day*.
4. **The dock**, a small floating pill that fades to 30% after 3 seconds of no touch and returns on touch.

That is all. No cards, no widgets, no stat strip, no greeting.

Optional single quiet extra: when it is meaningful, one `text-3` caption near the top left (the streak, "Day 12"). Never more than one.

Everything else (the full plan, stats, collection, market) is one gesture or one tap away and never visible by default. Swipe up from the Core opens Today.

Empty days, resting days and fresh installs look the same: the Core and a line. The empty state is the design.

---

## 12. Navigation

- **Four destinations**, reached from the floating dock *(proposed)*:
  - **Space** (home)
  - **Today** (the plan: dungeon, floors, quests)
  - **Vault** (Codex, Gates, Market)
  - **You** (stats, titles, history, settings)
- **The dock** is a floating pill, `surface-2`, about 64dp tall, centered at the bottom with margin. Four solid glyphs. The selected destination has a `bone` pill behind its glyph and shows its label. Other glyphs show no label.
- Detail screens and moments open as **full-screen sheets or takeovers** with a clear close or back action in the top left, never as new tab bars.
- **No hamburger, no drawer, no floating action buttons, no top app bars with titles on every screen.** A screen title appears only when it adds information.
- Back gesture and system back always work and always reverse the transition.

---

## 13. Components

All components are built from tokens. No hardcoded colors, sizes or springs.

### 13.1 Button

- **Primary:** `bone` fill, `ink` text, pill, height 60, full width minus margins. One per screen.
- **System action** (accepting an interrupt or System-issued event): `ember` fill, `ink` text.
- **Secondary:** `surface-2` fill, `text-1` text, pill, height 52.
- **Quiet text action** (skip, later): `text-2`, no container, 48dp hit area.
- **Pressed:** scale 0.96 and darken one tone. **Disabled:** 40% opacity, no scale.
- Labels are one or two words, start with a verb, sentence case: *Begin*, *Accept*, *Close the day*.

### 13.2 Chip

Pill, `surface-2`, `label` text. Selected becomes `bone` with `ink` text. Stakes chips use the `clay-container` fill, reward chips use `ember-container`. A chip never has an outline.

### 13.3 Shape card (the default container)

`surface-1` or `surface-2` fill, `r-lg`, 24 padding. The focal card is `bone` with `ink` text and `r-xl`. A screen has at most one focal card.

### 13.4 Sheet

Bottom sheet, `surface-1`, top corners `r-xl`, a soft shadow. Drag handle only if the sheet is draggable. Opens with `spatial-default`. Dismiss by drag down or an explicit action.

### 13.5 Input

Filled `surface-2`, `r-md`, 56 tall (multi-line grows). No border. Focus lightens to `surface-3` and the caret turns `ember`. The label is the placeholder text and shrinks upward on focus. The letter field is a large `bone` surface with `ink` text and no ruled lines.

### 13.6 Question chips

For the System's question cards: large pill options stacked or wrapped, at least 56 tall, one tap answers and dismisses. Slider answers use a thick pill track with a `bone` thumb and an `ember` fill. Ranking answers use drag handles that appear only while dragging.

### 13.7 Numeral

A big number in `display-xl` or `display-l` with an optional small unit in `label`/`text-2` beside it. Rewards and positive changes are `ember`, stakes and losses `clay`, neutral `text-1`.

### 13.8 Progress (fill, not line)

Progress is shown as the fill level of a shape (the Core's liquid, a floor pebble filling) or as a thick pill track at least 12dp tall. Never a hairline bar.

### 13.9 Notice

A small floating pill at the top that rises in, holds 2.5 seconds and leaves. Used for rewards and small confirmations. It never blocks input.

### 13.10 Switch and selection

Large pill switch (52 by 32), `bone` thumb, `ember` track when on. Segmented choices are a row of pills where the selected one slides a `bone` shape behind it with `spatial-fast`.

---

## 14. Iconography

- **Solid, filled glyphs only.** No thin line icons (they read as outlines). 24dp grid, rounded terminals, slightly soft geometry.
- Keep a tiny custom set drawn in SVG for the identity glyphs: Space (the Core), Today (an arch), Vault (a pebble), You (a simple figure), plus xp (a spark), gold (a round coin), key (a key). For everyday glyphs (close, back, check, lock, settings), use a filled icon set such as Phosphor "fill" or Material Symbols Rounded filled.
- **Currencies** are always a glyph plus a numeral, never a word. Use at most three at once.
- **No emoji** anywhere in the UI.
- An icon that needs a label to be understood should be replaced by a word.

---

## 15. Screens

Each description is a layout and behavior spec. Copy follows section 16 and the voice rules in the concept doc.

### 15.1 Space
See section 11.

### 15.2 Today (the plan)
The day's dungeon on one screen.
- Top: the dungeon name in `display-m`, one rank letter beside it.
- Below, the **floors** as a vertical stack of shapes in reading order, top to bottom. Each floor is a `surface-2` pebble. The **current** floor is `bone`, larger, showing its title and timer. **Cleared** floors shrink slightly, turn `sage-container` and show a check glyph. **Locked** floors are `surface-1` with a lock glyph. The **boss floor** is the largest and `ember-container`.
- No connecting lines or frames between floors. Order and spacing do the work.
- Sealed or hidden quests are not shown at all until they trigger.
- Primary action at the bottom: *Begin* or *Resume*.

### 15.3 Quest
A full-screen sheet.
- Top left: back. Top: dungeon and floor name in `caption` `text-2`.
- Center: the quest title (`display-m`), the **target as the hero numeral** ("20 squats" with 20 in `display-xl`), and the timer.
- Below: the cue as a single `body` line in `text-2` ("After you brush your teeth").
- Stakes (only if present) as one `clay-container` chip, reward as one `ember-container` chip.
- Bottom: the primary action *Start* (or *Done* when running) and a secondary pill *Two-minute version*.
- While running, the Core's liquid fill is shown behind the numeral and the screen stays calm. Nothing else moves.

### 15.4 Interrupt
A takeover, the most dramatic screen in the app, used rarely.
- The screen dims and a ripple expands from the center. The Core blooms to fill the background in `bone` at low opacity.
- The System line in `display-l`, centered, one or two short sentences ("You've been scrolling for 47 minutes.").
- The quest in one line in `body-l`.
- Two stacked buttons: **Accept** (`ember`) and **Decline** (`surface-2`). Under each, the consequence as a small numeral chip: reward in ember, stakes in clay.
- Warning haptic on arrival. No red alarm styling, no flashing, no countdown shouting. The stillness is the threat.
- On Android, the native overlay version must use the same tokens, fonts and layout. Keep it to the essentials so it is easy to duplicate natively.

### 15.5 Complete Day (ceremony)
Centered, calm, paced like the end of a run in a game.
1. The Core contracts, the scene dims. *Day closed.* rises in.
2. The tally in `display-xl`: done over total, counting up.
3. Rewards as up to three numerals with currency glyphs (xp, gold, keys), counting up one after another. Roll results (bonus or critical) get a bigger burst.
4. The insight line in `body-l`, if the System has one.
5. Optional debrief: one row of mood chips and one single-line input *("Anything off-plan?")*, both skippable.
6. The Core pulses while the plan is generated. When ready, the *Plan reveal* plays or waits for morning according to the setting.

### 15.6 Return (after missed days)
Quiet, with no drama.
- One System line stating the facts ("Three days missed.").
- The cost as `clay` numerals with glyphs.
- One primary action leading into Complete Day for the last opened day.
- No scolding animation. In harder modes the copy gets blunter, the visuals stay identical.

### 15.7 Plan reveal
- The Core opens into an **arch**. The dungeon name rises in `display-l`, then a one-line description and the number of floors.
- Primary action *Enter*.
- The whole beat is under 2.5 seconds and skippable.

### 15.8 Gate (summon)
The biggest moment. Anticipation is the product.
- A quiet screen: the Core, the Key count as a numeral with the key glyph, and a pill *Open* in the thumb zone.
- **Press and hold** to open (about 0.8 seconds) so the user feels the build. The Core contracts, the hold haptic ticks, light leaks from within in the incoming rarity color before the user knows what it is.
- **Reveal:** a burst, then the item appears as a shape on a `bone` focal card: name in `title`, one flavor line in `body`, rarity as a colored pill. Rarer pulls get longer anticipation and bigger bursts.
- Below, the pity counter as one quiet `text-3` line, and a quiet *Odds* text action. Both are always present because they are the honest part of the design.
- Duplicates convert to shards with a short animation of the shape dissolving into the shard numeral.

### 15.9 Codex
- A grid of shapes per set, two or three per row. **Collected** items are `bone` shapes with the item's glyph. **Locked** items are `surface-1` shapes with a darker silhouette inside (tone only, no outlines, no question marks). Tapping a locked item opens a small sheet with its hint line.
- Set completion is shown by how full the set's shape is, not by a progress bar and not by "7/12" text unless the number is the point.
- Hidden entries do not appear until earned.

### 15.10 Market
- Two pills at the top to switch between **Gates** and **Shop** *(only as many as exist)*.
- Items are tonal shapes in a two-column grid. Each shows its glyph, name and the price as a numeral with its currency glyph in `ember`. Unaffordable items drop to 50% opacity, with no "locked" messaging.
- Buying uses a sheet with one primary action and the price repeated once.

### 15.11 You
- The Core at the top at full size, with the rank letter and level numeral beside it.
- **Stats** as a short vertical list: stat name in `title`, current value in `display-l`, a small delta in `label` (`ember` for gain, `clay` for loss). Tapping a stat opens a sheet with the evidence line ("Moved by: workouts, steps") and a simple soft trend line.
- **Titles** and **history** appear only when there is something to show.
- Settings is a quiet row at the bottom opening a plain list.

### 15.12 Awakening (onboarding)
One focus per screen, large type, large tappable pills, no step dots (the Core slowly forming is the progress).
- The scenes: the opening, the cryptic assessment prompts, **the letter**, the mode choice, the persona choice, the permission unlocks, the Complete Day time.
- **The letter** is a full-screen `bone` page with `ink` text at `body-l`, no ruled lines, a soft caret in `ember`. The rest of the app goes quiet around it.
- **Mode choice:** three stacked shapes with the mode name and one line each. Selecting one morphs the shape to `bone`.
- **Permissions** are presented as the System gaining something ("Sight"), never as a settings checklist.

### 15.13 Question card
A bottom sheet over Space. One question in `display-m`, the answer controls under it, and a quiet *Skip*. One tap on a choice answers, dismisses and files the answer. It never covers a running quest.

### 15.14 Settings
A plain list. Each row is a label and a value, grouped by space, not by dividers. No icons. Only settings that exist and matter: letter, goals, mode, persona, plan length, Complete Day time, auto-run, shared signals, overrides, sound and haptics.

---

## 16. Copy and text rules

Text is a design material. Unnecessary text is the thing the user hates most.

1. **Audit every string** with one question: *if I delete it, does the user lose information or direction?* If not, delete it.
2. **Sentence case**, always. No ALL CAPS, no Title Case On Every Word.
3. **Short.** Buttons are 1 or 2 words. Titles are 4 words or fewer. The System line is 10 words or fewer. Body text is one or two sentences.
4. **Numbers over adjectives.** "11 minutes left" beats "Almost out of time." Use real data from the user's life.
5. **No filler or pleasantries** unless the persona calls for it ("Welcome back!", "Great job!", "Let's get started...", "Here are your tasks").
6. **No labels that restate what the content already says.** A list of quests does not need the heading "Quests".
7. **No instructional text** for obvious actions. If a control needs explaining, redesign the control.
8. **Consistent terms**, matching the concept doc glossary: day, plan, dungeon, floor, quest, Gate, key, codex, relic.
9. **Currency and units** use glyphs and lowercase: "xp", never "XP". Ranks are single capital letters in the display font, the only all-caps exception.
10. **No exclamation marks** in the default System voice. Personas may use them sparingly.
11. **No placeholder tone** like "Oops!" or "Something went wrong." State what happened and what to do: "Couldn't plan tomorrow. Using a lighter version of today."
12. Copy is written by the AI in the user's persona and mode, but the UI always renders it in these styles regardless.

---

## 17. Accessibility and performance

**Accessibility**
- Contrast: body text at least 4.5:1, large text at least 3:1. `text-1` and `text-2` pass on `space` and every surface. `text-3` passes only on `space` and `surface-1`, which is why it never carries required information.
- Text never below 12sp, and scales with system font size.
- Touch targets 48dp minimum, 56dp for primary actions.
- Reduced motion mode as described in section 8.6.
- Screen-reader labels describe state, not decoration: *"Quest in progress, 11 minutes left."* The Core is a single accessible element with a state label.
- Meaning is never color-only.
- Haptics and sound have settings toggles.

**Performance**
- Target 60fps on a mid-range Android phone (around 4GB RAM). Test there, not on a flagship.
- Animate transforms and opacity on the UI thread (Reanimated worklets). No layout-thrashing animations on the JS thread.
- One Skia canvas for ambient layers (background glow, grain, the Core). Pause it when the screen is not focused or the app is backgrounded. Cap ambient layers at 30fps if needed.
- No blur and no large drop shadows except on floating elements.
- Keep image assets to a minimum. Shapes and glyphs are vector.
- Hold the splash screen until fonts and the Core are ready, so there is never a flash of fallback text.

---

## 18. Personas and the UI

The concept doc defines personas (The System, Sarcastic, Cute, and more). **Personas change copy, not structure.**

- The layout, tokens, shapes, colors and rules are identical for every persona.
- Copy follows the persona's voice but still obeys the text rules above (sentence case, short, no filler beyond what the persona genuinely needs).
- *(Proposed)* Personas may lightly alter the **motion personality** of the Core: Cute uses a lower damping ratio (more bounce), Sarcastic holds a beat longer before lines appear, The System is the baseline. The change must stay within the spring ranges in section 8.2.

---

## 19. Expo implementation notes (design only)

- **Stack for the look:** `react-native-reanimated` (springs, shared values, layout animations), `react-native-gesture-handler`, `@shopify/react-native-skia` (the Core, background glow, grain, liquid fill, shape morph), `react-native-svg` (icons), `expo-haptics`, `expo-font` with `@expo-google-fonts/*` packages, and Expo Router for navigation. Install everything with `npx expo install` so versions match the project's Expo SDK, and confirm compatibility before depending on a library. Skia and Reanimated both require a development build, which the project already needs.
- **One theme module** holds tokens: colors, type scale, radii, spacing, springs. Components import from it and never hardcode values. Swapping a font or color should be a one-line change.
- **Spring helper.** Define a single helper that turns `(stiffness, dampingRatio)` into Reanimated's `{ stiffness, damping, mass: 1 }` with `damping = 2 × ratio × √stiffness`, and expose the section 8.2 tokens through it.
- **Fonts:** load display and text weights before the first render. Provide a system sans fallback in the font stack.
- **Edge-to-edge:** transparent status and navigation bars, light icons on dark.
- **Native overlay** (interrupts) is custom Kotlin. Mirror the tokens (colors, font files, radii, spacing) in the native layer and keep the layout to the essentials of section 15.4.
- **Shared-element and container transforms** are best-effort in React Native. If one is not stable on a given screen, fall back to the `spatial-default` slide-and-scale plus fade. Never ship a hard cut.
- **Test on devices** at two sizes at least (around 360 by 800 and 412 by 915 dp) with system font scale at 100% and 130%.

---

## 20. Anti-patterns (never do these)

- Outlined boxes, bordered cards, strokes around anything, dividers between rows
- ALL CAPS text, small caps, wide-tracked labels, Title Case headings
- Cards inside cards, widget grids, dashboards of stats on the home screen
- Blue holographic windows, corner brackets, scanlines, glowing frames, hexagons
- Monospace or terminal fonts, typewriter text effects
- Neon or electric colors, gradients on text, rainbow accents
- A five-icon tab bar with labels on every tab
- Decorative icons with no meaning, badges and dots with no purpose
- Filler text, taglines, "Welcome back!" headers, redundant section labels
- Emoji in the UI
- Instant state changes, hard cuts, linear tweens for spatial motion
- Long unskippable animations, flashing or strobing effects
- Stock illustrations, empty-state mascots, "Nothing here yet" screens
- Anything on screen that you cannot justify

---

## 21. Pre-ship checklist (run on every screen)

1. **Focal point.** Can you name the one thing the eye lands on? Is it the right thing?
2. **Emptiness.** Is at least 40% of the screen empty (70% on Space)?
3. **Border audit.** Is there any outline, stroke, divider or hairline that is not a data line or an accessibility focus ring? Remove it.
4. **Case audit.** Is any text uppercase? Fix it.
5. **Text audit.** Delete every string that does not carry information or direction. Are all strings short and in sentence case?
6. **Color audit.** At most one accent per screen. Is `clay` used only for stakes?
7. **Shape audit.** Only the four shapes, radii from the scale, no cards inside cards.
8. **Motion audit.** Does every change spring? Are presses, entrances and exits correct? Is the moment skippable and under 2.5s? Does reduced motion work?
9. **Thumb audit.** Is the primary action reachable in the bottom third with a 56dp target?
10. **Contrast and scale.** Readable at 130% font scale. Contrast values pass.
11. **Performance.** 60fps on a mid-range Android. Ambient layers pause when unfocused.
12. **Logic audit.** Can you explain why each element is where it is?

---

## 22. Taste decisions to confirm

These are the choices I made for you that most depend on your eye. Each is a one-line token change if you disagree.

1. **Fonts:** Bricolage Grotesque for display, Figtree for text. Alternatives listed in section 5.1.
2. **Accent:** warm amber `ember`. Alternatives would be a soft coral or a muted lime. I avoided blue because it reads as the stock "System window" look.
3. **Rank shown by the Core's shape** instead of a badge or level bar.
4. **Dock with four destinations:** Space, Today, Vault, You.
5. **Dark only** for v1, with bone as the hero color.
6. **Sound off by default,** haptics on.
7. **Floors listed top to bottom** in reading order, with the boss floor last and largest.
8. **Lowercase "xp"** as a unit instead of "XP".
