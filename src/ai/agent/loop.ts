/**
 * Generic tool-calling agent loop.
 *
 * The model gets tools; the terminal tool ends the run. Properties:
 * - hard step cap (default 12) so a confused model cannot loop forever;
 * - tool errors are returned to the model as tool messages it can act on,
 *   never thrown (except provider errors, which propagate as ProviderError);
 * - malformed tool-call arguments are fed back the same way;
 * - the terminal tool's arguments are validated before the run is accepted —
 *   an invalid submission is an error message, not a crash.
 */
import type {
  ChatMessage,
  ChatRequest,
  ChatResult,
  ChatUsage,
  ToolCall,
  ToolSpec,
} from '../provider/types';

/** Structural subset of ChatProvider — tests inject a scripted fake. */
export interface ChatClient {
  chat(request: ChatRequest): Promise<ChatResult>;
}

export interface ToolContext {
  /** Opaque bag the orchestrator passes through to tool handlers. */
  [key: string]: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
  handler: (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;
}

export type SubmissionValidation = { ok: true } | { ok: false; errors: string[] };

export interface AgentRunInput {
  provider: ChatClient;
  systemPrompt: string;
  userMessage: string;
  /** Non-terminal tools the model may call. */
  tools: ToolDefinition[];
  /** Name of the terminal tool, e.g. "submit_plan". */
  terminalTool: string;
  /** Validator for the terminal tool's arguments. */
  validateTerminal?: (
    args: Record<string, unknown>,
  ) => SubmissionValidation | Promise<SubmissionValidation>;
  ctx?: ToolContext;
  maxSteps?: number;
  maxTokens?: number;
  temperature?: number;
}

export type AgentRunResult =
  | {
      status: 'submitted';
      submission: Record<string, unknown>;
      transcript: ChatMessage[];
      usage: ChatUsage;
      steps: number;
    }
  | {
      status: 'step_limit';
      transcript: ChatMessage[];
      usage: ChatUsage;
      steps: number;
    }
  | {
      status: 'stopped';
      /** Model answered with content and no tool calls instead of submitting. */
      content: string | null;
      transcript: ChatMessage[];
      usage: ChatUsage;
      steps: number;
    };

const zeroUsage = (): ChatUsage => ({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
const addUsage = (a: ChatUsage, b: ChatUsage): ChatUsage => ({
  promptTokens: a.promptTokens + b.promptTokens,
  completionTokens: a.completionTokens + b.completionTokens,
  totalTokens: a.totalTokens + b.totalTokens,
});

function toolSpecs(tools: ToolDefinition[], terminal: ToolDefinition): ToolSpec[] {
  return [...tools, terminal].map((t) => ({
    type: 'function' as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function safeJsonParse(
  raw: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, value: parsed as Record<string, unknown> };
    }
    return { ok: false, error: 'arguments must be a JSON object' };
  } catch {
    return { ok: false, error: 'arguments are not valid JSON' };
  }
}

export async function runAgent(input: AgentRunInput): Promise<AgentRunResult> {
  const maxSteps = input.maxSteps ?? 12;
  const ctx: ToolContext = input.ctx ?? {};
  const terminal: ToolDefinition = {
    name: input.terminalTool,
    description: 'Terminal action. Call this exactly once when the work is complete.',
    parameters: { type: 'object', additionalProperties: true },
    handler: async (args) => args,
  };
  const tools = input.tools;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const specs = toolSpecs(tools, terminal);

  const transcript: ChatMessage[] = [
    { role: 'system', content: input.systemPrompt },
    { role: 'user', content: input.userMessage },
  ];
  let usage = zeroUsage();

  for (let step = 1; step <= maxSteps; step++) {
    const result = await input.provider.chat({
      messages: transcript,
      tools: specs,
      temperature: input.temperature ?? 0.7,
      maxTokens: input.maxTokens ?? 4096,
    });
    usage = addUsage(usage, result.usage);

    const assistantMsg: ChatMessage = {
      role: 'assistant',
      content: result.content,
      ...(result.toolCalls.length ? { tool_calls: result.toolCalls } : {}),
    };
    transcript.push(assistantMsg);

    if (result.toolCalls.length === 0) {
      // Bare text instead of the terminal tool: stop and let the caller decide.
      return { status: 'stopped', content: result.content, transcript, usage, steps: step };
    }

    for (const call of result.toolCalls) {
      const outcome = await dispatchCall(call, byName, terminal.name, input, ctx);
      if (outcome.done) {
        return {
          status: 'submitted',
          submission: outcome.submission,
          transcript,
          usage,
          steps: step,
        };
      }
      transcript.push({ role: 'tool', tool_call_id: call.id, content: outcome.toolMessage });
    }
  }

  return { status: 'step_limit', transcript, usage, steps: maxSteps };
}

async function dispatchCall(
  call: ToolCall,
  byName: Map<string, ToolDefinition>,
  terminalName: string,
  input: AgentRunInput,
  ctx: ToolContext,
): Promise<
  { done: true; submission: Record<string, unknown> } | { done: false; toolMessage: string }
> {
  const errorPayload = (message: string) =>
    JSON.stringify({ error: message, hint: 'Fix the call and try again.' });

  const parsed = safeJsonParse(call.function.arguments);
  if (!parsed.ok) {
    return {
      done: false,
      toolMessage: errorPayload(`Invalid arguments for ${call.function.name}: ${parsed.error}`),
    };
  }
  const args = parsed.value;

  if (call.function.name === terminalName) {
    const validation = await (input.validateTerminal?.(args) ?? { ok: true as const });
    if (!validation.ok) {
      return {
        done: false,
        toolMessage: JSON.stringify({
          error: 'Submission rejected by validator',
          problems: validation.errors,
          hint: 'Fix these and call the terminal tool again.',
        }),
      };
    }
    return { done: true, submission: args };
  }

  const tool = byName.get(call.function.name);
  if (!tool) {
    return {
      done: false,
      toolMessage: errorPayload(
        `Unknown tool "${call.function.name}". Available: ${[...byName.keys(), terminalName].join(', ')}`,
      ),
    };
  }

  try {
    const output = await tool.handler(args, ctx);
    return { done: false, toolMessage: safeStringify(output) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { done: false, toolMessage: errorPayload(`${call.function.name} failed: ${message}`) };
  }
}

function safeStringify(value: unknown): string {
  try {
    const s = JSON.stringify(value ?? null);
    return s.length > 8000 ? `${s.slice(0, 8000)}…[truncated]` : s;
  } catch {
    return String(value);
  }
}
