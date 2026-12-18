import { EmbeddingsRepo } from './repository';
import { lexicalCompare, lexicalEmbedder } from './lexical';
import { EMBEDDING_VERSION_META_KEY, LEXICAL_MODEL_VERSION } from './model';
import { collectIndexSources } from './indexing';
import { keywordTags, PrototypeTagger } from './tagger';
import { vectorCosine } from './vector';
import type {
  EmbeddingSourceType,
  IndexedEmbedding,
  IndexSource,
  Intelligence,
  IntelligenceDeps,
  ReindexResult,
  SearchFilter,
  SearchHit,
  TextEmbedder,
} from './types';

interface VersionedVector {
  vector: Float32Array;
  modelVersion: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Lazy on-device intelligence with one active vector space at a time.
 * Model and lexical vectors never share a model_version or a similarity query.
 */
export class OnDeviceIntelligence implements Intelligence {
  private readonly repo: EmbeddingsRepo;
  private backendPromise: Promise<TextEmbedder> | null = null;
  private maintenance: Promise<ReindexResult> | null = null;
  private forceLexical = false;
  private readonly taggers = new Map<string, PrototypeTagger>();
  private readonly vectorCache = new Map<string, VersionedVector>();

  constructor(private readonly deps: IntelligenceDeps) {
    this.repo = new EmbeddingsRepo(deps.db);
  }

  private report(error: unknown): void {
    try {
      this.deps.onError?.(error);
    } catch {
      // Diagnostics must never become another intelligence failure.
    }
  }

  private activateLexical(error?: unknown): void {
    if (error !== undefined) this.report(error);
    this.forceLexical = true;
    this.backendPromise = Promise.resolve(lexicalEmbedder);
    this.vectorCache.clear();
  }

  private resolveBackend(): Promise<TextEmbedder> {
    if (this.forceLexical || this.deps.enabled?.() === false || !this.deps.loadEmbedder) {
      return Promise.resolve(lexicalEmbedder);
    }
    this.backendPromise ??= this.deps.loadEmbedder().catch((error: unknown) => {
      this.activateLexical(error);
      return lexicalEmbedder;
    });
    return this.backendPromise;
  }

  private async isCurrentVersion(modelVersion: string): Promise<boolean> {
    const backend = await this.resolveBackend();
    return (
      backend.modelVersion === modelVersion &&
      this.repo.currentVersion(EMBEDDING_VERSION_META_KEY) === modelVersion
    );
  }

  private shouldRestartLexical(backend: TextEmbedder): boolean {
    return (
      backend.modelVersion !== LEXICAL_MODEL_VERSION &&
      (this.forceLexical || this.deps.enabled?.() === false)
    );
  }

  private async sources(): Promise<IndexSource[]> {
    return this.deps.sources
      ? this.deps.sources()
      : collectIndexSources(this.deps.db, this.deps.fs);
  }

  private async performReindex(initialBackend: TextEmbedder): Promise<ReindexResult> {
    const sources = await this.sources();
    const now = this.deps.now?.() ?? Date.now();
    let backend = initialBackend;
    const embedded: { item: IndexedEmbedding; vector: Float32Array }[] = [];

    if (this.shouldRestartLexical(backend)) {
      this.activateLexical();
      return this.performReindex(lexicalEmbedder);
    }
    for (const source of sources) {
      const text = source.text.trim();
      if (!text) continue;
      try {
        const vector = await backend.embed(text);
        // Another operation may have failed and switched the active backend
        // while this native call was pending. Never commit its stale result.
        if (this.shouldRestartLexical(backend)) return this.performReindex(lexicalEmbedder);
        embedded.push({
          item: {
            sourceType: source.sourceType,
            sourceId: source.sourceId,
            text,
            createdAt: source.createdAt ?? now,
            modelVersion: backend.modelVersion,
          },
          vector,
        });
      } catch (error) {
        if (backend.modelVersion === LEXICAL_MODEL_VERSION) {
          this.report(error);
          continue;
        }
        this.activateLexical(error);
        backend = lexicalEmbedder;
        return this.performReindex(backend);
      }
    }
    if (this.shouldRestartLexical(backend)) return this.performReindex(lexicalEmbedder);

    const previous = this.repo.replaceAll(
      embedded,
      backend.modelVersion,
      EMBEDDING_VERSION_META_KEY,
    );
    return {
      modelVersion: backend.modelVersion,
      indexed: embedded.length,
      removed: Math.max(0, previous - embedded.length),
    };
  }

  private rebuild(backend: TextEmbedder): Promise<ReindexResult> {
    this.maintenance ??= this.performReindex(backend).finally(() => {
      this.maintenance = null;
    });
    return this.maintenance;
  }

  private async readyBackend(): Promise<TextEmbedder> {
    // Usually one pass. Repeat if a setting/model failure changed backend while
    // an asynchronous rebuild was in flight.
    for (let attempt = 0; attempt < 4; attempt++) {
      const backend = await this.resolveBackend();
      if (this.repo.currentVersion(EMBEDDING_VERSION_META_KEY) === backend.modelVersion) {
        return backend;
      }
      await this.rebuild(backend);
    }
    const fallback = await this.rebuild(lexicalEmbedder);
    if (fallback.modelVersion !== LEXICAL_MODEL_VERSION) {
      throw new Error('Could not establish a consistent lexical embedding index.');
    }
    return lexicalEmbedder;
  }

  private cachedVector(modelVersion: string, text: string): VersionedVector | undefined {
    const key = `${modelVersion}\0${text}`;
    const cached = this.vectorCache.get(key);
    if (cached) {
      // LRU refresh keeps repeated compaction representatives hot.
      this.vectorCache.delete(key);
      this.vectorCache.set(key, cached);
    }
    return cached;
  }

  private cacheVector(modelVersion: string, text: string, value: VersionedVector): void {
    this.vectorCache.set(`${modelVersion}\0${text}`, value);
    if (this.vectorCache.size > 512) {
      const oldest = this.vectorCache.keys().next().value;
      if (typeof oldest === 'string') this.vectorCache.delete(oldest);
    }
  }

  private async embedVersioned(text: string): Promise<VersionedVector> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const backend = await this.readyBackend();
      const cached = this.cachedVector(backend.modelVersion, text);
      if (cached && (await this.isCurrentVersion(cached.modelVersion))) return cached;
      try {
        const embedded = { vector: await backend.embed(text), modelVersion: backend.modelVersion };
        if (!(await this.isCurrentVersion(embedded.modelVersion))) continue;
        this.cacheVector(backend.modelVersion, text, embedded);
        return embedded;
      } catch (error) {
        if (backend.modelVersion === LEXICAL_MODEL_VERSION) throw error;
        this.activateLexical(error);
      }
    }
    throw new Error('Embedding backend changed repeatedly; try again.');
  }

  async prepare(): Promise<void> {
    await this.readyBackend();
  }

  async embed(text: string): Promise<Float32Array> {
    return (await this.embedVersioned(text)).vector;
  }

  async indexText(
    sourceType: EmbeddingSourceType,
    sourceId: string,
    text: string,
    createdAt?: number,
  ): Promise<IndexedEmbedding> {
    const clean = text.trim();
    if (!clean) throw new Error('Cannot index empty text.');
    if (!sourceId.trim()) throw new Error('Cannot index without a source id.');
    for (let attempt = 0; attempt < 6; attempt++) {
      const embedded = await this.embedVersioned(clean);
      // No await exists between this check and upsert: the version cannot
      // change again before the synchronous SQLite transaction commits.
      if (!(await this.isCurrentVersion(embedded.modelVersion))) continue;
      const item: IndexedEmbedding = {
        sourceType,
        sourceId,
        text: clean,
        createdAt: createdAt ?? this.deps.now?.() ?? Date.now(),
        modelVersion: embedded.modelVersion,
      };
      this.repo.upsert(item, embedded.vector);
      return item;
    }
    throw new Error('Embedding backend changed repeatedly; text was not indexed.');
  }

  async search(query: string, k = 5, filter: SearchFilter = {}): Promise<SearchHit[]> {
    if (!query.trim() || k <= 0) return [];
    for (let attempt = 0; attempt < 6; attempt++) {
      const embedded = await this.embedVersioned(query);
      if (!(await this.isCurrentVersion(embedded.modelVersion))) continue;
      const lexical = embedded.modelVersion === LEXICAL_MODEL_VERSION;
      const hits = this.repo
        .list(embedded.modelVersion, filter)
        .map((row) => ({
          sourceType: row.sourceType,
          sourceId: row.sourceId,
          text: row.text,
          createdAt: row.createdAt,
          modelVersion: row.modelVersion,
          score: lexical
            ? lexicalCompare(query, row.text)
            : vectorCosine(embedded.vector, row.vector),
        }))
        .filter(
          (row) =>
            Number.isFinite(row.score) &&
            row.score >= (filter.minScore ?? (lexical ? 0.000001 : 0.1)),
        )
        .sort(
          (a, b) =>
            b.score - a.score || b.createdAt - a.createdAt || a.sourceId.localeCompare(b.sourceId),
        );
      return hits.slice(0, Math.min(1000, Math.floor(k)));
    }
    throw new Error('Embedding backend changed repeatedly; search was not run.');
  }

  async similarityToRecent(
    text: string,
    kind: EmbeddingSourceType,
    days: number,
    now = this.deps.now?.() ?? Date.now(),
  ): Promise<number> {
    if (days <= 0) return 0;
    const hits = await this.search(text, 1000, {
      sourceTypes: [kind],
      since: now - days * DAY_MS,
      until: now + 1,
    });
    return hits.reduce((maximum, hit) => Math.max(maximum, hit.score), 0);
  }

  async compare(a: string, b: string): Promise<number> {
    const first = await this.embedVersioned(a);
    const second = await this.embedVersioned(b);
    if (first.modelVersion !== second.modelVersion) {
      const retry = await this.embedVersioned(a);
      if (retry.modelVersion !== second.modelVersion) return lexicalCompare(a, b);
      return retry.modelVersion === LEXICAL_MODEL_VERSION
        ? lexicalCompare(a, b)
        : vectorCosine(retry.vector, second.vector);
    }
    return first.modelVersion === LEXICAL_MODEL_VERSION
      ? lexicalCompare(a, b)
      : vectorCosine(first.vector, second.vector);
  }

  async tag(text: string): Promise<string[]> {
    if (!text.trim()) return [];
    const backend = await this.readyBackend();
    if (backend.modelVersion === LEXICAL_MODEL_VERSION) {
      return keywordTags(text);
    }
    try {
      let tagger = this.taggers.get(backend.modelVersion);
      if (!tagger) {
        tagger = new PrototypeTagger((value) => backend.embed(value));
        this.taggers.set(backend.modelVersion, tagger);
      }
      const tags = await tagger.tag(text);
      if (await this.isCurrentVersion(backend.modelVersion)) return tags;
      await this.readyBackend();
      return keywordTags(text);
    } catch (error) {
      this.activateLexical(error);
      await this.readyBackend();
      return keywordTags(text);
    }
  }

  async reindexAll(): Promise<ReindexResult> {
    const backend = await this.readyBackend();
    return this.rebuild(backend);
  }
}

export function createIntelligence(deps: IntelligenceDeps): Intelligence {
  return new OnDeviceIntelligence(deps);
}
