/**
 * Types for the OpenAI-compatible provider client.
 * The key comes from the secure store at call time; it is never stored here.
 */

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string | null;
  /** Present on assistant messages that requested tools. */
  tool_calls?: ToolCall[];
  /** Required on tool messages. */
  tool_call_id?: string;
  name?: string;
}

export interface ToolSpec {
  type: 'function';
  function: {
    name: string;
    description: string;
    /** JSON Schema for the arguments object. */
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export type FinishReason = 'stop' | 'length' | 'tool_calls' | 'content_filter' | string;

export interface ChatResult {
  content: string | null;
  toolCalls: ToolCall[];
  finishReason: FinishReason | null;
  usage: ChatUsage;
  /** Model actually used, as reported by the provider. */
  model: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** Ask the provider for JSON output conforming to this schema (when supported). */
  responseFormat?: { name: string; schema: Record<string, unknown> };
  temperature?: number;
  maxTokens?: number;
}

export interface ProviderConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Per-request timeout. Defaults to 120s — nightly plans are large. */
  timeoutMs?: number;
  /** Retries after the first attempt for retryable failures. Default 2. */
  maxRetries?: number;
  /** Explicitly disable JSON-schema response_format (some gateways 400 on it). */
  supportsJsonSchema?: boolean;
  /** Extra headers, e.g. OpenRouter HTTP-Referer. Never add the key here. */
  defaultHeaders?: Record<string, string>;
}

export type ProviderErrorKind =
  | 'auth' // 401/403 — bad or missing key
  | 'not_found' // 404 — wrong base URL or model
  | 'rate_limited' // 429
  | 'server' // 5xx
  | 'timeout'
  | 'network'
  | 'invalid_response' // 2xx that isn't parseable chat completion JSON
  | 'bad_request'; // other 4xx

export class ProviderError extends Error {
  constructor(
    public readonly kind: ProviderErrorKind,
    message: string,
    public readonly status?: number,
    public readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
