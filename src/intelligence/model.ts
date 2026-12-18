import manifest from '../../assets/models/manifest.json';

/** The only model version whose vectors may be compared with MiniLM rows. */
export const MODEL_VERSION = manifest.version as string;
export const MODEL_DIMENSIONS = manifest.dimensions as number;
export const MODEL_MAX_TOKENS = manifest.maxTokens as number;
export const MODEL_MANIFEST = manifest;
export const LEXICAL_MODEL_VERSION = 'lexical-v1';
export const EMBEDDING_VERSION_META_KEY = 'intelligence_model_version';

export interface ModelFileSpec {
  name: string;
  bytes: number;
  sha256: string;
}

export interface PreparedModelPaths {
  modelPath: string;
  vocabPath: string;
}
