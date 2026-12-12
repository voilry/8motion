#!/usr/bin/env node
/**
 * Generates src/ai/memory/seed.generated.ts from assets/memory-seed/.
 *
 *   node scripts/build-memory-seed.mjs         # write the generated module
 *   node scripts/build-memory-seed.mjs --check # exit 1 if stale (CI)
 *
 * The generated module inlines every seed file (path, sha256, content) so the
 * app can re-seed core/ without shipping extra asset plumbing.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const seedDir = join(root, 'assets', 'memory-seed');
const outPath = join(root, 'src', 'ai', 'memory', 'seed.generated.ts');
const checkOnly = process.argv.includes('--check');

function walk(dir, base = '') {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue; // dotfiles never ship in the seed
    const abs = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (statSync(abs).isDirectory()) out.push(...walk(abs, rel));
    else out.push(rel);
  }
  return out;
}

if (!existsSync(seedDir)) {
  console.error(`Seed directory missing: ${seedDir}`);
  process.exit(1);
}

const files = walk(seedDir).sort();
const entries = files.map((rel) => {
  const content = readFileSync(join(seedDir, rel), 'utf8');
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
  return { path: rel.split(sep).join('/'), sha256, content };
});

const banner = `// GENERATED FILE — do not edit. Source: assets/memory-seed/. Regenerate with:
//   npm run build:memory-seed
export interface SeedFile {
  path: string;
  sha256: string;
  content: string;
}

/** Seed version: bump when seed content changes in a release. */
export const MEMORY_SEED_VERSION = 1 as const;

export const MEMORY_SEED: SeedFile[] = `;

const body = JSON.stringify(entries, null, 2);
const output = `${banner}${body};\n`;

if (checkOnly) {
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current !== output) {
    console.error('src/ai/memory/seed.generated.ts is stale. Run: npm run build:memory-seed');
    process.exit(1);
  }
  console.log('memory seed up to date (%d files)', entries.length);
  process.exit(0);
}

writeFileSync(outPath, output);
console.log(`wrote ${relative(root, outPath)} (${entries.length} files)`);
