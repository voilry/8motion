/**
 * ops/decisions.log — rolling decision record, last 30 entries.
 * One line per decision: `YYYY-MM-DD HH:MM | runId | text`.
 */
import type { MemoryFs } from './fs';

export const DECISIONS_PATH = 'ops/decisions.log';
export const MAX_DECISIONS = 30;
const HEADER =
  '<!-- description: why the System did what it did; the rolling last 30 entries -->';

export function formatDecisionLine(text: string, runId: string | undefined, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const clean = text.replace(/\s*\n\s*/g, ' ').trim();
  return `${stamp} | ${runId ?? '-'} | ${clean}`;
}

export async function readDecisions(fs: MemoryFs): Promise<string[]> {
  try {
    const text = await fs.read(DECISIONS_PATH);
    return text
      .split('\n')
      .slice(1) // header
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Append one decision line; keeps only the last MAX_DECISIONS. */
export async function appendDecision(
  fs: MemoryFs,
  text: string,
  runId?: string,
  at: Date = new Date(),
): Promise<{ total: number; kept: number }> {
  const line = formatDecisionLine(text, runId, at);
  const existing = await readDecisions(fs);
  const all = [...existing, line];
  const kept = all.slice(-MAX_DECISIONS);
  await fs.write(DECISIONS_PATH, [HEADER, ...kept, ''].join('\n'));
  return { total: all.length, kept: kept.length };
}
