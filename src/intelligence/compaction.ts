import type { Intelligence } from './types';

export interface Observation {
  id: string;
  text: string;
  date?: string;
  createdAt?: number;
}

export interface CompactionProposal {
  id: string;
  memberIds: string[];
  representativeId: string;
  /** Source-grounded evidence block for the weekly model, not an autonomous rewrite. */
  mergedText: string;
  score: number;
}

export interface CompactionOptions {
  threshold?: number;
  maxObservations?: number;
  maxMergedChars?: number;
}

/** A proposal is valid only when every source is represented and no evidence vanished. */
export function validateCompactionProposal(
  proposal: CompactionProposal,
  observations: Observation[],
  maxMergedChars = 4000,
): string[] {
  const errors: string[] = [];
  const byId = new Map(observations.map((observation) => [observation.id, observation]));
  const uniqueIds = new Set(proposal.memberIds);
  if (proposal.memberIds.length < 2) errors.push('A compaction needs at least two observations.');
  if (uniqueIds.size !== proposal.memberIds.length)
    errors.push('Compaction member ids must be unique.');
  if (!proposal.memberIds.includes(proposal.representativeId)) {
    errors.push('The representative must be a member of the compaction.');
  }
  if (!proposal.id.trim()) errors.push('Compaction id is empty.');
  if (!proposal.mergedText.trim()) errors.push('Merged evidence is empty.');
  if (proposal.mergedText.length > maxMergedChars)
    errors.push('Merged evidence exceeds its size budget.');
  if (!Number.isFinite(proposal.score) || proposal.score < -1 || proposal.score > 1) {
    errors.push('Compaction score is outside [-1, 1].');
  }
  for (const id of proposal.memberIds) {
    const source = byId.get(id);
    if (!source) {
      errors.push(`Unknown observation: ${id}`);
      continue;
    }
    if (!proposal.mergedText.includes(source.text.trim())) {
      errors.push(`Merged evidence dropped source text: ${id}`);
    }
  }
  return errors;
}

/**
 * Deterministic representative-based clustering. Only groups are proposed;
 * the weekly review still decides the final compact wording and memory patch.
 */
export async function proposeCompactions(
  observations: Observation[],
  intelligence: Intelligence,
  options: CompactionOptions = {},
): Promise<CompactionProposal[]> {
  const threshold = options.threshold ?? 0.9;
  const limit = options.maxObservations ?? 100;
  const maxMergedChars = options.maxMergedChars ?? 4000;
  const clean = observations
    .map((observation) => ({ ...observation, text: observation.text.trim() }))
    .filter((observation) => observation.id.trim() && observation.text)
    .slice(0, limit);
  const ids = new Set<string>();
  for (const observation of clean) {
    if (ids.has(observation.id)) throw new Error(`Duplicate observation id: ${observation.id}`);
    ids.add(observation.id);
  }
  clean.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id));

  const clusters: { representative: Observation; members: Observation[]; minimum: number }[] = [];
  for (const observation of clean) {
    let best: { cluster: (typeof clusters)[number]; score: number } | null = null;
    for (const cluster of clusters) {
      const score = await intelligence.compare(observation.text, cluster.representative.text);
      if (score >= threshold && (!best || score > best.score)) best = { cluster, score };
    }
    if (best) {
      best.cluster.members.push(observation);
      best.cluster.minimum = Math.min(best.cluster.minimum, best.score);
    } else {
      clusters.push({ representative: observation, members: [observation], minimum: 1 });
    }
  }

  const proposals: CompactionProposal[] = [];
  for (const cluster of clusters) {
    if (cluster.members.length < 2) continue;
    const memberIds = cluster.members.map((member) => member.id);
    const mergedText = cluster.members
      .map((member) => `${member.date ? `${member.date}: ` : ''}${member.text}`)
      .join('\n');
    const proposal: CompactionProposal = {
      id: `compaction:${cluster.representative.id}:${memberIds.length}`,
      memberIds,
      representativeId: cluster.representative.id,
      mergedText,
      score: cluster.minimum,
    };
    if (validateCompactionProposal(proposal, clean, maxMergedChars).length === 0) {
      proposals.push(proposal);
    }
  }
  return proposals;
}
