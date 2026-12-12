/**
 * Design lint (agent.md section 16.4).
 *
 * Fails (exit 1) on, outside src/theme/ and the allow-list
 * (scripts/design-allowlist.json):
 *   - border utilities other than borderRadius (borders are banned; only
 *     data lines and accessibility focus rings may carry a stroke)
 *   - textTransform: 'uppercase'
 *   - hex color literals
 *   - literal fontFamily strings
 *   - raw spring numbers (stiffness/damping) outside the theme
 *   - emoji in string literals (UI surfaces only)
 *   - string literals in UI files that are ALL UPPERCASE and 4+ letters
 *     (UI surfaces only: src/ui, src/features, src/theme, app/ — engine,
 *     data and services code holds legitimate all-caps constants)
 * Warns (does not fail):
 *   - withTiming / Animated.timing on spatial properties
 *
 * Usage: npx tsx scripts/check-design.ts [root]
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const allowlistPath = path.join(__dirname, 'design-allowlist.json');

type Allow = { file: string; rule: string; reason: string };
const allow: Allow[] = fs.existsSync(allowlistPath)
  ? (JSON.parse(fs.readFileSync(allowlistPath, 'utf8')) as Allow[])
  : [];

const SOURCE_EXT = new Set(['.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.expo', 'android', 'ios', 'dist', 'coverage', 'scripts']);
const isThemeFile = (rel: string) => rel.split(path.sep).join('/').startsWith('src/theme/');
const isAllowed = (rule: string, rel: string) =>
  allow.some((a) => a.rule === rule && rel.split(path.sep).join('/').includes(a.file));

type Violation = { file: string; line: number; rule: string; message: string; severity: 'error' | 'warn' };
const violations: Violation[] = [];

const add = (file: string, line: number, rule: string, message: string, severity: 'error' | 'warn' = 'error') =>
  violations.push({ file, line, rule, message, severity });

// Regexes
const BORDER_RE = /\bborder(Width|Color|Style|TopWidth|BottomWidth|LeftWidth|RightWidth|TopColor|BottomColor|LeftColor|RightColor)?\s*:/;
const UPPERCASE_RE = /textTransform\s*:\s*['"]uppercase['"]/;
const HEX_RE = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const FONT_FAMILY_RE = /fontFamily\s*:\s*['"`]/;
const SPRING_RE = /\b(stiffness|damping)\s*:\s*\d/;
const TIMING_RE = /\b(withTiming|Animated\.timing)\s*\(/;
// Emoji and pictographic symbols (no text presentation selectors needed here).
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/u;
const STRING_RE = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
// All-caps words with 4+ letters, e.g. "QUEST COMPLETE". Single letters (ranks) are fine.
const CAPS_WORD_RE = /\b[A-Z][A-Z0-9]{3,}\b/;

function scanFile(abs: string) {
  const rel = path.relative(root, abs);
  const relPosix = rel.split(path.sep).join('/');
  const inTheme = isThemeFile(rel);
  const lines = fs.readFileSync(abs, 'utf8').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    const code = line.replace(/\/\/.*$/, '');

    if (!inTheme && BORDER_RE.test(code) && !isAllowed('border', relPosix)) {
      add(rel, lineNo, 'border', 'Borders are banned; use tone, space, or an allow-listed focus ring', 'error');
    }
    if (UPPERCASE_RE.test(code) && !isAllowed('uppercase', relPosix)) {
      add(rel, lineNo, 'uppercase', "textTransform 'uppercase' is banned (sentence case only)", 'error');
    }
    if (!inTheme && HEX_RE.test(code) && !isAllowed('hex-color', relPosix)) {
      add(rel, lineNo, 'hex-color', 'Hex color literal outside src/theme; use a token', 'error');
    }
    if (!inTheme && FONT_FAMILY_RE.test(code) && !isAllowed('font-family', relPosix)) {
      add(rel, lineNo, 'font-family', 'fontFamily literal outside src/theme; use the type tokens', 'error');
    }
    if (!inTheme && SPRING_RE.test(code) && !isAllowed('spring', relPosix)) {
      add(rel, lineNo, 'spring', 'Raw spring number outside src/theme; use the spring tokens', 'error');
    }
    if (TIMING_RE.test(code)) {
      add(rel, lineNo, 'timing', 'withTiming/Animated.timing found; spatial motion must use springs', 'warn');
    }

    // String-literal rules: emoji and ALL-CAPS copy. UI surfaces only —
    // engine/data/services code contains legitimate caps constants.
    const isUiSurface =
      /^(src\/(ui|features|theme)\/|app\/)/.test(relPosix) && !/\.test\.[tj]sx?$/.test(relPosix);
    let m: RegExpExecArray | null;
    STRING_RE.lastIndex = 0;
    while (isUiSurface && (m = STRING_RE.exec(code)) !== null) {
      const literal = m[1] ?? m[2] ?? m[3] ?? '';
      if (EMOJI_RE.test(literal) && !isAllowed('emoji', relPosix)) {
        add(rel, lineNo, 'emoji', `Emoji in string literal: "${literal.slice(0, 40)}"`, 'error');
      }
      const isHex = /^#?[0-9a-fA-F]{3,8}$/.test(literal.trim());
      const letters = literal.replace(/[^A-Za-z]/g, '');
      if (!isHex && letters.length >= 4 && CAPS_WORD_RE.test(literal) && literal === literal.toUpperCase() && !isAllowed('caps', relPosix)) {
        add(rel, lineNo, 'caps', `All-caps copy: "${literal.slice(0, 40)}" (sentence case only)`, 'error');
      }
    }
  }
}

function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (SOURCE_EXT.has(path.extname(entry.name))) scanFile(full);
  }
}

walk(path.join(root, 'src'));
if (fs.existsSync(path.join(root, 'app'))) walk(path.join(root, 'app'));

const errors = violations.filter((v) => v.severity === 'error');
const warnings = violations.filter((v) => v.severity === 'warn');

for (const v of violations) {
  const tag = v.severity === 'error' ? 'error' : 'warn ';
  console.log(`${tag}  ${v.file}:${v.line}  [${v.rule}] ${v.message}`);
}
console.log(`\ncheck-design: ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);
