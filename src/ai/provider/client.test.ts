import { ChatProvider, testConnection, type FetchLike } from './client';
import { ProviderError } from './types';

const config = {
  baseUrl: 'https://api.example.com',
  apiKey: 'sk-test-secret-123456',
  model: 'test-model',
  maxRetries: 2,
  timeoutMs: 200,
};

const okBody = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    model: 'test-model',
    choices: [
      {
        message: { role: 'assistant', content: '{"ok":true}' },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    ...overrides,
  });

const res = (status: number, body: string) => ({
  status,
  text: async () => body,
});

const noSleep = () => Promise.resolve();
const instantRandom = () => 0;

function fetchReturning(...responses: Array<{ status: number; text: string }>): {
  fetchFn: FetchLike;
  calls: Array<{ url: string; body: string; headers: Record<string, string> }>;
} {
  const calls: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
  let i = 0;
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, body: init.body, headers: init.headers });
    const next = responses[Math.min(i, responses.length - 1)]!;
    i += 1;
    return res(next.status, next.text);
  };
  return { fetchFn, calls };
}

describe('ChatProvider', () => {
  it('normalizes a bare host to /v1 and posts auth header + body', async () => {
    const { fetchFn, calls } = fetchReturning({ status: 200, text: okBody() });
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep, random: instantRandom });
    const result = await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });

    expect(calls[0]!.url).toBe('https://api.example.com/v1/chat/completions');
    expect(calls[0]!.headers['authorization']).toBe('Bearer sk-test-secret-123456');
    expect(result.content).toBe('{"ok":true}');
    expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    expect(result.finishReason).toBe('stop');
  });

  it('keeps an existing /vN suffix', async () => {
    const { fetchFn, calls } = fetchReturning({ status: 200, text: okBody() });
    const provider = new ChatProvider(
      { ...config, baseUrl: 'https://gw.example.com/v2/' },
      { fetchFn, sleep: noSleep },
    );
    await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(calls[0]!.url).toBe('https://gw.example.com/v2/chat/completions');
  });

  it('sends response_format only when supported', async () => {
    const { fetchFn, calls } = fetchReturning({ status: 200, text: okBody() }, { status: 200, text: okBody() });
    const req = {
      messages: [{ role: 'user' as const, content: 'hi' }],
      responseFormat: { name: 'plan', schema: { type: 'object' } },
    };
    const p1 = new ChatProvider(config, { fetchFn, sleep: noSleep });
    await p1.chat(req);
    expect(JSON.parse(calls[0]!.body).response_format.json_schema.name).toBe('plan');

    const p2 = new ChatProvider({ ...config, supportsJsonSchema: false }, { fetchFn, sleep: noSleep });
    await p2.chat(req);
    expect(JSON.parse(calls[1]!.body).response_format).toBeUndefined();
  });

  it('passes tool calls through', async () => {
    const body = okBody({
      choices: [
        {
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              { id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.md"}' } },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
    });
    const { fetchFn } = fetchReturning({ status: 200, text: body });
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep });
    const result = await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]!.function.name).toBe('read_file');
    expect(result.toolCalls[0]!.function.arguments).toBe('{"path":"a.md"}');
    expect(result.finishReason).toBe('tool_calls');
  });

  it('retries 429 with backoff and succeeds', async () => {
    const { fetchFn, calls } = fetchReturning(
      { status: 429, text: '{"error":{"message":"slow down"}}' },
      { status: 200, text: okBody() },
    );
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep, random: instantRandom });
    const result = await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.content).toBe('{"ok":true}');
    expect(calls).toHaveLength(2);
  });

  it('gives up after maxRetries on persistent 5xx', async () => {
    const { fetchFn, calls } = fetchReturning(
      { status: 500, text: 'oops' },
      { status: 500, text: 'oops' },
      { status: 500, text: 'oops' },
    );
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep, random: instantRandom });
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({
      name: 'ProviderError',
      kind: 'server',
    });
    expect(calls).toHaveLength(3); // 1 + 2 retries
  });

  it('does not retry 4xx auth failures', async () => {
    const { fetchFn, calls } = fetchReturning({ status: 401, text: '{"error":{"message":"bad key"}}' });
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep });
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({
      kind: 'auth',
      retryable: false,
    });
    expect(calls).toHaveLength(1);
  });

  it('times out slow providers and marks it retryable', async () => {
    const hangingFetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const provider = new ChatProvider(
      { ...config, timeoutMs: 30, maxRetries: 0 },
      { fetchFn: hangingFetch, sleep: noSleep },
    );
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({
      kind: 'timeout',
      retryable: true,
    });
  });

  it('rejects non-JSON success bodies', async () => {
    const { fetchFn } = fetchReturning({ status: 200, text: '<html>oops</html>' });
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep });
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('rejects responses without choices', async () => {
    const { fetchFn } = fetchReturning({ status: 200, text: '{"choices":[]}' });
    const provider = new ChatProvider(config, { fetchFn, sleep: noSleep });
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('redacts the api key from thrown error messages', async () => {
    const leakingFetch: FetchLike = async () => {
      throw new Error(`connect failed for key sk-test-secret-123456`);
    };
    const provider = new ChatProvider({ ...config, maxRetries: 0 }, { fetchFn: leakingFetch });
    try {
      await provider.chat({ messages: [{ role: 'user', content: 'hi' }] });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as Error).message).not.toContain('sk-test-secret-123456');
    }
  });
});

describe('testConnection', () => {
  it('reports ok with latency on success', async () => {
    const { fetchFn } = fetchReturning({ status: 200, text: okBody() });
    const result = await testConnection(config, { fetchFn, sleep: noSleep });
    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.model).toBe('test-model');
  });

  it('reports the error without leaking the key', async () => {
    const { fetchFn } = fetchReturning({ status: 401, text: '{"error":{"message":"bad key sk-test-secret-123456"}}' });
    const result = await testConnection(config, { fetchFn, sleep: noSleep });
    expect(result.ok).toBe(false);
    expect(result.error).not.toContain('sk-test-secret-123456');
  });
});
