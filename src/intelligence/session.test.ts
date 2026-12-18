import type { TokenizedText } from './tokenizer';
import type {
  EmbedderOptions,
  InferenceSession,
  Int64TensorFactory,
  SessionTensor,
  TextTokenizer,
} from './session';
import { createEmbedder } from './session';

const MODEL_PATH = '/models/minilm-l6-v2-int8.onnx';
const ALL_INPUTS = ['input_ids', 'attention_mask', 'token_type_ids'];

const createInt64Tensor: Int64TensorFactory = (data, dims) => ({
  type: 'int64',
  data,
  dims: [...dims],
});

function encoding(inputIds: number[], attentionMask?: number[]): TokenizedText {
  return {
    inputIds,
    attentionMask: attentionMask ?? inputIds.map(() => 1),
    tokenTypeIds: inputIds.map(() => 0),
    tokens: inputIds.map((id) => String(id)),
  };
}

function fixedTokenizer(encoded: TokenizedText): TextTokenizer {
  return { tokenize: () => encoded };
}

function optionsFor(
  session: InferenceSession,
  tokenizer: TextTokenizer = fixedTokenizer(encoding([101, 102])),
  hiddenSize = 2,
): EmbedderOptions {
  return {
    modelPath: MODEL_PATH,
    tokenizer,
    createSession: async () => session,
    createInt64Tensor,
    hiddenSize,
  };
}

function floatTensor(dims: number[], data: Float32Array): SessionTensor<Float32Array> {
  return { type: 'float32', dims, data };
}

function expectInt64Feed(
  tensor: SessionTensor | undefined,
  expectedValues: number[],
  sequenceLength: number,
): void {
  expect(tensor?.type).toBe('int64');
  expect(tensor?.dims).toEqual([1, sequenceLength]);
  expect(tensor?.data).toBeInstanceOf(BigInt64Array);
  if (!(tensor?.data instanceof BigInt64Array)) throw new Error('Expected int64 test tensor');
  expect(Array.from(tensor.data)).toEqual(expectedValues.map((value) => BigInt(value)));
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  return dot / Math.sqrt(normA * normB);
}

describe('createEmbedder', () => {
  it('loads the supplied model and feeds known ids as int64 [1, sequenceLength] tensors', async () => {
    const encoded = encoding([101, 7592, 102]);
    const run = jest.fn(async (_feeds: Record<string, SessionTensor>) => ({
      last_hidden_state: floatTensor([1, 3, 2], new Float32Array([3, 4, 3, 4, 3, 4])),
    }));
    const session: InferenceSession = { inputNames: ALL_INPUTS, run };
    const createSession = jest.fn(async () => session);
    const embedder = await createEmbedder({
      ...optionsFor(session, fixedTokenizer(encoded)),
      createSession,
    });

    const result = await embedder.embed('Hello');

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession).toHaveBeenCalledWith(MODEL_PATH);
    const feeds = run.mock.calls[0][0];
    expect(Object.keys(feeds)).toEqual(ALL_INPUTS);
    expectInt64Feed(feeds.input_ids, [101, 7592, 102], 3);
    expectInt64Feed(feeds.attention_mask, [1, 1, 1], 3);
    expectInt64Feed(feeds.token_type_ids, [0, 0, 0], 3);
    expect(result).toBeInstanceOf(Float32Array);
    expect(result).toHaveLength(2);
    expect(result[0]).toBeCloseTo(0.6, 6);
    expect(result[1]).toBeCloseTo(0.8, 6);
  });

  it('feeds only supported names and mean pooling ignores padded positions', async () => {
    const encoded = encoding([101, 7592, 2088, 102], [1, 1, 0, 0]);
    const run = jest.fn(async (_feeds: Record<string, SessionTensor>) => ({
      last_hidden_state: floatTensor(
        [1, 4, 2],
        new Float32Array([3, 0, 0, 4, 1000, 1000, -1000, 500]),
      ),
    }));
    const session: InferenceSession = {
      inputNames: ['input_ids', 'attention_mask'],
      run,
    };
    const embedder = await createEmbedder(optionsFor(session, fixedTokenizer(encoded)));

    const result = await embedder.embed('padded input');

    const feeds = run.mock.calls[0][0];
    expect(Object.keys(feeds)).toEqual(['input_ids', 'attention_mask']);
    expect(feeds.token_type_ids).toBeUndefined();
    expectInt64Feed(feeds.attention_mask, [1, 1, 0, 0], 4);
    expect(result[0]).toBeCloseTo(0.6, 6);
    expect(result[1]).toBeCloseTo(0.8, 6);
    expect(Math.hypot(...result)).toBeCloseTo(1, 6);
  });

  it('returns finite 384-dimensional normalized embeddings with similar texts closer than unrelated text', async () => {
    const tokenIds: Record<string, number[]> = {
      'morning run through the park': [101, 10, 11, 12, 13, 102],
      'morning run through the city': [101, 10, 11, 12, 14, 102],
      'quantum computing research paper': [101, 80, 81, 82, 83, 102],
    };
    const tokenizer: TextTokenizer = {
      tokenize: (text) => {
        const ids = tokenIds[text];
        if (!ids) throw new Error(`Unexpected test text: ${text}`);
        return encoding(ids);
      },
    };

    // Deterministic token features exercise the pipeline, not real-model quality.
    const run = jest.fn(async (feeds: Record<string, SessionTensor>) => {
      const ids = feeds.input_ids.data;
      if (!(ids instanceof BigInt64Array)) throw new Error('Expected int64 input ids');
      const data = new Float32Array(ids.length * 384);
      ids.forEach((id, position) => {
        data[position * 384 + (Number(id) % 384)] = 1;
      });
      return {
        ignored_output: floatTensor([ids.length], new Float32Array(ids.length)),
        token_embeddings: floatTensor([1, ids.length, 384], data),
      };
    });
    const session: InferenceSession = { inputNames: ALL_INPUTS, run };
    const embedder = await createEmbedder(optionsFor(session, tokenizer, 384));

    const first = await embedder.embed('morning run through the park');
    const similar = await embedder.embed('morning run through the city');
    const unrelated = await embedder.embed('quantum computing research paper');

    for (const vector of [first, similar, unrelated]) {
      expect(vector).toBeInstanceOf(Float32Array);
      expect(vector).toHaveLength(384);
      expect(vector.every((value) => Number.isFinite(value))).toBe(true);
      expect(Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0))).toBeCloseTo(1, 5);
    }
    expect(cosine(first, similar)).toBeGreaterThan(cosine(first, unrelated));
  });

  it('rejects output without a suitable 3-dimensional tensor', async () => {
    const session: InferenceSession = {
      inputNames: ALL_INPUTS,
      run: async () => ({ output: floatTensor([1, 2], new Float32Array(2)) }),
    };
    const embedder = await createEmbedder(optionsFor(session));

    await expect(embedder.embed('bad shape')).rejects.toThrow('no 3-dimensional hidden state');
  });

  it('rejects hidden-state data whose length does not match its shape', async () => {
    const session: InferenceSession = {
      inputNames: ALL_INPUTS,
      run: async () => ({ last_hidden_state: floatTensor([1, 2, 2], new Float32Array(3)) }),
    };
    const embedder = await createEmbedder(optionsFor(session));

    await expect(embedder.embed('bad data')).rejects.toThrow('data length 3');
  });

  it('rejects non-finite hidden states instead of returning NaN embeddings', async () => {
    const session: InferenceSession = {
      inputNames: ALL_INPUTS,
      run: async () => ({
        last_hidden_state: floatTensor([1, 2, 2], new Float32Array([Number.NaN, 0, 0, 0])),
      }),
    };
    const embedder = await createEmbedder(optionsFor(session));

    await expect(embedder.embed('not finite')).rejects.toThrow('non-finite');
  });

  it('rejects a zero vector instead of dividing by zero', async () => {
    const session: InferenceSession = {
      inputNames: ALL_INPUTS,
      run: async () => ({ last_hidden_state: floatTensor([1, 2, 2], new Float32Array(4)) }),
    };
    const embedder = await createEmbedder(optionsFor(session));

    await expect(embedder.embed('zero')).rejects.toThrow('zero embedding vector');
  });

  it('propagates session inference errors', async () => {
    const session: InferenceSession = {
      inputNames: ALL_INPUTS,
      run: async () => {
        throw new Error('inference exploded');
      },
    };
    const embedder = await createEmbedder(optionsFor(session));

    await expect(embedder.embed('failure')).rejects.toThrow('inference exploded');
  });
});
