/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs static asset module IDs. */
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import {
  MODEL_MANIFEST,
  MODEL_VERSION,
  type ModelFileSpec,
  type PreparedModelPaths,
} from './model';

const MODEL_ASSET = require('../../assets/models/minilm-l6-v2-int8.onnx') as number;
const VOCAB_ASSET = require('../../assets/models/vocab.txt') as number;

async function verifyFile(file: File, spec: ModelFileSpec): Promise<void> {
  if (!file.exists) throw new Error(`Bundled model file is missing: ${spec.name}`);
  if (file.size !== spec.bytes) {
    throw new Error(`Bundled model file has the wrong size: ${spec.name}`);
  }
  const digest = await file.digest('SHA-256');
  if (digest.toLowerCase() !== spec.sha256) {
    throw new Error(`Bundled model file failed its integrity check: ${spec.name}`);
  }
}

async function copyVerifiedAsset(
  root: Directory,
  moduleId: number,
  spec: ModelFileSpec,
): Promise<File> {
  const destination = new File(root, spec.name);
  if (destination.exists) {
    try {
      await verifyFile(destination, spec);
      return destination;
    } catch {
      destination.delete();
    }
  }

  const asset = await Asset.fromModule(moduleId).downloadAsync();
  if (!asset.localUri) throw new Error(`Bundled asset has no local file: ${spec.name}`);
  const source = new File(asset.localUri);
  await verifyFile(source, spec);

  // Verify a complete staging copy before replacing a known-good destination.
  const staging = new File(root, `${spec.name}.staging`);
  if (staging.exists) staging.delete();
  try {
    await source.copy(staging);
    await verifyFile(staging, spec);
    if (destination.exists) destination.delete();
    await staging.move(destination);
    await verifyFile(destination, spec);
    return destination;
  } catch (error) {
    if (staging.exists) staging.delete();
    throw error;
  }
}

async function prepare(): Promise<PreparedModelPaths> {
  const root = new Directory(Paths.document, 'models', MODEL_VERSION);
  root.create({ intermediates: true, idempotent: true });
  const [model, vocab] = await Promise.all([
    copyVerifiedAsset(root, MODEL_ASSET, MODEL_MANIFEST.files.model),
    copyVerifiedAsset(root, VOCAB_ASSET, MODEL_MANIFEST.files.vocab),
  ]);
  return { modelPath: model.uri, vocabPath: vocab.uri };
}

let pending: Promise<PreparedModelPaths> | null = null;

/** Copy once per process/model version; existing files are verified before reuse. */
export function prepareBundledModel(): Promise<PreparedModelPaths> {
  pending ??= prepare().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
