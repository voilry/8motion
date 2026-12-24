/**
 * Privacy audit evidence (T11.7): outbound AI payloads never include raw
 * package names or raw app lists, the API key stays in the Authorization
 * header (never the body or logs), and exports never read the secure store.
 */
import { buildDigest } from './digest';
import { buildUserMessage } from './prompts/user';
import { buildSnapshot } from './prompts/snapshot';
import { ChatProvider, type FetchLike } from './provider/client';
import type { ProgressRow } from '../data/repositories/progress';
import type { WalletBalances } from '../state/walletStore';
import { createMemorySecureStore, ApiKeyStore } from '../services/secureStore';
import { logger } from '../services/logger';
import { createInMemoryFs } from './memory/fs';
import { freshTestDb } from '../data/testUtils';
import { exportUserData } from '../services/dataPortability';

const API_KEY = 'sk-audit-secret-123456789';
const PACKAGE_NAMES = ['com.instagram.android', 'com.google.android.youtube', 'com.tiktok'];

describe('outbound AI payload privacy', () => {
  it('filters package-shaped usage inputs through the category allowlist', () => {
    const digest = buildDigest({
      date: '2026-03-16',
      daysMissed: 0,
      outcomes: [],
      usage: [
        ...PACKAGE_NAMES.map((category) => ({ category, minutes: 90 })),
        { category: 'social', minutes: 25 },
      ],
      usageOptedIn: true,
    });
    expect(digest).toContain('usage (opt-in): social 25m');
    for (const pkg of PACKAGE_NAMES) {
      expect(digest).not.toContain(pkg);
    }
    expect(digest).not.toMatch(/instagram|youtube|tiktok/i);
  });

  it('assembles a user message without package names when given a filtered digest', () => {
    const digest = buildDigest({
      date: '2026-03-16',
      daysMissed: 0,
      outcomes: [],
      usage: [{ category: 'com.tiktok', minutes: 40 }, { category: 'video', minutes: 40 }],
      usageOptedIn: true,
    });
    const progress = {
      level: 3,
      xpIntoLevel: 20,
      totalBankedXp: 120,
      streak: 2,
      bestStreak: 4,
      shields: 1,
      mode: 'standard',
      worldPhase: 'normal',
      weeksSinceStat: 0,
      keyQuestsSinceKey: 1,
      modeLockedUntil: null,
    } as unknown as ProgressRow;
    const wallet: WalletBalances = { xp: 120, gold: 30, keys: 1, shards: 0 };
    const snapshot = buildSnapshot({ progress, wallet, day: null });
    const message = buildUserMessage({
      task: 'Plan tomorrow (2026-03-17).',
      map: '# MAP\nuser/letter.md — the letter',
      snapshot,
      digest,
    });
    expect(message).toContain('video 40m');
    for (const pkg of PACKAGE_NAMES) expect(message).not.toContain(pkg);
  });

  it('sends the key only in the Authorization header, never the body, error or logger', async () => {
    const calls: Array<{ headers: Record<string, string>; body: string }> = [];
    const fetchFn: FetchLike = async (_url, init) => {
      calls.push({ headers: init.headers, body: init.body });
      throw new Error(`request failed while using ${API_KEY}`);
    };
    const provider = new ChatProvider(
      {
        baseUrl: 'https://api.example.com',
        apiKey: API_KEY,
        model: 'test-model',
        maxRetries: 0,
        timeoutMs: 200,
      },
      { fetchFn, sleep: async () => undefined },
    );
    let thrown: Error | null = null;
    try {
      await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });
    } catch (err) {
      thrown = err as Error;
    }
    expect(thrown).not.toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(calls[0]!.body).not.toContain(API_KEY);
    expect(thrown!.message).not.toContain(API_KEY);

    logger.clear();
    logger.warn('audit', 'provider request failed', { error: String(thrown) });
    expect(logger.exportText()).not.toContain(API_KEY);
  });

  it('exports tables and memory without reading the secure store', async () => {
    const store = createMemorySecureStore();
    await new ApiKeyStore(store).set(API_KEY);
    const get = jest.spyOn(store, 'get');
    const fs = createInMemoryFs();
    await fs.write('user/letter.md', 'personal note');
    const exported = await exportUserData(freshTestDb(), fs);
    const json = JSON.stringify(exported);
    expect(get).not.toHaveBeenCalled();
    expect(json).not.toContain(API_KEY);
    expect(json).not.toContain('ai_api_key');
    expect(json).toContain('personal note');
  });
});
