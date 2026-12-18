import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WordPieceTokenizer, MAX_TOKENIZED_LENGTH, parseVocab } from './tokenizer';
import { TOKENIZER_REFERENCE_FIXTURES } from './tokenizer.fixtures';

const vocabText = readFileSync(join(__dirname, '../../assets/models/vocab.txt'), 'utf8');
const tokenizer = new WordPieceTokenizer(parseVocab(vocabText));

describe('WordPieceTokenizer', () => {
  it.each(TOKENIZER_REFERENCE_FIXTURES)('matches the Hugging Face fixture for %p', (fixture) => {
    const result = tokenizer.tokenize(fixture.text);

    expect(result.tokens).toEqual(fixture.tokens);
    expect(result.inputIds).toEqual(fixture.inputIds);
    expect(result.attentionMask).toEqual(fixture.inputIds.map(() => 1));
    expect(result.tokenTypeIds).toEqual(fixture.inputIds.map(() => 0));
  });

  it('uses [UNK] for a word with no complete WordPiece segmentation', () => {
    expect(tokenizer.tokenize('hello 🫠')).toEqual({
      tokens: ['[CLS]', 'hello', '[UNK]', '[SEP]'],
      inputIds: [101, 7592, 100, 102],
      attentionMask: [1, 1, 1, 1],
      tokenTypeIds: [0, 0, 0, 0],
    });
  });

  it('uses [UNK] for words longer than 100 Unicode characters', () => {
    const result = tokenizer.tokenize('a'.repeat(101));

    expect(result.tokens).toEqual(['[CLS]', '[UNK]', '[SEP]']);
    expect(result.inputIds).toEqual([101, 100, 102]);
  });

  it('drops invalid and control characters without joining whitespace-separated words', () => {
    expect(tokenizer.tokenize('hel\u0000lo\u0001 \uFFFDworld')).toEqual(
      tokenizer.tokenize('hello world'),
    );
  });

  it('truncates WordPieces to 128 tokens including [CLS] and [SEP]', () => {
    const result = tokenizer.tokenize('hello '.repeat(200));
    const expectedIds = [101, ...Array<number>(126).fill(7592), 102];

    expect(MAX_TOKENIZED_LENGTH).toBe(128);
    expect(result.tokens).toEqual(['[CLS]', ...Array<string>(126).fill('hello'), '[SEP]']);
    expect(result.inputIds).toEqual(expectedIds);
    expect(result.inputIds).toHaveLength(128);
    expect(result.attentionMask).toEqual(Array<number>(128).fill(1));
    expect(result.tokenTypeIds).toEqual(Array<number>(128).fill(0));
  });

  it('returns only special tokens for empty input without padding', () => {
    expect(tokenizer.tokenize('')).toEqual({
      tokens: ['[CLS]', '[SEP]'],
      inputIds: [101, 102],
      attentionMask: [1, 1],
      tokenTypeIds: [0, 0],
    });
  });

  it('accepts bundled vocab text directly and handles CRLF line endings', () => {
    const smallVocab = ['[PAD]', '[UNK]', '[CLS]', '[SEP]', 'hello'].join('\r\n');
    const smallTokenizer = new WordPieceTokenizer(smallVocab);

    expect(smallTokenizer.tokenize('hello').inputIds).toEqual([2, 4, 3]);
  });
});
