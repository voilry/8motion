const CONTINUATION = '##';

export interface TokenizerReferenceFixture {
  text: string;
  tokens: string[];
  inputIds: number[];
}

/**
 * Hugging Face tokenizers 0.22.2, Xenova/all-MiniLM-L6-v2 at
 * revision 751bff37182d3f1213fa05d7196b954e230abad9.
 */
export const TOKENIZER_REFERENCE_FIXTURES: TokenizerReferenceFixture[] = [
  {
    text: 'Hello, world!',
    tokens: ['[CLS]', 'hello', ',', 'world', '!', '[SEP]'],
    inputIds: [101, 7592, 1010, 2088, 999, 102],
  },
  {
    text: 'Café naïve',
    tokens: ['[CLS]', 'cafe', 'naive', '[SEP]'],
    inputIds: [101, 7668, 15743, 102],
  },
  {
    text: 'unaffable',
    tokens: ['[CLS]', 'una', `${CONTINUATION}ffa`, `${CONTINUATION}ble`, '[SEP]'],
    inputIds: [101, 14477, 20961, 3468, 102],
  },
  {
    text: 'ran 3k, knee felt off',
    tokens: ['[CLS]', 'ran', '3', '##k', ',', 'knee', 'felt', 'off', '[SEP]'],
    inputIds: [101, 2743, 1017, 2243, 1010, 6181, 2371, 2125, 102],
  },
  {
    text: '  hello\tworld\n',
    tokens: ['[CLS]', 'hello', 'world', '[SEP]'],
    inputIds: [101, 7592, 2088, 102],
  },
  {
    text: 'unwanted running',
    tokens: ['[CLS]', 'unwanted', 'running', '[SEP]'],
    inputIds: [101, 18162, 2770, 102],
  },
];
