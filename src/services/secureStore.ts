/**
 * Secure store wrapper — the only path to the AI API key.
 *
 * Rules:
 * - The key value is NEVER written to SQLite, logs, or exports. The settings
 *   repository refuses secret-looking keys; this module is the sanctioned
 *   home for them.
 * - Error messages never echo the stored value.
 * - Tests use MemorySecureStore; production uses ExpoSecureStore.
 */

export interface SecureStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Keys must match expo-secure-store's allowed charset [A-Za-z0-9._-]. */
const KEY_PATTERN = /^[A-Za-z0-9._-]{1,120}$/;

export function assertValidKey(key: string): void {
  if (!KEY_PATTERN.test(key)) {
    throw new Error(
      `Invalid secure-store key: ${JSON.stringify(key.slice(0, 16))}. Keys allow A-Z a-z 0-9 . _ - (max 120 chars).`,
    );
  }
}

/** Production implementation backed by expo-secure-store (Android keystore). */
export function createExpoSecureStore(): SecureStore {
  // Lazy require so tests and non-native environments never touch the native module.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    async get(key) {
      assertValidKey(key);
      return SecureStore.getItemAsync(key);
    },
    async set(key, value) {
      assertValidKey(key);
      if (typeof value !== 'string' || value.length === 0) {
        throw new Error('SecureStore values must be non-empty strings.');
      }
      await SecureStore.setItemAsync(key, value);
    },
    async delete(key) {
      assertValidKey(key);
      await SecureStore.deleteItemAsync(key);
    },
  };
}

/** In-memory implementation for tests and Node-side tooling. */
export function createMemorySecureStore(initial: Record<string, string> = {}): SecureStore & {
  /** Test access: raw entries. Never log these. */
  readonly entries: Map<string, string>;
} {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    async get(key) {
      assertValidKey(key);
      return entries.has(key) ? entries.get(key)! : null;
    },
    async set(key, value) {
      assertValidKey(key);
      if (typeof value !== 'string' || value.length === 0) {
        throw new Error('SecureStore values must be non-empty strings.');
      }
      entries.set(key, value);
    },
    async delete(key) {
      assertValidKey(key);
      entries.delete(key);
    },
  };
}

/** The one and only API key slot. Values are trimmed; empties are rejected. */
const AI_API_KEY = 'eightmotion.ai_api_key';

export class ApiKeyStore {
  constructor(private readonly store: SecureStore) {}

  async get(): Promise<string | null> {
    return this.store.get(AI_API_KEY);
  }

  /** Presence check that never loads the value into a caller's hands. */
  async has(): Promise<boolean> {
    return (await this.store.get(AI_API_KEY)) !== null;
  }

  async set(value: string): Promise<void> {
    const trimmed = value.trim();
    if (trimmed.length < 8) {
      // Keys are long opaque strings; reject obvious mistakes before storing.
      throw new Error('That does not look like an API key.');
    }
    await this.store.set(AI_API_KEY, trimmed);
  }

  async clear(): Promise<void> {
    await this.store.delete(AI_API_KEY);
  }
}
