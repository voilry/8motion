/**
 * Day archive: raw day digests live in quests/archive/YYYY-MM-DD.json.
 *
 * These are the uncompacted originals; the AI is expected to read
 * quests/history_summary.md instead, and only open an archive entry when
 * auditing. JSON carries no comment syntax, so the archive file's first key
 * is `_description` — the MAP generator understands it (see map.ts).
 */
import type { MemoryFs } from './fs';
import { safeRelPath } from './fs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface DayArchivePayload {
  date: string;
  closedAt: number;
  state: 'closed' | 'auto_closed';
  [key: string]: unknown;
}

export async function writeDayArchive(
  fs: MemoryFs,
  payload: DayArchivePayload,
): Promise<string> {
  if (!DATE_RE.test(payload.date)) {
    throw new Error(`Archive date must be YYYY-MM-DD, got: ${payload.date}`);
  }
  if (payload.state !== 'closed' && payload.state !== 'auto_closed') {
    throw new Error(`Archive requires a closed day, got state: ${payload.state}`);
  }
  const path = safeRelPath(`quests/archive/${payload.date}.json`);
  const body = {
    _description: `Raw digest of ${payload.date} (archived when the day closed). Rarely read; see quests/history_summary.md.`,
    ...payload,
  };
  await fs.write(path, JSON.stringify(body, null, 2) + '\n');
  return path;
}

export async function readDayArchive<T extends DayArchivePayload = DayArchivePayload>(
  fs: MemoryFs,
  date: string,
): Promise<T | null> {
  if (!DATE_RE.test(date)) throw new Error(`Archive date must be YYYY-MM-DD, got: ${date}`);
  try {
    const raw = await fs.read(`quests/archive/${date}.json`);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
