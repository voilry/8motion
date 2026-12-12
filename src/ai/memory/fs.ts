/**
 * Memory file-system abstraction.
 *
 * The memory tree is a folder of small markdown files. All access goes
 * through this interface so the engine logic stays platform-free and tests
 * run against an in-memory implementation.
 *
 * Paths are POSIX-style, relative to the memory root, and are normalized
 * and traversal-checked before every use — the AI supplies these paths, so
 * they are untrusted input.
 */

export interface MemoryFs {
  /** True when the path exists (file or directory). */
  exists(relPath: string): Promise<boolean>;
  /** Read a UTF-8 file. Throws if missing. */
  read(relPath: string): Promise<string>;
  /** Write a UTF-8 file, creating parent directories as needed. */
  write(relPath: string, content: string): Promise<void>;
  /** Remove a file. Missing paths are ignored. */
  remove(relPath: string): Promise<void>;
  /** Create a directory (and parents) if missing. */
  mkdirp(relPath: string): Promise<void>;
  /** Recursively list files under a directory; [] when missing. Paths relative to root. */
  listRecursive(relDir: string): Promise<string[]>;
  /** Modification time in epoch ms; 0 when unknown. */
  mtime(relPath: string): Promise<number>;
}

/** Normalize and validate a relative POSIX path. Throws on traversal. */
export function safeRelPath(p: string): string {
  if (typeof p !== 'string' || p.length === 0) throw new Error('Empty path');
  const normalized = p.replace(/\\/g, '/').replace(/\/+/g, '/');
  const parts = normalized.split('/').filter((s) => s.length > 0 && s !== '.');
  if (parts.some((s) => s === '..')) throw new Error(`Path escapes memory root: ${p}`);
  if (parts.length === 0) return '';
  return parts.join('/');
}

const parentRel = (p: string): string => {
  const i = p.lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
};

/** In-memory implementation for tests and Node-side tooling. */
export function createInMemoryFs(initial: Record<string, string> = {}): MemoryFs {
  const files = new Map<string, string>();
  const mtimes = new Map<string, number>();
  const dirs = new Set<string>(['']);
  const ensureDir = (dir: string) => {
    let cur = '';
    for (const part of dir.split('/').filter(Boolean)) {
      cur = cur ? `${cur}/${part}` : part;
      dirs.add(cur);
    }
  };
  const isDir = (p: string) => dirs.has(p) || p === '';
  for (const [k, v] of Object.entries(initial)) {
    const safe = safeRelPath(k);
    files.set(safe, v);
    mtimes.set(safe, Date.now());
    ensureDir(parentRel(safe));
  }

  return {
    async exists(relPath) {
      const p = relPath === '' ? '' : safeRelPath(relPath);
      return files.has(p) || isDir(p);
    },
    async read(relPath) {
      const p = safeRelPath(relPath);
      const v = files.get(p);
      if (v === undefined) throw new Error(`File not found: ${p}`);
      return v;
    },
    async write(relPath, content) {
      const p = safeRelPath(relPath);
      files.set(p, content);
      mtimes.set(p, Date.now());
      ensureDir(parentRel(p));
    },
    async remove(relPath) {
      const p = safeRelPath(relPath);
      files.delete(p);
      mtimes.delete(p);
    },
    async mkdirp(relPath) {
      const p = relPath === '' ? '' : safeRelPath(relPath);
      if (p) ensureDir(p);
    },
    async listRecursive(relDir) {
      const base = relDir === '' ? '' : safeRelPath(relDir);
      if (base !== '' && !isDir(base)) {
        // A file path lists itself; a missing path lists nothing.
        return files.has(base) ? [base] : [];
      }
      const prefix = base === '' ? '' : `${base}/`;
      return [...files.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async mtime(relPath) {
      const p = safeRelPath(relPath);
      return mtimes.get(p) ?? 0;
    },
  };
}
