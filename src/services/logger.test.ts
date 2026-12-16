import { createLogger } from './logger';

const SECRET = 'sk-test-abcdef1234567890';

describe('ring buffer', () => {
  it('keeps only the last N entries', () => {
    const log = createLogger(5);
    for (let i = 0; i < 8; i++) log.info('test', `msg ${i}`);
    const entries = log.recent();
    expect(entries).toHaveLength(5);
    expect(entries[0]!.message).toBe('msg 3');
    expect(entries[4]!.message).toBe('msg 7');
  });

  it('clear empties the buffer', () => {
    const log = createLogger(3);
    log.warn('t', 'hello');
    log.clear();
    expect(log.recent()).toEqual([]);
  });
});

describe('redaction', () => {
  it('redacts keys in message strings', () => {
    const log = createLogger();
    log.info('ai', `calling provider with ${SECRET} now`);
    expect(log.recent()[0]!.message).not.toContain(SECRET);
    expect(log.recent()[0]!.message).toContain('[REDACTED]');
  });

  it('redacts bearer headers and JWTs', () => {
    const log = createLogger();
    log.info('ai', 'Authorization: Bearer abcdefgh12345678');
    log.info(
      'ai',
      'token eyJhbGciOi.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQss5c',
    );
    const [a, b] = log.recent();
    expect(a!.message).not.toContain('abcdefgh12345678');
    expect(b!.message).not.toContain('eyJhbGciOi');
  });

  it('redacts sensitive meta keys regardless of value shape', () => {
    const log = createLogger();
    log.info('ai', 'request', {
      apiKey: 'raw-value-here',
      password: 'hunter2hunter2',
      nested: { authorization: 'Bearer xyzxyzxyz', note: 'safe to keep' },
      list: [{ token: 'abc123456789' }],
    });
    const meta = log.recent()[0]!.meta as any;
    expect(meta.apiKey).toBe('[REDACTED]');
    expect(meta.password).toBe('[REDACTED]');
    expect(meta.nested.authorization).toBe('[REDACTED]');
    expect(meta.nested.note).toBe('safe to keep');
    expect(meta.list[0].token).toBe('[REDACTED]');
  });

  it('redacts secret-looking strings inside meta values', () => {
    const log = createLogger();
    log.info('ai', 'response', { body: `your key is ${SECRET} keep it safe` });
    const meta = log.recent()[0]!.meta as any;
    expect(meta.body).not.toContain(SECRET);
  });

  it('redacts Error messages', () => {
    const log = createLogger();
    log.error('ai', 'request failed', new Error(`401 with key ${SECRET}`));
    const meta = log.recent()[0]!.meta as any;
    expect(meta.message).not.toContain(SECRET);
  });

  it('exportText contains only redacted data', () => {
    const log = createLogger();
    log.info('ai', `request with ${SECRET}`, { apiKey: SECRET });
    const dump = log.exportText();
    expect(dump).not.toContain(SECRET);
    expect(dump).toContain('[REDACTED]');
  });

  it('caps oversized arrays and deep objects', () => {
    const log = createLogger();
    const deep: any = {};
    let cur = deep;
    for (let i = 0; i < 10; i++) {
      cur.next = {};
      cur = cur.next;
    }
    log.info('t', 'deep', deep);
    const meta = log.recent()[0]!.meta as any;
    expect(JSON.stringify(meta)).toContain('[object]');
  });
});
