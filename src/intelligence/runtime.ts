import { File } from 'expo-file-system';
import { InferenceSession as OrtInferenceSession, Tensor } from 'onnxruntime-react-native';
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import type { MemoryFs } from '../ai/memory/fs';
import { logger } from '../services/logger';
import { prepareBundledModel } from './nativeAssets';
import { MODEL_DIMENSIONS, MODEL_VERSION } from './model';
import {
  createEmbedder,
  type InferenceSession,
  type Int64Tensor,
  type SessionTensor,
} from './session';
import { createIntelligence } from './service';
import { WordPieceTokenizer } from './tokenizer';
import type { Intelligence, TextEmbedder } from './types';

async function loadNativeEmbedder(): Promise<TextEmbedder> {
  const paths = await prepareBundledModel();
  const vocab = await new File(paths.vocabPath).text();
  const tokenizer = new WordPieceTokenizer(vocab);
  const embedder = await createEmbedder({
    modelPath: paths.modelPath,
    tokenizer,
    hiddenSize: MODEL_DIMENSIONS,
    createSession: async (modelPath): Promise<InferenceSession> => {
      const session = await OrtInferenceSession.create(modelPath, {
        executionProviders: ['cpu'],
        intraOpNumThreads: 2,
        interOpNumThreads: 1,
        graphOptimizationLevel: 'all',
      });
      return {
        inputNames: session.inputNames,
        run: async (feeds) =>
          (await session.run(feeds as never)) as unknown as Record<string, SessionTensor>,
      };
    },
    createInt64Tensor: (data, dims): Int64Tensor =>
      new Tensor('int64', data, [...dims]) as unknown as Int64Tensor,
  });
  return { modelVersion: MODEL_VERSION, embed: (text) => embedder.embed(text) };
}

const instances = new WeakMap<SqlDatabase, Intelligence>();

/** One lazy ORT session and one version-maintenance queue per open database. */
export function nativeIntelligence(db: SqlDatabase, fs: MemoryFs): Intelligence {
  const existing = instances.get(db);
  if (existing) return existing;
  const intelligence = createIntelligence({
    db,
    fs,
    loadEmbedder: loadNativeEmbedder,
    enabled: () => new SettingsRepo(db).get<boolean>('local_embeddings_enabled') !== false,
    onError: (error) =>
      logger.warn('intelligence', 'using lexical fallback', { error: String(error) }),
  });
  instances.set(db, intelligence);
  return intelligence;
}
