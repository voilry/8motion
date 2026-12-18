import type { SqlDatabase } from '../data/db/driver';
import type { MemoryFs } from '../ai/memory/fs';

export type EmbeddingSourceType = 'note' | 'debrief' | 'quest' | 'digest';

export interface IndexSource {
  sourceType: EmbeddingSourceType;
  sourceId: string;
  text: string;
  /** Source time, not merely the time indexing happened. */
  createdAt?: number;
}

export interface IndexedEmbedding extends IndexSource {
  modelVersion: string;
  createdAt: number;
}

export interface SearchFilter {
  sourceTypes?: EmbeddingSourceType[];
  sourceIdPrefix?: string;
  since?: number;
  until?: number;
  /** Defaults to >0 for lexical and 0.1 for model retrieval. */
  minScore?: number;
}

export interface SearchHit extends IndexedEmbedding {
  score: number;
}

export interface TextEmbedder {
  readonly modelVersion: string;
  embed(text: string): Promise<Float32Array>;
}

export interface ReindexResult {
  modelVersion: string;
  indexed: number;
  removed: number;
}

export interface Intelligence {
  /** Lazy-load and rebuild only when the active model version changed. */
  prepare(): Promise<void>;
  embed(text: string): Promise<Float32Array>;
  indexText(
    sourceType: EmbeddingSourceType,
    sourceId: string,
    text: string,
    createdAt?: number,
  ): Promise<IndexedEmbedding>;
  search(query: string, k?: number, filter?: SearchFilter): Promise<SearchHit[]>;
  similarityToRecent(
    text: string,
    kind: EmbeddingSourceType,
    days: number,
    now?: number,
  ): Promise<number>;
  compare(a: string, b: string): Promise<number>;
  tag(text: string): Promise<string[]>;
  reindexAll(): Promise<ReindexResult>;
}

export interface IntelligenceDeps {
  db: SqlDatabase;
  fs?: MemoryFs;
  /** Native ORT loading is injected so all storage and fallback logic runs in host tests. */
  loadEmbedder?: () => Promise<TextEmbedder>;
  enabled?: () => boolean;
  now?: () => number;
  onError?: (error: unknown) => void;
  /** Primarily for focused reindex tests; production reads DB + memory files. */
  sources?: () => Promise<IndexSource[]>;
}
