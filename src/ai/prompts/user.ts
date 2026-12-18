/**
 * Assembles the variable half of the prompt: MAP, snapshot, digest, retrieved
 * snippets and the task. Nothing here ever enters the frozen prefix.
 */

export interface RetrievedSnippet {
  path: string;
  excerpt: string;
}

export interface UserMessageInput {
  /** Short imperative, e.g. "Plan tomorrow (2026-12-14)." */
  task: string;
  /** Contents of MAP.md. */
  map: string;
  /** Output of buildSnapshot(). */
  snapshot: string;
  /** Optional pre-rendered digest of recent days. */
  digest?: string | null;
  /** Optional retrieved memory snippets (phase 9 embeddings hook). */
  snippets?: RetrievedSnippet[];
  /** Free-form extra fact, e.g. the wording of the user's letter. */
  extraContext?: string | null;
  /** Hard cap; exceeding it means the caller under-compacted. */
  maxChars?: number;
}

const DEFAULT_MAX_CHARS = 24_000;

export function buildUserMessage(input: UserMessageInput): string {
  const maxChars = input.maxChars ?? DEFAULT_MAX_CHARS;
  const sections: string[] = [`# Task\n${input.task.trim()}`];

  sections.push(`# MAP (what exists in memory)\n${input.map.trim()}`);
  sections.push(`# State snapshot\n${input.snapshot.trim()}`);

  if (input.digest?.trim()) {
    sections.push(`# Recent digest\n${input.digest.trim()}`);
  }
  if (input.snippets?.length) {
    const body = input.snippets.map((s) => `## ${s.path}\n${s.excerpt.trim()}`).join('\n\n');
    sections.push(`# Retrieved memory\n${body}`);
  }
  if (input.extraContext?.trim()) {
    sections.push(`# Extra context\n${input.extraContext.trim()}`);
  }

  const out = sections.join('\n\n');
  if (out.length > maxChars && input.snippets?.length) {
    // Retrieval is optional evidence, never a reason to discard an otherwise
    // valid planning prompt and force the fallback generator.
    return buildUserMessage({ ...input, snippets: undefined });
  }
  if (out.length > maxChars) {
    throw new Error(
      `User message is ${out.length} chars (cap ${maxChars}). Compact the snapshot/digest before sending.`,
    );
  }
  return out;
}
