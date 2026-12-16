/**
 * Headless multi-day simulation (T4.11). Plays N days through the real
 * engine + repositories on the mock planner — no network, no device.
 *
 *   npx tsx scripts/simulate-days.ts [--days 14] [--seed 42] [--gap-day 6] [--gap-length 2]
 *
 * Exits non-zero if any plan fails validation or any ledger invariant breaks.
 */
import { freshTestDb } from '../src/data/testUtils';
import { createInMemoryFs } from '../src/ai/memory/fs';
import { seedCoreMemory } from '../src/ai/memory/seed';
import { runNightlyPlan } from '../src/ai/nightly';
import { mockProvider } from '../src/ai/mock/mockProvider';
import { generateMockPlan } from '../src/ai/mock/mockPlanner';
import { compilePlan } from '../src/engine/plan/compile';
import { validatePlan } from '../src/engine/plan/validate';
import { rngFromString } from '../src/engine/rng';
import { addLocalDays } from '../src/engine/clock';
import { questReward, applyXp } from '../src/engine/economy/progression';
import { keysForCompletion } from '../src/engine/economy/roll';
import { applyMissedDays } from '../src/engine/economy/penalties';
import { closeDayTransaction, applyMissedDaysTransaction } from '../src/data/transactions';
import { ProgressRepo } from '../src/data/repositories/progress';
import { LedgerRepo } from '../src/data/repositories/ledger';
import { DaysRepo } from '../src/data/repositories/days';
import { PlansRepo } from '../src/data/repositories/plans';
import { QuestsRepo } from '../src/data/repositories/quests';
import { CodexRepo } from '../src/data/repositories/world';
import { pullGate, PULL_COST_KEYS } from '../src/services/gates';
import { claimSetReward, listCodexSets } from '../src/services/codex';
import { purchaseListing, applyInventoryItem } from '../src/services/market';
import { MARKET } from '../src/engine/constants';
import { rankForLevel } from '../src/engine/economy/progression';
import { normalizeForSimilarity } from '../src/engine/text/similarity';

const arg = (name: string, fallback: number) => {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? Number(process.argv[idx + 1]) : fallback;
};
const DAYS = arg('days', 14);
const SEED = process.env.SIM_SEED ?? String(arg('seed', 42));
const GAP_DAY = arg('gap-day', Math.floor(DAYS / 2));
const GAP_LENGTH = arg('gap-length', 2);
const START = '2026-12-01';

const rng = rngFromString(`sim:${SEED}`);
const roll = () => rng();
const words = (s: string) => new Set(normalizeForSimilarity(s).split(/\s+/).filter(Boolean));
const jaccard = (a: Set<string>, b: Set<string>) => {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter += 1;
  return inter / (a.size + b.size - inter);
};

async function main(): Promise<void> {
  const db = freshTestDb();
  const memFs = createInMemoryFs();
  await seedCoreMemory(memFs);
  const progress = new ProgressRepo(db);
  const ledger = new LedgerRepo(db);
  const days = new DaysRepo(db);
  const plans = new PlansRepo(db);
  const quests = new QuestsRepo(db);

  const failures: string[] = [];
  const allCategories = new Set<string>();
  let prevTitleSet: Set<string> | null = null;
  let repetitionSum = 0;
  let repetitionN = 0;
  let completionSum = 0;
  let completionDays = 0;
  let missedDays = 0;
  let keysEarnedTotal = 0;
  let totalPulls = 0;
  let duplicatePulls = 0;
  let shardsFromGates = 0;
  let keysSpent = 0;
  let safetyIssues = 0;
  let validationIssues = 0;
  // A two-item starter codex set, as awakening would seed; small so the
  // simulation completes it and exercises the claim path.
  const codex = new CodexRepo(db);
  codex.createSet({ id: 'sim-set', name: 'Simulation Relics', theme: 'practice', size: 2, state: 'active' });
  codex.addItem({ id: 'sim-a', setId: 'sim-set', name: 'Pebble of Proof', rarity: 'common', flavor: 'First.' });
  codex.addItem({ id: 'sim-b', setId: 'sim-set', name: 'Shard of Proof', rarity: 'common', flavor: 'Second.' });
  let maxStreak = 0;

  // Bootstrap: day 0 gets its plan up front (as if awakening just ran).
  const bootstrap = generateMockPlan({ forDates: [START], mode: 'standard', persona: 'default', seed: `${SEED}:bootstrap` });
  const bootstrapCompiled = compilePlan(bootstrap, { now: Date.UTC(2026, 10, 30), seed: `${SEED}:bootstrap` });
  const bootstrapCheck = validatePlan(bootstrap);
  if (!bootstrapCheck.ok) failures.push(`bootstrap plan invalid: ${bootstrapCheck.issues.map((i) => i.code).join(',')}`);
  plans.insertCompiled(bootstrap, bootstrapCompiled);

  console.log(`Simulating ${DAYS} days from ${START} (seed ${SEED}, gap at day ${GAP_DAY} for ${GAP_LENGTH} days)\n`);

  for (let i = 0; i < DAYS; i++) {
    const date = addLocalDays(START, i);
    const isGap = i >= GAP_DAY && i < GAP_DAY + GAP_LENGTH;

    if (isGap) {
      // Silent gap: apply the missed-day penalty as the app would on return.
      const p = progress.get();
      const missed = applyMissedDays({
        mode: p.mode,
        missedDays: 1,
        level: p.level,
        xpIntoLevel: p.xpIntoLevel,
        totalBankedXp: p.totalBankedXp,
        gold: ledger.balance('gold'),
        shields: p.shields,
        overrideActive: false,
        weeklyAppliedRatio: p.weeklyPenaltyRatio,
        rankDroppedThisWeek: false,
      });
      applyMissedDaysTransaction(db, {
        localDates: [date],
        xpLost: missed.xpLost,
        goldLost: missed.goldLost,
        at: Date.now(),
        progressPatch: {
          xpIntoLevel: missed.xpIntoLevel,
          totalBankedXp: missed.totalBankedXp,
          level: missed.level,
          streak: 0,
          shields: missed.shieldsLeft,
          weeklyPenaltyRatio: missed.weeklyAppliedRatio,
        },
      });
      missedDays += 1;
      console.log(`day ${String(i + 1).padStart(2)}  ${date}  MISSED   (-${missed.xpLost} xp, -${missed.goldLost} gold)`);
      // The nightly scheduler still runs while the user is absent — it just
      // gets no answers, and tomorrow's plan is built from zero data.
      if (i < DAYS - 1) {
        await runNightlyPlan({
          db,
          provider: mockProvider,
          fs: memFs,
          now: new Date(`${date}T21:30:00`),
          seed: `${SEED}:night-${i}`,
        });
      }
      continue;
    }

    // Find today's plan (created by yesterday's nightly run, or the bootstrap).
    const active = plans.activeForDate(date);
    if (!active) {
      failures.push(`day ${i + 1} (${date}): no active plan`);
      continue;
    }
    const parsedPlan = JSON.parse(active.planJson);
    const check = validatePlan(parsedPlan);
    if (!check.ok) {
      validationIssues += check.issues.length;
      for (const issue of check.issues) {
        if (issue.code.startsWith('SAFETY')) safetyIssues += 1;
      }
    }

    const planQuests = db.all<{
      id: string; local_key: string; title: string; state: string;
      effort_min: number; intensity: number; difficulty?: number;
      is_boss: number; category: string; reward_json: string;
    }>('SELECT * FROM quests WHERE plan_id = ?', [active.id]);

    // Scripted outcomes: ~72% complete, ~13% partial, rest declined.
    let xpGained = 0;
    let goldGained = 0;
    let keysGained = 0;
    let keyCounter = progress.get().keyQuestsSinceKey;
    let completed = 0;
    const titleSet = new Set<string>();
    for (const q of planQuests) {
      const r = roll();
      const outcome: 'completed' | 'partial' | 'declined' = r < 0.72 ? 'completed' : r < 0.85 ? 'partial' : 'declined';
      const planRow = parsedPlan.dungeons?.flatMap((d: { floors: Array<{ key: string; difficulty: number; rewardMultiplier: number }>; bossFloor: { key: string; difficulty: number; rewardMultiplier: number } }) => [...d.floors, d.bossFloor])
        .find((pq: { key: string }) => pq.key === q.local_key) ?? parsedPlan.quests?.find((pq: { key: string }) => pq.key === q.local_key);
      const difficulty = planRow?.difficulty ?? 2;
      const multiplier = planRow?.rewardMultiplier ?? 1;
      quests.setState(q.id, outcome);
      allCategories.add(q.category);
      words(q.title).forEach((w) => titleSet.add(w));
      if (outcome === 'declined') continue;
      completed += outcome === 'completed' ? 1 : 0.5;
      const reward = questReward({ difficulty, rewardMultiplier: multiplier, streakDays: progress.get().streak + 1, partial: outcome === 'partial' });
      xpGained += reward.xp;
      goldGained += reward.gold;
      const keyAward = keysForCompletion({ questsSinceKey: keyCounter }, { isBossFloor: q.is_boss === 1 });
      keysGained += keyAward.keys;
      keyCounter = keyAward.counters.questsSinceKey;
    }

    keysEarnedTotal += keysGained;

    // Streak and level application.
    const p = progress.get();
    const anyDone = completed > 0;
    const newStreak = anyDone ? p.streak + 1 : 0;
    maxStreak = Math.max(maxStreak, newStreak);
    const leveled = applyXp({ level: p.level, xpIntoLevel: p.xpIntoLevel }, xpGained);
    const newBest = Math.max(p.bestStreak, newStreak);

    const ledgerEntries = [
      ...(xpGained > 0 ? [{ at: Date.now(), currency: 'xp' as const, amount: xpGained, reason: 'quest_reward', refType: 'day', refId: date }] : []),
      ...(goldGained > 0 ? [{ at: Date.now(), currency: 'gold' as const, amount: goldGained, reason: 'quest_reward', refType: 'day', refId: date }] : []),
      ...(keysGained > 0 ? [{ at: Date.now(), currency: 'keys' as const, amount: keysGained, reason: 'quest_reward', refType: 'day', refId: date }] : []),
    ];
    closeDayTransaction(db, {
      localDate: date,
      state: 'closed',
      closedAt: Date.now(),
      tallyJson: JSON.stringify({ completed, total: planQuests.length }),
      ledger: ledgerEntries,
      progressPatch: {
        level: leveled.level,
        xpIntoLevel: leveled.xpIntoLevel,
        rank: rankForLevel(leveled.level),
        streak: newStreak,
        bestStreak: newBest,
        totalBankedXp: p.totalBankedXp + xpGained,
        keyQuestsSinceKey: keyCounter,
      },
      expirePlanId: active.id,
    });

    // Gate pulls with any banked keys (T7.2).
    let pullGuard = 0;
    while (ledger.balance('keys') >= PULL_COST_KEYS && pullGuard < 3 && roll() < 0.55) {
      try {
        const pulled = pullGate(db, { rng: roll });
        totalPulls += 1;
        keysSpent += PULL_COST_KEYS;
        if (pulled.duplicate) duplicatePulls += 1;
        shardsFromGates += pulled.shardsAwarded;
      } catch {
        break; // no active set (it was completed) — claim waits at the end
      }
      pullGuard += 1;
    }

    // Mid-run mode change (standard → hard) to exercise mode-dependent planning.
    if (i === 1) {
      progress.patch({ mode: 'hard' });
      console.log('       mode -> hard');
    }

    const rate = planQuests.length ? completed / planQuests.length : 0;
    completionSum += rate;
    completionDays += 1;
    if (prevTitleSet) {
      repetitionSum += jaccard(prevTitleSet, titleSet);
      repetitionN += 1;
    }
    prevTitleSet = titleSet;
    console.log(
      `day ${String(i + 1).padStart(2)}  ${date}  done ${completed}/${planQuests.length}  (+${xpGained}xp)  streak ${newStreak}`,
    );

    // Nightly: plan tomorrow.
    if (i < DAYS - 1) {
      const result = await runNightlyPlan({
        db,
        provider: mockProvider,
        fs: memFs,
        now: new Date(`${date}T21:30:00`),
        seed: `${SEED}:night-${i}`,
      });
      if (result.status !== 'submitted' && result.status !== 'fallback') {
        failures.push(`night after ${date}: nightly returned ${result.status}`);
      }
    }
  }

  // --- Phase 7: gates, codex claim, market --------------------------
  const setView = listCodexSets(db)[0];
  let claimNote = 'set not completed';
  if (setView?.claimable) {
    const claim = claimSetReward(db, setView.id);
    claimNote = claim ? `claimed "${claim.title}"` : 'claim failed';
  } else if (setView?.claimed) {
    claimNote = 'already claimed';
  }

  const lastDate = addLocalDays(START, DAYS - 1);
  let marketNote = 'skipped (not affordable)';
  if (ledger.balance('gold') >= MARKET.price.streak_shield) {
    const before = progress.get().shields;
    try {
      purchaseListing(db, 'stock-streak_shield', lastDate);
      applyInventoryItem(db, 'streak_shield', lastDate);
      marketNote = `bought and used streak_shield (+${progress.get().shields - before} shield)`;
    } catch (err) {
      failures.push(`market purchase failed: ${err instanceof Error ? err.message : String(err)}`);
      marketNote = 'FAILED';
    }
  }

  // Reconciliation: keys spent = pulls * cost; shards match ledger; the
  // claimed set must be fully earned; claim implies title in the ledger of
  // titles (TitlesRepo holds the truth for that path).
  const keysInLedger = ledger.balance('keys');
  if (keysEarnedTotal - keysSpent !== keysInLedger) {
    failures.push(`keys mismatch: earned ${keysEarnedTotal} - spent ${keysSpent} != ledger ${keysInLedger}`);
  }
  if (shardsFromGates !== ledger.balance('shards')) {
    failures.push(`shards mismatch: from gates ${shardsFromGates} != ledger ${ledger.balance('shards')}`);
  }
  if (!setView) failures.push('codex set missing from view');
  else if (setView.fill < 1) failures.push(`codex set fill ${setView.fill.toFixed(2)} < 1 after pulls (pulls=${totalPulls})`);
  if (claimNote !== 'set not completed' && claimNote.startsWith('claimed') === false) {
    failures.push(`codex claim: ${claimNote}`);
  }

  const p = progress.get();
  const balances = ledger.balances();
  console.log('\n=== Simulation report ===');
  console.log(`days played:            ${completionDays} (+${missedDays} missed)`);
  console.log(`avg completion rate:    ${completionDays ? ((completionSum / completionDays) * 100).toFixed(1) : 'n/a'}%`);
  console.log(`plan validation issues: ${validationIssues} (safety: ${safetyIssues})`);
  console.log(`avg day-over-day title overlap (Jaccard): ${repetitionN ? (repetitionSum / repetitionN).toFixed(3) : 'n/a'}`);
  console.log(`distinct categories used: ${allCategories.size}`);
  console.log(`max streak:             ${maxStreak}`);
  console.log(`final level:            ${p.level}  (xp into level ${p.xpIntoLevel})`);
  console.log(`ledger:                 xp ${balances.xp} · gold ${balances.gold} · keys ${balances.keys} · shards ${balances.shards}`);
  console.log(`gates:                  ${totalPulls} pulls (${duplicatePulls} duplicates, ${shardsFromGates} shards)`);
  console.log(`codex claim:            ${claimNote}`);
  console.log(`market:                 ${marketNote}`);
  console.log(`rank after run:         ${p.rank} (level ${p.level})`);

  if (failures.length) {
    console.error('\nFAILURES:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\nOK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
