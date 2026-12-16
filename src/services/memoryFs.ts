/**
 * Expo-backed MemoryFs rooted at <documentDirectory>/memory.
 * The only platform-specific file in the memory stack.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { safeRelPath, type MemoryFs } from '../ai/memory/fs';

export const MEMORY_DIR_NAME = 'memory';

const norm = (rel: string): string => (rel === '' ? '' : safeRelPath(rel));

export function createExpoMemoryFs(): MemoryFs {
  const root = new Directory(Paths.document, MEMORY_DIR_NAME);

  const dirFor = (rel: string): Directory => {
    const safe = norm(rel);
    return safe === '' ? root : new Directory(root, ...safe.split('/'));
  };
  const fileFor = (rel: string): File => {
    const safe = safeRelPath(rel);
    const parts = safe.split('/');
    const name = parts.pop()!;
    const dir = parts.length ? new Directory(root, ...parts) : root;
    return new File(dir, name);
  };

  return {
    async exists(relPath) {
      const safe = norm(relPath);
      if (safe === '') return root.exists;
      if (fileFor(safe).exists) return true;
      return dirFor(safe).exists;
    },
    async read(relPath) {
      const file = fileFor(relPath);
      if (!file.exists) throw new Error(`File not found: ${relPath}`);
      return file.text();
    },
    async write(relPath, content) {
      const safe = safeRelPath(relPath);
      const parts = safe.split('/');
      parts.pop();
      dirFor(parts.join('/')).create({ intermediates: true, idempotent: true });
      await fileFor(safe).write(content);
    },
    async remove(relPath) {
      const safe = safeRelPath(relPath);
      const file = fileFor(safe);
      if (file.exists) file.delete();
    },
    async mkdirp(relPath) {
      dirFor(relPath).create({ intermediates: true, idempotent: true });
    },
    async mtime(relPath) {
      const file = fileFor(relPath);
      return file.exists ? (file.modificationTime ?? 0) : 0;
    },
    async listRecursive(relDir) {
      const safe = norm(relDir);
      const dir = dirFor(safe);
      if (!dir.exists) return [];
      const out: string[] = [];
      const walk = (d: Directory, prefix: string) => {
        for (const entry of d.list()) {
          if (entry instanceof Directory) {
            walk(entry, `${prefix}${entry.name}/`);
          } else if (entry instanceof File) {
            out.push(`${prefix}${entry.name}`);
          }
        }
      };
      walk(dir, safe === '' ? '' : `${safe}/`);
      return out.sort();
    },
  };
}
