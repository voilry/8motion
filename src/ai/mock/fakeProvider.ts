/**
 * Scripted fake provider for tests: plays back a fixed list of responses
 * (or errors), recording every request. Deterministic and offline.
 */
import type { ChatRequest, ChatResult } from '../provider/types';

export const FAKE_USAGE = { promptTokens: 10, completionTokens: 5, totalTokens: 15 } as const;

export const fakeResult = (partial: Partial<ChatResult> = {}): ChatResult => ({
  content: null,
  toolCalls: [],
  finishReason: 'stop',
  usage: { ...FAKE_USAGE },
  model: 'fake-model',
  ...partial,
});

export const fakeToolCall = (name: string, args: unknown, id = 'call_1') => ({
  id,
  type: 'function' as const,
  function: { name, arguments: JSON.stringify(args) },
});

export function createFakeProvider(script: Array<Partial<ChatResult> | Error>) {
  const calls: ChatRequest[] = [];
  let i = 0;
  return {
    calls,
    chat: async (req: ChatRequest): Promise<ChatResult> => {
      calls.push(req);
      const next = script[Math.min(i, script.length - 1)]!;
      i += 1;
      if (next instanceof Error) throw next;
      return fakeResult(next);
    },
  };
}
