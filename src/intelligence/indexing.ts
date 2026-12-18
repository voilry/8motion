import type { SqlDatabase } from '../data/db/driver';
import { DaysRepo } from '../data/repositories/days';
import type { MemoryFs } from '../ai/memory/fs';
import { buildDigest, type QuestOutcomeLabel } from '../ai/digest';
import type { CompiledPlan } from '../engine/plan/compile';
import type { Plan } from '../engine/types';
import type { IndexSource, Intelligence } from './types';

interface DebriefData {
  mood?: string;
  note?: string;
  noteTags?: string[];
  dayType?: string;
}

export function parseDebrief(raw: string | null): DebriefData {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const data = value as Record<string, unknown>;
    return {
      mood: typeof data.mood === 'string' ? data.mood : undefined,
      note: typeof data.note === 'string' ? data.note : undefined,
      noteTags: Array.isArray(data.noteTags)
        ? data.noteTags.filter((tag): tag is string => typeof tag === 'string').slice(0, 10)
        : undefined,
      dayType: typeof data.dayType === 'string' ? data.dayType : undefined,
    };
  } catch {
    return {};
  }
}

export function questIndexText(title: string, objective: string | null): string {
  return `${title.trim()} ${objective?.trim() ?? ''}`.trim();
}

function questSourceTime(localDate: string | null, fallback: number): number {
  if (!localDate || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) return fallback;
  const timestamp = new Date(`${localDate}T00:00:00`).getTime();
  return Number.isFinite(timestamp) ? timestamp : fallback;
}

/** Rebuild the canonical day digest from operational rows, never from an embedding. */
export function buildStoredDayDigest(db: SqlDatabase, localDate: string): string | null {
  const day = new DaysRepo(db).getByDate(localDate);
  if (!day) return null;
  const debrief = parseDebrief(day.debrief_json);
  const outcomes = day.plan_id
    ? db.all<{ title: string; state: string; effort_min: number; predicted_p: number }>(
        `SELECT title, state, effort_min, predicted_p FROM quests
         WHERE plan_id = ? AND local_date = ? ORDER BY dungeon_id, floor_index, rowid`,
        [day.plan_id, localDate],
      )
    : [];
  const labels: Record<string, QuestOutcomeLabel | null> = {
    completed: 'completed',
    partial: 'partial',
    declined: 'declined',
    expired: 'expired',
  };
  return buildDigest({
    date: localDate,
    daysMissed: day.days_missed_before,
    outcomes: outcomes.flatMap((quest) => {
      const outcome = labels[quest.state];
      return outcome
        ? [
            {
              title: quest.title,
              outcome,
              effortMin: quest.effort_min,
              predictedP: quest.predicted_p,
            },
          ]
        : [];
    }),
    mood: debrief.mood,
    note: debrief.note,
    noteTags: debrief.noteTags,
  });
}

function isIndexableMemory(path: string): boolean {
  if (!path.endsWith('.md') || path === 'MAP.md' || path.startsWith('core/')) return false;
  return /^(user|world|quests|scratch)\//.test(path);
}

/** The files and operational tables are the source of truth for every index row. */
export async function collectIndexSources(db: SqlDatabase, fs?: MemoryFs): Promise<IndexSource[]> {
  const sources: IndexSource[] = [];
  const quests = db.all<{
    id: string;
    title: string;
    objective: string | null;
    local_date: string | null;
    created_at: number;
  }>(
    `SELECT q.id, q.title, q.objective, q.local_date, p.created_at
     FROM quests q JOIN plans p ON p.id = q.plan_id ORDER BY q.id`,
  );
  for (const quest of quests) {
    sources.push({
      sourceType: 'quest',
      sourceId: quest.id,
      text: questIndexText(quest.title, quest.objective),
      createdAt: questSourceTime(quest.local_date, quest.created_at),
    });
  }

  const days = db.all<{
    local_date: string;
    state: string;
    closed_at: number | null;
    debrief_json: string | null;
  }>('SELECT local_date, state, closed_at, debrief_json FROM days ORDER BY local_date');
  for (const day of days) {
    const createdAt = day.closed_at ?? 0;
    const note = parseDebrief(day.debrief_json).note?.trim();
    if (note)
      sources.push({ sourceType: 'debrief', sourceId: day.local_date, text: note, createdAt });
    if (day.state === 'closed' || day.state === 'auto_closed') {
      const digest = buildStoredDayDigest(db, day.local_date);
      if (digest) {
        sources.push({ sourceType: 'digest', sourceId: day.local_date, text: digest, createdAt });
      }
    }
  }

  if (fs) {
    for (const path of await fs.listRecursive('')) {
      if (!isIndexableMemory(path)) continue;
      try {
        const text = (await fs.read(path)).trim();
        if (text) {
          sources.push({
            sourceType: 'note',
            sourceId: path,
            text,
            createdAt: await fs.mtime(path),
          });
        }
      } catch {
        // One unreadable memory file must not disable the rest of the index.
      }
    }
  }
  return sources.sort(
    (a, b) => a.sourceType.localeCompare(b.sourceType) || a.sourceId.localeCompare(b.sourceId),
  );
}

export async function indexCompiledQuests(
  intelligence: Intelligence,
  plan: Plan,
  compiled: CompiledPlan,
): Promise<void> {
  for (const quest of compiled.quests) {
    await intelligence.indexText(
      'quest',
      quest.id,
      questIndexText(quest.title, quest.objective),
      questSourceTime(quest.day, plan.generatedAt),
    );
  }
}

/** Tag, index and re-save one debrief without touching close-day rewards/state. */
export async function indexDayDebrief(
  db: SqlDatabase,
  intelligence: Intelligence,
  localDate: string,
): Promise<string[]> {
  const days = new DaysRepo(db);
  const row = days.getByDate(localDate);
  if (!row) return [];
  const debrief = parseDebrief(row.debrief_json);
  const note = debrief.note?.trim();
  let tags: string[] = [];
  if (note) {
    tags = await intelligence.tag(note);
    days.saveDebrief(localDate, JSON.stringify({ ...debrief, noteTags: tags }));
    await intelligence.indexText('debrief', localDate, note, row.closed_at ?? undefined);
  }
  const digest = buildStoredDayDigest(db, localDate);
  if (digest) await intelligence.indexText('digest', localDate, digest, row.closed_at ?? undefined);
  return tags;
}

export function recentQuestSummaries(db: SqlDatabase, beforeDate: string, days = 14): string[] {
  const cutoff = new Date(`${beforeDate}T00:00:00`);
  cutoff.setDate(cutoff.getDate() - days);
  const from = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
  return db
    .all<{ title: string; objective: string | null }>(
      `SELECT title, objective FROM quests
       WHERE local_date >= ? AND local_date < ? ORDER BY local_date DESC, id LIMIT 200`,
      [from, beforeDate],
    )
    .map((quest) => questIndexText(quest.title, quest.objective));
}

/** Only today's or yesterday's note can trigger a tag_present condition. */
export function recentNoteTags(db: SqlDatabase, localDate: string): string[] {
  const yesterday = new Date(`${localDate}T00:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  const from = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const rows = db.all<{ debrief_json: string | null }>(
    `SELECT debrief_json FROM days
     WHERE local_date >= ? AND local_date <= ? AND debrief_json IS NOT NULL
     ORDER BY local_date DESC`,
    [from, localDate],
  );
  return [...new Set(rows.flatMap((row) => parseDebrief(row.debrief_json).noteTags ?? []))].sort();
}
