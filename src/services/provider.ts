/**
 * Which provider the app talks to. `mock` (default) plays the whole game
 * offline; `live` uses an OpenAI-compatible endpoint with a key from the
 * secure store. Falls back to mock when live is selected but misconfigured,
 * and says so via the returned reason so the UI can notice.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { ApiKeyStore, createExpoSecureStore } from './secureStore';
import { ChatProvider } from '../ai/provider/client';
import { mockProvider } from '../ai/mock/mockProvider';
import type { ChatClient } from '../ai/agent/loop';
import { logger } from './logger';

export interface ConfiguredProvider {
  client: ChatClient;
  kind: 'mock' | 'live';
  /** Why we fell back to mock, when we did. */
  fallbackReason?: string;
}

export async function configuredProvider(db: SqlDatabase): Promise<ConfiguredProvider> {
  const settings = new SettingsRepo(db);
  const wanted = settings.get<string>('ai_provider') ?? 'mock';
  if (wanted !== 'live') {
    return { client: mockProvider, kind: 'mock' };
  }
  const baseUrl = settings.get<string>('ai_base_url');
  const model = settings.get<string>('ai_model');
  const key = await new ApiKeyStore(createExpoSecureStore()).get();
  if (!baseUrl || !model || !key) {
    logger.warn('provider', 'live provider selected but not configured; falling back to mock');
    return { client: mockProvider, kind: 'mock', fallbackReason: 'not_configured' };
  }
  return { client: new ChatProvider({ baseUrl, model, apiKey: key }), kind: 'live' };
}
