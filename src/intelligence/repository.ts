import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { bytesToVector, vectorToBytes } from './vector';
import type { IndexedEmbedding, SearchFilter } from './types';

interface EmbeddingRow {
  id: string;
  source_type: string;
  source_id: string;
  text: string;
  model_version: string;
  vector: Uint8Array;
  created_at: number;
}

export interface StoredEmbedding extends IndexedEmbedding {
  vector: Float32Array;
}

const rowToEmbedding = (row: EmbeddingRow): StoredEmbedding => ({
  sourceType: row.source_type as IndexedEmbedding['sourceType'],
  sourceId: row.source_id,
  text: row.text,
  modelVersion: row.model_version,
  createdAt: row.created_at,
  vector: bytesToVector(row.vector),
});

export class EmbeddingsRepo {
  constructor(private readonly db: SqlDatabase) {}

  upsert(item: IndexedEmbedding, vector: Float32Array): void {
    const id = `embedding:${item.sourceType}:${item.sourceId}`;
    withTransaction(this.db, () => {
      this.db.run('DELETE FROM embeddings WHERE source_type = ? AND source_id = ?', [
        item.sourceType,
        item.sourceId,
      ]);
      this.insert(item, vector, id);
    });
  }

  insert(
    item: IndexedEmbedding,
    vector: Float32Array,
    id = `embedding:${item.sourceType}:${item.sourceId}`,
  ): void {
    this.db.run(
      `INSERT INTO embeddings (id, source_type, source_id, text, model_version, vector, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        item.sourceType,
        item.sourceId,
        item.text,
        item.modelVersion,
        vectorToBytes(vector),
        item.createdAt,
      ],
    );
  }

  list(modelVersion?: string, filter: SearchFilter = {}): StoredEmbedding[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (modelVersion) {
      where.push('model_version = ?');
      params.push(modelVersion);
    }
    if (filter.sourceTypes && filter.sourceTypes.length > 0) {
      where.push(`source_type IN (${filter.sourceTypes.map(() => '?').join(',')})`);
      params.push(...filter.sourceTypes);
    }
    if (filter.sourceIdPrefix) {
      where.push('substr(source_id, 1, ?) = ?');
      params.push(filter.sourceIdPrefix.length, filter.sourceIdPrefix);
    }
    if (filter.since !== undefined) {
      where.push('created_at >= ?');
      params.push(filter.since);
    }
    if (filter.until !== undefined) {
      where.push('created_at < ?');
      params.push(filter.until);
    }
    const rows = this.db.all<EmbeddingRow>(
      `SELECT * FROM embeddings ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, id`,
      params,
    );
    const valid: StoredEmbedding[] = [];
    for (const row of rows) {
      try {
        valid.push(rowToEmbedding(row));
      } catch {
        // A corrupt/rebuildable index row must not break the source-of-truth app.
      }
    }
    return valid;
  }

  count(): number {
    return this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM embeddings')?.n ?? 0;
  }

  replaceAll(
    items: { item: IndexedEmbedding; vector: Float32Array }[],
    modelVersion: string,
    metaKey: string,
  ): number {
    return withTransaction(this.db, () => {
      const previous = this.count();
      this.db.run('DELETE FROM embeddings');
      for (const [index, entry] of items.entries()) {
        this.insert(
          entry.item,
          entry.vector,
          `embedding:${index}:${entry.item.sourceType}:${entry.item.sourceId}`,
        );
      }
      this.db.run(
        'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [metaKey, modelVersion],
      );
      return previous;
    });
  }

  markVersion(modelVersion: string, metaKey: string): void {
    this.db.run(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [metaKey, modelVersion],
    );
  }

  currentVersion(metaKey: string): string | null {
    return (
      this.db.first<{ value: string }>('SELECT value FROM meta WHERE key = ?', [metaKey])?.value ??
      null
    );
  }
}
