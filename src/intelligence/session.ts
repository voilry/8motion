import type { TokenizedText } from './tokenizer';

export interface SessionTensor<TData = unknown> {
  readonly dims: readonly number[];
  readonly data: TData;
  readonly type?: string;
}

export type Int64Tensor = SessionTensor<BigInt64Array> & { readonly type: 'int64' };

export interface InferenceSession {
  readonly inputNames: readonly string[];
  run(feeds: Record<string, SessionTensor>): Promise<Record<string, SessionTensor>>;
}

export interface TextTokenizer {
  tokenize(text: string): TokenizedText;
}

export type SessionFactory = (modelPath: string) => Promise<InferenceSession>;
export type Int64TensorFactory = (data: BigInt64Array, dims: readonly [1, number]) => Int64Tensor;

export interface EmbedderOptions {
  modelPath: string;
  tokenizer: TextTokenizer;
  createSession: SessionFactory;
  createInt64Tensor: Int64TensorFactory;
  /** MiniLM-L6-v2 uses 384. Override only for a model with another hidden size. */
  hiddenSize?: number;
}

export interface Embedder {
  embed(text: string): Promise<Float32Array>;
}

const INPUT_NAMES = ['input_ids', 'attention_mask', 'token_type_ids'] as const;

function isThreeDimensional(tensor: SessionTensor | undefined): tensor is SessionTensor {
  return tensor !== undefined && tensor.dims.length === 3;
}

function isArrayLike(data: unknown): data is ArrayLike<unknown> {
  return (
    typeof data === 'object' && data !== null && 'length' in data && typeof data.length === 'number'
  );
}

function selectHiddenState(outputs: Record<string, SessionTensor>): SessionTensor {
  const preferred = outputs.last_hidden_state;
  const selected = isThreeDimensional(preferred)
    ? preferred
    : Object.values(outputs).find(isThreeDimensional);
  if (!selected) throw new Error('Embedding model returned no 3-dimensional hidden state');
  return selected;
}

function poolAndNormalize(
  tensor: SessionTensor,
  attentionMask: number[],
  expectedHiddenSize: number,
): Float32Array {
  const [batchSize, sequenceLength, hiddenSize] = tensor.dims;
  if (
    batchSize !== 1 ||
    sequenceLength !== attentionMask.length ||
    !Number.isInteger(hiddenSize) ||
    hiddenSize <= 0
  ) {
    throw new Error(
      `Invalid hidden-state shape [${tensor.dims.join(', ')}] for ${attentionMask.length} tokens`,
    );
  }
  if (hiddenSize !== expectedHiddenSize) {
    throw new Error(`Expected hidden size ${expectedHiddenSize}, received ${hiddenSize}`);
  }

  const data = tensor.data;
  if (!isArrayLike(data)) throw new Error('Embedding model hidden-state data is not numeric');
  const expectedDataLength = sequenceLength * hiddenSize;
  if (data.length !== expectedDataLength) {
    throw new Error(
      `Hidden-state data length ${data.length} does not match expected ${expectedDataLength}`,
    );
  }

  const pooled = new Float64Array(hiddenSize);
  let tokenCount = 0;
  for (let position = 0; position < sequenceLength; position += 1) {
    if (attentionMask[position] === 0) continue;
    tokenCount += 1;
    const offset = position * hiddenSize;
    for (let hidden = 0; hidden < hiddenSize; hidden += 1) {
      const value = data[offset + hidden];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error('Embedding model returned a non-finite or non-numeric hidden state');
      }
      pooled[hidden] += value;
    }
  }
  if (tokenCount === 0) throw new Error('Cannot pool an embedding with no attended tokens');

  let normSquared = 0;
  for (let hidden = 0; hidden < hiddenSize; hidden += 1) {
    pooled[hidden] /= tokenCount;
    normSquared += pooled[hidden] * pooled[hidden];
  }
  if (!Number.isFinite(normSquared)) throw new Error('Embedding norm is not finite');
  if (normSquared === 0) throw new Error('Cannot normalize a zero embedding vector');

  const norm = Math.sqrt(normSquared);
  const embedding = Float32Array.from(pooled, (value) => value / norm);
  if (embedding.some((value) => !Number.isFinite(value))) {
    throw new Error('Normalized embedding contains a non-finite value');
  }
  return embedding;
}

function validateEncoding(encoding: TokenizedText): void {
  const length = encoding.inputIds.length;
  if (length === 0) throw new Error('Tokenizer returned an empty sequence');
  if (
    encoding.attentionMask.length !== length ||
    encoding.tokenTypeIds.length !== length ||
    encoding.tokens.length !== length
  ) {
    throw new Error('Tokenizer returned sequences with different lengths');
  }

  for (let index = 0; index < length; index += 1) {
    if (!Number.isSafeInteger(encoding.inputIds[index]) || encoding.inputIds[index] < 0) {
      throw new Error(`Invalid token id at position ${index}`);
    }
    if (encoding.attentionMask[index] !== 0 && encoding.attentionMask[index] !== 1) {
      throw new Error(`Invalid attention mask at position ${index}`);
    }
    if (!Number.isSafeInteger(encoding.tokenTypeIds[index])) {
      throw new Error(`Invalid token type id at position ${index}`);
    }
  }
}

function toInt64(values: number[]): BigInt64Array {
  return BigInt64Array.from(values, (value) => BigInt(value));
}

/**
 * Load an injected ONNX session once and return a runtime-independent embedder.
 * The native adapter supplies InferenceSession.create and Tensor construction.
 */
export async function createEmbedder(options: EmbedderOptions): Promise<Embedder> {
  const hiddenSize = options.hiddenSize ?? 384;
  if (!Number.isInteger(hiddenSize) || hiddenSize <= 0) {
    throw new Error('Hidden size must be a positive integer');
  }
  const session = await options.createSession(options.modelPath);

  return {
    async embed(text: string): Promise<Float32Array> {
      const encoding = options.tokenizer.tokenize(text);
      validateEncoding(encoding);

      const values: Record<(typeof INPUT_NAMES)[number], number[]> = {
        input_ids: encoding.inputIds,
        attention_mask: encoding.attentionMask,
        token_type_ids: encoding.tokenTypeIds,
      };
      const supportedNames = new Set(session.inputNames);
      const feeds: Record<string, Int64Tensor> = {};
      for (const name of INPUT_NAMES) {
        if (supportedNames.has(name)) {
          feeds[name] = options.createInt64Tensor(toInt64(values[name]), [1, values[name].length]);
        }
      }
      if (Object.keys(feeds).length === 0) {
        throw new Error('Embedding session exposes none of the required input names');
      }

      const outputs = await session.run(feeds);
      return poolAndNormalize(selectHiddenState(outputs), encoding.attentionMask, hiddenSize);
    },
  };
}
