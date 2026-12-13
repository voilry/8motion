import { runAgent, type AgentRunInput } from './loop';
import type { ChatRequest, ChatResult } from '../provider/types';

const usage = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };
const result = (partial: Partial<ChatResult>): ChatResult => ({
  content: null,
  toolCalls: [],
  finishReason: 'stop',
  usage,
  model: 'fake-model',
  ...partial,
});

/** Scripted provider: pops one response per call; records requests. */
function fakeProvider(script: Array<Partial<ChatResult>>) {
  const calls: ChatRequest[] = [];
  let i = 0;
  const provider = {
    chat: async (req: ChatRequest): Promise<ChatResult> => {
      calls.push(req);
      const next = script[Math.min(i, script.length - 1)]!;
      i += 1;
      return result(next);
    },
  };
  return { provider, calls };
}

const readFileTool = {
  name: 'read_file',
  description: 'Read a memory file',
  parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  handler: async (args: Record<string, unknown>) => ({
    path: args.path,
    content: 'file body',
  }),
};

const failingTool = {
  name: 'explode',
  description: 'Always throws',
  parameters: { type: 'object', properties: {} },
  handler: async () => {
    throw new Error('boom');
  },
};

const baseInput = (overrides: Partial<AgentRunInput>): AgentRunInput => ({
  provider: { chat: async () => result({}) },
  systemPrompt: 'SYSTEM',
  userMessage: 'USER',
  tools: [readFileTool],
  terminalTool: 'submit_plan',
  ...overrides,
});

describe('runAgent', () => {
  it('runs tool calls then accepts the terminal submission', async () => {
    const { provider, calls } = fakeProvider([
      { toolCalls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.md"}' } }], finishReason: 'tool_calls' },
      { toolCalls: [{ id: 'c2', type: 'function', function: { name: 'submit_plan', arguments: '{"ok":true}' } }], finishReason: 'tool_calls' },
    ]);
    const run = await runAgent(baseInput({ provider }));
    expect(run.status).toBe('submitted');
    if (run.status === 'submitted') {
      expect(run.submission).toEqual({ ok: true });
      expect(run.steps).toBe(2);
      expect(run.usage.totalTokens).toBe(30);
    }
    // tool result must have been appended as a tool message
    const toolMsgs = run.transcript.filter((m) => m.role === 'tool');
    expect(toolMsgs).toHaveLength(1);
    expect(toolMsgs[0]!.content).toContain('file body');
    // system + user + assistant + tool + assistant + (terminal is not appended as tool msg)
    expect(calls).toHaveLength(2);
  });

  it('feeds tool errors back to the model instead of throwing', async () => {
    const { provider } = fakeProvider([
      { toolCalls: [{ id: 'c1', type: 'function', function: { name: 'explode', arguments: '{}' } }] },
      { toolCalls: [{ id: 'c2', type: 'function', function: { name: 'submit_plan', arguments: '{"ok":true}' } }] },
    ]);
    const run = await runAgent(baseInput({ provider, tools: [failingTool] }));
    expect(run.status).toBe('submitted');
    const toolMsg = run.transcript.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain('boom');
    expect(toolMsg?.content).toContain('Fix the call');
  });

  it('feeds unknown tools back as an error listing the available ones', async () => {
    const { provider } = fakeProvider([
      { toolCalls: [{ id: 'c1', type: 'function', function: { name: 'nuke', arguments: '{}' } }] },
      { toolCalls: [{ id: 'c2', type: 'function', function: { name: 'submit_plan', arguments: '{"ok":1}' } }] },
    ]);
    const run = await runAgent(baseInput({ provider }));
    const toolMsg = run.transcript.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain('Unknown tool');
    expect(toolMsg?.content).toContain('read_file');
    expect(run.status).toBe('submitted');
  });

  it('feeds malformed JSON arguments back as an error', async () => {
    const { provider } = fakeProvider([
      { toolCalls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{nope' } }] },
      { toolCalls: [{ id: 'c2', type: 'function', function: { name: 'submit_plan', arguments: '{}' } }] },
    ]);
    const run = await runAgent(baseInput({ provider }));
    const toolMsg = run.transcript.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain('not valid JSON');
  });

  it('rejects an invalid terminal submission and lets the model fix it', async () => {
    const validate = (args: Record<string, unknown>) =>
      typeof args.plan === 'string' && args.plan.length > 0
        ? { ok: true as const }
        : { ok: false as const, errors: ['plan must be a non-empty string'] };
    const { provider } = fakeProvider([
      { toolCalls: [{ id: 'c1', type: 'function', function: { name: 'submit_plan', arguments: '{}' } }] },
      { toolCalls: [{ id: 'c2', type: 'function', function: { name: 'submit_plan', arguments: '{"plan":"do the thing"}' } }] },
    ]);
    const run = await runAgent(baseInput({ provider, validateTerminal: validate }));
    expect(run.status).toBe('submitted');
    const toolMsg = run.transcript.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain('plan must be a non-empty string');
    if (run.status === 'submitted') expect(run.submission).toEqual({ plan: 'do the thing' });
  });

  it('stops at the step limit when the model never terminates', async () => {
    const { provider } = fakeProvider([
      { toolCalls: [{ id: 'c', type: 'function', function: { name: 'read_file', arguments: '{"path":"x"}' } }] },
    ]);
    const run = await runAgent(baseInput({ provider, maxSteps: 3 }));
    expect(run.status).toBe('step_limit');
    expect(run.steps).toBe(3);
    expect(run.usage.totalTokens).toBe(45);
  });

  it('returns stopped when the model answers with prose instead of tools', async () => {
    const { provider } = fakeProvider([{ content: 'I cannot plan today.', finishReason: 'stop' }]);
    const run = await runAgent(baseInput({ provider }));
    expect(run.status).toBe('stopped');
    if (run.status === 'stopped') expect(run.content).toContain('cannot plan');
  });
});
