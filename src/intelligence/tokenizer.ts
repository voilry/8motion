export const MAX_TOKENIZED_LENGTH = 128;

const MAX_WORD_LENGTH = 100;
const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}]/u;
const UNICODE_PUNCTUATION = /\p{P}/u;
const UNICODE_WHITESPACE = /\p{Zs}/u;
const COMBINING_MARKS = /\p{Mn}/gu;

export type Vocabulary = ReadonlyMap<string, number>;

export interface TokenizedText {
  inputIds: number[];
  attentionMask: number[];
  tokenTypeIds: number[];
  tokens: string[];
}

/** Parse the line-numbered vocab.txt format used by BERT models. */
export function parseVocab(vocabText: string): Map<string, number> {
  const lines = vocabText.replace(/^\uFEFF/, '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();

  const vocabulary = new Map<string, number>();
  lines.forEach((line, id) => {
    const token = line.endsWith('\r') ? line.slice(0, -1) : line;
    vocabulary.set(token, id);
  });
  return vocabulary;
}

function isWhitespace(character: string): boolean {
  return character === ' ' || character === '\t' || character === '\n' || character === '\r'
    ? true
    : UNICODE_WHITESPACE.test(character);
}

function isControl(character: string): boolean {
  return CONTROL_CHARACTERS.test(character);
}

function isPunctuation(character: string, codePoint: number): boolean {
  return (
    (codePoint >= 33 && codePoint <= 47) ||
    (codePoint >= 58 && codePoint <= 64) ||
    (codePoint >= 91 && codePoint <= 96) ||
    (codePoint >= 123 && codePoint <= 126) ||
    UNICODE_PUNCTUATION.test(character)
  );
}

function isCjk(codePoint: number): boolean {
  return (
    (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
    (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
    (codePoint >= 0x20000 && codePoint <= 0x2a6df) ||
    (codePoint >= 0x2a700 && codePoint <= 0x2b73f) ||
    (codePoint >= 0x2b740 && codePoint <= 0x2b81f) ||
    (codePoint >= 0x2b820 && codePoint <= 0x2ceaf) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0x2f800 && codePoint <= 0x2fa1f)
  );
}

function cleanText(text: string): string {
  let cleaned = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint === 0 || codePoint === 0xfffd || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
      continue;
    }
    if (isWhitespace(character)) {
      cleaned += ' ';
    } else if (!isControl(character)) {
      cleaned += character;
    }
  }
  return cleaned;
}

function separateCjk(text: string): string {
  let separated = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (isCjk(codePoint)) separated += ` ${character} `;
    else separated += character;
  }
  return separated;
}

function basicTokens(text: string): string[] {
  const tokens: string[] = [];
  const cleaned = separateCjk(cleanText(text.toLowerCase()));

  for (const word of cleaned.split(' ')) {
    if (!word) continue;
    const withoutAccents = word.normalize('NFD').replace(COMBINING_MARKS, '');
    let current = '';

    for (const character of withoutAccents) {
      const codePoint = character.codePointAt(0) ?? 0;
      if (isPunctuation(character, codePoint)) {
        if (current) tokens.push(current);
        tokens.push(character);
        current = '';
      } else {
        current += character;
      }
    }
    if (current) tokens.push(current);
  }

  return tokens;
}

/** BERT BasicTokenizer followed by greedy longest-match-first WordPiece. */
export class WordPieceTokenizer {
  private readonly vocabulary: Vocabulary;
  private readonly clsId: number;
  private readonly sepId: number;
  private readonly unkId: number;

  constructor(vocabulary: Vocabulary | string) {
    this.vocabulary = typeof vocabulary === 'string' ? parseVocab(vocabulary) : vocabulary;
    this.clsId = this.requiredId('[CLS]');
    this.sepId = this.requiredId('[SEP]');
    this.unkId = this.requiredId('[UNK]');
  }

  tokenize(text: string): TokenizedText {
    const wordPieces: string[] = [];
    for (const token of basicTokens(text)) {
      wordPieces.push(...this.wordPiece(token));
    }

    const tokens = ['[CLS]', ...wordPieces.slice(0, MAX_TOKENIZED_LENGTH - 2), '[SEP]'];
    const inputIds = tokens.map((token) => this.vocabulary.get(token) ?? this.unkId);

    return {
      inputIds,
      attentionMask: inputIds.map(() => 1),
      tokenTypeIds: inputIds.map(() => 0),
      tokens,
    };
  }

  private requiredId(token: string): number {
    const id = this.vocabulary.get(token);
    if (id === undefined) throw new Error(`Vocabulary is missing ${token}`);
    return id;
  }

  private wordPiece(token: string): string[] {
    const characters = Array.from(token);
    if (characters.length > MAX_WORD_LENGTH) return ['[UNK]'];

    const pieces: string[] = [];
    let start = 0;
    while (start < characters.length) {
      let end = characters.length;
      let match: string | undefined;

      while (end > start) {
        const candidate = `${start === 0 ? '' : '##'}${characters.slice(start, end).join('')}`;
        if (this.vocabulary.has(candidate)) {
          match = candidate;
          break;
        }
        end -= 1;
      }

      if (match === undefined) return ['[UNK]'];
      pieces.push(match);
      start = end;
    }
    return pieces;
  }
}
