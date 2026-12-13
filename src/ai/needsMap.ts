/**
 * Needs map (adaptive Maslow, plan.md 10.4): shared schema, validation and
 * rendering used by the awakening and weekly-review orchestrators.
 */
import { z } from 'zod';

export const needsEntrySchema = z.object({
  area: z.string().min(2).max(48),
  weight: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  evidence: z.string().min(1).max(300),
});
export type NeedsEntry = z.infer<typeof needsEntrySchema>;

export const needsMapSchema = z.array(needsEntrySchema).min(3).max(7);

/** Validate weights/confidence shape; returns error strings (empty = ok). */
export function validateNeedsMap(entries: NeedsEntry[]): string[] {
  const errors: string[] = [];
  const sum = entries.reduce((a, n) => a + n.weight, 0);
  if (sum < 0.9 || sum > 1.1) {
    errors.push(`needs_map weights sum to ${sum.toFixed(2)}, expected ~1.0`);
  }
  const areas = entries.map((e) => e.area.trim().toLowerCase());
  if (new Set(areas).size !== areas.length) {
    errors.push('needs_map contains duplicate areas');
  }
  return errors;
}

export function renderNeedsMap(entries: NeedsEntry[]): string {
  const lines = ['## Needs map', ''];
  for (const n of entries) {
    lines.push(`- **${n.area}** — weight ${n.weight.toFixed(2)} · confidence ${n.confidence.toFixed(2)} — ${n.evidence}`);
  }
  return lines.join('\n');
}
