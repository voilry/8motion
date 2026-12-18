/**
 * Day board view-model: joins the active plan JSON with its compiled rows
 * (quests, dungeons) into a single ordered structure the screens render.
 *
 * Reward/difficulty values live in the plan JSON (compile derives the rows
 * from them), so difficulty is looked up by plan-local key — the quests
 * table has no difficulty column on purpose.
 */
import type { SqlDatabase } from '../data/db/driver';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo, type QuestRow } from '../data/repositories/quests';
import { parsePlan } from '../engine/plan/schema';
import { questDeadline } from '../engine/quest/machine';
import type {
  Plan,
  QuestTimer,
  ReplyLines,
  Stakes,
  QuestState,
  VerificationSpec,
} from '../engine/types';
import { supportedInsights } from './insights';

export interface BoardQuest {
  row: QuestRow;
  id: string;
  localKey: string;
  title: string;
  objective: string;
  state: QuestState;
  kind: string;
  isBoss: boolean;
  floorIndex: number | null;
  dungeonId: string | null;
  dungeonName: string | null;
  dungeonRank: string | null;
  targetValue: number;
  targetUnit: string;
  timer: QuestTimer;
  difficulty: number;
  intensity: number;
  rewardMultiplier: number;
  effortMin: number;
  category: string;
  cue: string;
  twoMinVersion: string;
  stakes: Stakes;
  verification: VerificationSpec;
  lines: ReplyLines;
}

export interface DayBoard {
  planId: string;
  date: string;
  dungeonName: string | null;
  dungeonRank: string | null;
  dayType: string;
  /** Setup quests first, then floors by index, boss last. */
  quests: BoardQuest[];
  insight: string | null;
  dayOpenLine: string | null;
}

const ORDER_SETUP = -1;

function buildBoardQuests(
  db: SqlDatabase,
  planId: string,
  plan: Plan,
  quests: QuestRow[],
): BoardQuest[] {
  const dungeonsById = new Map<string, { name: string; rank: string }>();
  const dungeonRows = db.all<{ id: string; name: string; rank: string }>(
    'SELECT id, name, rank FROM dungeons WHERE plan_id = ?',
    [planId],
  );
  for (const d of dungeonRows) dungeonsById.set(d.id, { name: d.name, rank: d.rank });

  const planQuestByKey = new Map<string, { difficulty: number; rewardMultiplier: number }>();
  const primaryDay = plan.forDates[0];
  const metaKey = (day: string, key: string) => `${day}:${key}`;
  for (const d of plan.dungeons) {
    const day = d.day ?? primaryDay;
    for (const f of d.floors) {
      planQuestByKey.set(metaKey(day, f.key), {
        difficulty: f.difficulty,
        rewardMultiplier: f.rewardMultiplier,
      });
    }
    planQuestByKey.set(metaKey(day, d.bossFloor.key), {
      difficulty: d.bossFloor.difficulty,
      rewardMultiplier: d.bossFloor.rewardMultiplier,
    });
  }
  for (const q of plan.quests) {
    planQuestByKey.set(metaKey(q.day ?? primaryDay, q.key), {
      difficulty: q.difficulty,
      rewardMultiplier: q.rewardMultiplier,
    });
  }

  return quests.map((q) => {
    const fallback = { difficulty: 2, rewardMultiplier: 1 };
    const meta = planQuestByKey.get(metaKey(q.local_date, q.local_key)) ?? fallback;
    const timer = safeJson<QuestTimer>(q.timer_json, { type: 'finish_by', minutes: q.effort_min });
    const target = safeJson<{ value: number; unit: string }>(q.target_json, {
      value: 1,
      unit: 'task',
    });
    const stakes = safeJson<Stakes>(q.stakes_json, { level: 0, kind: 'none' });
    const verification = safeJson<VerificationSpec>(q.verification_json, { kind: 'self' });
    const lines = safeJson<ReplyLines>(q.lines_json, {});
    const dungeon = q.dungeon_id ? dungeonsById.get(q.dungeon_id) : undefined;
    return {
      row: q,
      id: q.id,
      localKey: q.local_key,
      title: q.title,
      objective: q.objective ?? '',
      state: q.state,
      kind: q.kind,
      isBoss: q.is_boss === 1,
      floorIndex: q.floor_index,
      dungeonId: q.dungeon_id,
      dungeonName: dungeon?.name ?? null,
      dungeonRank: dungeon?.rank ?? null,
      targetValue: target.value,
      targetUnit: target.unit,
      timer,
      difficulty: meta.difficulty,
      intensity: q.intensity,
      rewardMultiplier: meta.rewardMultiplier,
      effortMin: q.effort_min,
      category: q.category ?? '',
      cue: q.cue ?? '',
      twoMinVersion: q.two_min_version ?? '',
      stakes,
      verification,
      lines,
    };
  });
}

export function loadDayBoard(db: SqlDatabase, date: string): DayBoard | null {
  const row = new PlansRepo(db).activeForDate(date);
  if (!row) return null;
  const parsed = parsePlan(JSON.parse(row.planJson));
  if (!parsed.success) return null;
  const plan = parsed.plan;

  const quests = new QuestsRepo(db).listByPlan(row.id, date);
  const board = buildBoardQuests(db, row.id, plan, quests);

  board.sort((a, b) => {
    const ai = a.floorIndex ?? ORDER_SETUP;
    const bi = b.floorIndex ?? ORDER_SETUP;
    if (ai !== bi) return ai - bi;
    // Setup quest (no floor) sorts before floor 0, boss after floors.
    return Number(a.isBoss) - Number(b.isBoss);
  });

  const firstDungeon = plan.dungeons.find((d) => (d.day ?? plan.forDates[0]) === date);
  return {
    planId: row.id,
    date,
    dungeonName: firstDungeon?.name ?? null,
    dungeonRank: firstDungeon?.rank ?? null,
    dayType: plan.dayType,
    quests: board,
    insight: supportedInsights(db, plan.lines?.insights, date)[0] ?? null,
    dayOpenLine: plan.lines?.dayOpen ?? null,
  };
}

/** Single quest, joined to its plan for display. Used by the quest screen. */
export function loadQuestDetail(db: SqlDatabase, questId: string): BoardQuest | null {
  const row = new QuestsRepo(db).get(questId);
  if (!row) return null;
  const planRow = new PlansRepo(db).get(row.plan_id);
  if (!planRow) return null;
  const parsed = parsePlan(JSON.parse(planRow.planJson));
  if (!parsed.success) return null;
  const [built] = buildBoardQuests(db, row.plan_id, parsed.plan, [row]);
  return built ?? null;
}

function safeJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Visible quests (sealed stay hidden), display order. */
export function visibleQuests(board: DayBoard): BoardQuest[] {
  return board.quests.filter((q) => q.state !== 'sealed');
}

export type FloorVisualState = 'cleared' | 'current' | 'locked' | 'expired';

/**
 * Floor states: the first non-terminal quest is 'current'; everything after
 * it is 'locked'. Sealed quests are never shown (filtered before this).
 */
export function floorStates(quests: BoardQuest[]): Map<string, FloorVisualState> {
  const out = new Map<string, FloorVisualState>();
  let currentAssigned = false;
  for (const q of quests) {
    if (q.state === 'completed' || q.state === 'partial') {
      out.set(q.id, 'cleared');
      continue;
    }
    if (q.state === 'expired' || q.state === 'declined' || q.state === 'rerolled') {
      out.set(q.id, 'expired');
      continue;
    }
    if (!currentAssigned) {
      out.set(q.id, 'current');
      currentAssigned = true;
    } else {
      out.set(q.id, 'locked');
    }
  }
  return out;
}

/** The quest that should be open right now (first actionable), if any. */
export function currentQuest(board: DayBoard): BoardQuest | null {
  return (
    visibleQuests(board).find((q) => {
      if (q.state === 'expired' || q.state === 'declined' || q.state === 'rerolled') return false;
      return q.state === 'offered' || q.state === 'accepted' || q.state === 'in_progress';
    }) ?? null
  );
}

/** True when no quest can still be advanced. */
export function dayIsDone(board: DayBoard): boolean {
  return currentQuest(board) === null;
}

/** Remaining awake-minutes for an in-progress quest, or null when not running. */
export function remainingMs(q: BoardQuest, now: number): number | null {
  if (q.state !== 'in_progress' || !q.row.started_at) return null;
  const deadline = deadlineMs(q);
  return deadline == null ? null : deadline - now;
}

/**
 * Absolute deadline for an in-progress quest, or null. Delegates to the engine
 * so wall-clock deadlines land on the day the quest was started: starting
 * after the clock time means the quest is already late, not due tomorrow.
 */
export function deadlineMs(q: BoardQuest): number | null {
  if (!q.row.started_at || q.timer.type !== 'finish_by') return null;
  return questDeadline({
    timer: q.timer,
    startedAt: q.row.started_at,
    clockDate: new Date(q.row.started_at),
  });
}

/** 0..1 elapsed fraction of the timer (for the Core liquid fill). */
export function timerFraction(q: BoardQuest, now: number): number | null {
  const deadline = deadlineMs(q);
  if (deadline == null || !q.row.started_at) return null;
  const total = deadline - q.row.started_at;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now - q.row.started_at) / total));
}
