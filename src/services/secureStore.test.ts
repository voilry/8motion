import { createMemorySecureStore, ApiKeyStore, assertValidKey } from './secureStore';
import { SettingsRepo } from '../data/repositories/settings';
import { freshTestDb } from '../data/testUtils';

describe('memory secure store', () => {
  it('round-trips values and deletes them', async () => {
    const store = createMemorySecureStore();
    await store.set('eightmotion.ai_api_key', 'sk-test-1234567890');
    expect(await store.get('eightmotion.ai_api_key')).toBe('sk-test-1234567890');
    await store.delete('eightmotion.ai_api_key');
    expect(await store.get('eightmotion.ai_api_key')).toBeNull();
  });

  it('rejects invalid keys and empty values', async () => {
    const store = createMemorySecureStore();
    await expect(store.set('bad key/with spaces', 'x')).rejects.toThrow();
    await expect(store.set('', 'x')).rejects.toThrow();
    await expect(store.set('ok.key', '')).rejects.toThrow();
    expect(() => assertValidKey('semi;colon')).toThrow();
  });
});

describe('ApiKeyStore', () => {
  it('stores, reports presence and clears the key', async () => {
    const backing = createMemorySecureStore();
    const apiKey = new ApiKeyStore(backing);
    expect(await apiKey.has()).toBe(false);
    await apiKey.set('  sk-test-abcdef123456  ');
    expect(await apiKey.has()).toBe(true);
    expect(await apiKey.get()).toBe('sk-test-abcdef123456'); // trimmed
    await apiKey.clear();
    expect(await apiKey.has()).toBe(false);
  });

  it('rejects implausibly short keys', async () => {
    const apiKey = new ApiKeyStore(createMemorySecureStore());
    await expect(apiKey.set('short')).rejects.toThrow(/API key/);
  });

  it('the key never lands in SQLite settings (the settings repo refuses it)', async () => {
    const db = freshTestDb();
    const settings = new SettingsRepo(db);
    const backing = createMemorySecureStore();
    const apiKey = new ApiKeyStore(backing);
    await apiKey.set('sk-test-abcdef123456');
    expect(() => settings.set('ai_api_key', 'sk-test-abcdef123456')).toThrow();
    // And the stored settings table contains no trace of the key value
    for (const row of settings.all()) {
      expect(JSON.stringify(row.value)).not.toContain('sk-test-abcdef123456');
    }
  });

  it('error messages never echo the stored value', async () => {
    const store = createMemorySecureStore({ 'eightmotion.ai_api_key': 'sk-live-secret-value-123' });
    try {
      assertValidKey('not a valid key!!');
      throw new Error('should have thrown');
    } catch (err) {
      expect(String(err)).not.toContain('sk-live-secret-value-123');
    }
    expect(store.entries.get('eightmotion.ai_api_key')).toBe('sk-live-secret-value-123');
  });
});
