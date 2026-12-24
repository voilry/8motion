/**
 * Settings-screen provider configuration and connectivity checks.
 *
 * The key is accepted only long enough to write to the secure store. It is
 * never returned to the UI and never touches the SQLite settings table.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { ApiKeyStore, type SecureStore } from './secureStore';
import { testConnection, type ProviderTestErrorCode } from '../ai/provider/client';

export type AiProviderKind = 'mock' | 'live';

export interface AiProviderStatus {
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  liveReady: boolean;
}

export interface SaveProviderInput {
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
  /** Omit to keep the existing key. Empty string explicitly removes it. */
  apiKey?: string;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  model?: string;
  error?: string;
  errorCode?: ProviderTestErrorCode;
}

export async function readProviderStatus(
  db: SqlDatabase,
  store: SecureStore,
): Promise<AiProviderStatus> {
  const settings = new SettingsRepo(db);
  const provider = settings.get<string>('ai_provider') === 'live' ? 'live' : 'mock';
  const baseUrl = settings.get<string>('ai_base_url') ?? '';
  const model = settings.get<string>('ai_model') ?? '';
  const apiKeyStore = new ApiKeyStore(store);
  const hasKey = await apiKeyStore.has();
  return {
    provider,
    baseUrl,
    model,
    hasKey,
    liveReady: isValidBaseUrl(baseUrl) && model.trim().length > 0 && hasKey,
  };
}

export async function saveProviderConfiguration(
  db: SqlDatabase,
  store: SecureStore,
  input: SaveProviderInput,
): Promise<AiProviderStatus> {
  const provider = input.provider === 'live' ? 'live' : 'mock';
  const baseUrl = input.baseUrl.trim();
  const model = input.model.trim();
  if (provider === 'live' && !isValidBaseUrl(baseUrl)) {
    throw new Error('Base URL must start with http:// or https://.');
  }
  if (provider === 'live' && !model) {
    throw new Error('Model name is required for a live provider.');
  }

  const apiKeyStore = new ApiKeyStore(store);
  if (input.apiKey !== undefined) {
    const trimmed = input.apiKey.trim();
    if (trimmed.length === 0) await apiKeyStore.clear();
    else await apiKeyStore.set(trimmed);
  }

  const settings = new SettingsRepo(db);
  settings.set('ai_provider', provider);
  settings.set('ai_base_url', baseUrl);
  settings.set('ai_model', model);
  // A failed configuration must fall back loudly at runtime, never silently.
  settings.delete('ai_provider_error');
  return readProviderStatus(db, store);
}

export async function testProviderConnection(
  store: SecureStore,
  config: { baseUrl: string; model: string },
): Promise<ProviderTestResult> {
  const baseUrl = config.baseUrl.trim();
  const model = config.model.trim();
  if (!isValidBaseUrl(baseUrl))
    return {
      ok: false,
      error: 'Base URL must start with http:// or https://.',
      errorCode: 'bad_request',
    };
  if (!model) return { ok: false, error: 'Model name is required.', errorCode: 'bad_request' };
  const key = await new ApiKeyStore(store).get();
  if (!key) return { ok: false, error: 'No API key stored.', errorCode: 'auth' };
  return testConnection({ baseUrl, model, apiKey: key });
}

export async function clearStoredApiKey(store: SecureStore): Promise<void> {
  await new ApiKeyStore(store).clear();
}

export function isValidBaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}
