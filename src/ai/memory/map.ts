/**
 * MAP.md generator.
 *
 * Every memory file must start with a one-line description header:
 *   <!-- description: what this file holds -->
 * The map is regenerated from those headers plus modification times, so it
 * can never drift from reality. A missing header is a hard error: callers
 * (boot, write_patch) regenerate or surface the failure loudly.
 */
import type { MemoryFs } from './fs';

export const DESCRIPTION_HEADER = /^<!--\s*description:\s*(.+?)\s*-->\s*$/;

/**
 * Extract the description header from a file's text, or null.
 * Two forms are accepted: the canonical `<!-- description: ... -->` first
 * line, or — for raw JSON archives — a `"_description"` string as the first
 * key on line 2 of a pretty-printed object whose first line is `{`.
 */
export function parseDescription(text: string): string | null {
  const firstLine = text.split('\n', 1)[0] ?? '';
  const m = DESCRIPTION_HEADER.exec(firstLine);
  if (m) return m[1]!.trim();
  if (firstLine.trim() === '{') {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed._description === 'string' && parsed._description.length > 0) {
        return parsed._description;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export class MissingDescriptionError extends Error {
  constructor(public readonly files: string[]) {
    super(`Missing description header in: ${files.join(', ')}`);
    this.name = 'MissingDescriptionError';
  }
}

export interface MapEntry {
  path: string;
  description: string;
  mtime: number;
}

/** Collect and validate every memory file. Throws MissingDescriptionError. */
export async function collectEntries(fs: MemoryFs): Promise<MapEntry[]> {
  const all = await fs.listRecursive('');
  const entries: MapEntry[] = [];
  const missing: string[] = [];
  for (const path of all) {
    if (path === 'MAP.md') continue;
    const text = await fs.read(path);
    const description = parseDescription(text);
    if (!description) {
      missing.push(path);
      continue;
    }
    entries.push({ path, description, mtime: await fs.mtime(path) });
  }
  if (missing.length) throw new MissingDescriptionError(missing);
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** e.g. 2026-12-13 02:55, local time. */
export function formatStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderMap(entries: MapEntry[]): string {
  const lines = [
    '<!-- description: Index of every memory file: path — one-line description — last updated. Generated; do not edit by hand. -->',
    '# MAP',
    '',
  ];
  for (const e of entries) {
    lines.push(`- ${e.path} — ${e.description} (updated ${formatStamp(e.mtime)})`);
  }
  return lines.join('\n') + '\n';
}

/** Rebuild MAP.md from the current tree. Returns the rendered content. */
export async function regenerateMap(fs: MemoryFs): Promise<string> {
  const entries = await collectEntries(fs);
  const content = renderMap(entries);
  await fs.write('MAP.md', content);
  return content;
}
