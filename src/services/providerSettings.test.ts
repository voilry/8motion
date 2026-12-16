import { freshTestDb } from '../data/testUtils';
import { createMemorySecureStore } from './secureStore';
import {
  clearStoredApiKey,
  readProviderStatus,
  saveProviderConfiguration,
} from './providerSettings';

const config = {
  provider: 'live' as const,
  baseUrl: 'https://api.example.com/v1',
  model: 'model-name',
  apiKey: 'test-key-that-is-long-enough',
};

describe('provider settings', () => {
  it('defaults to mock without claiming a configured key', async () => {
    const db = freshTestDb();
    const store = createMemorySecureStore();
    await expect(readProviderStatus(db, store)).resolves.toEqual({
      provider: 'mock',
      baseUrl: '',
      model: '',
      hasKey: false,
      liveReady: false,
    });
  });

  it('stores non-secret configuration in SQLite and the key in secure storage', async () => {
    const db = freshTestDb();
    const store = createMemorySecureStore();
    const saved = await saveProviderConfiguration(db, store, config);

    expect(saved).toMatchObject({
      provider: 'live',
      baseUrl: config.baseUrl,
      model: config.model,
      hasKey: true,
      liveReady: true,
    });
    expect(db.all("SELECT value_json FROM settings WHERE key LIKE '%key%'")).toEqual([]);
    await expect(readProviderStatus(db, store)).resolves.toMatchObject({ hasKey: true });
  });

  it('rejects an invalid live URL before changing saved settings', async () => {
    const db = freshTestDb();
    const store = createMemorySecureStore();
    await expect(
      saveProviderConfiguration(db, store, { ...config, baseUrl: 'not-a-url' }),
    ).rejects.toThrow('Base URL');
    await expect(readProviderStatus(db, store)).resolves.toMatchObject({ provider: 'mock' });
  });

  it('can clear only the secure key while retaining non-secret choices', async () => {
    const db = freshTestDb();
    const store = createMemorySecureStore();
    await saveProviderConfiguration(db, store, config);
    await clearStoredApiKey(store);
    const status = await readProviderStatus(db, store);
    expect(status.baseUrl).toBe(config.baseUrl);
    expect(status.hasKey).toBe(false);
    expect(status.liveReady).toBe(false);
  });
});
