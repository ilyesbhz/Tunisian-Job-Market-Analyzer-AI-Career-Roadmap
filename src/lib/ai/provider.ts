import "server-only";

import { ollamaProvider } from "./ollama";
import { openAiCompatibleProvider } from "./openai-compatible";

export type JsonSchema = Record<string, unknown>;

export interface AiProvider {
  /** Model identifier saved with each result, e.g. "ollama:qwen3.5:4b" or "api.groq.com:qwen/qwen3-32b" */
  readonly id: string;
  /** True when the model runs on our own machine: what users are told about where their CV text goes */
  readonly isLocal: boolean;
  /** Returns the model's answer parsed as JSON, shaped by `schema` (validate it anyway). */
  generateJson(opts: { system: string; prompt: string; schema: JsonSchema }): Promise<unknown>;
}

export { AiUnavailableError } from "./errors";

/**
 * The one place that picks the AI provider, from AI_PROVIDER:
 * - "ollama" (default): a local Ollama server (OLLAMA_URL, OLLAMA_MODEL), for development
 * - "openai-compatible": a hosted model API (AI_BASE_URL, AI_API_KEY, AI_MODEL), for production
 */
export function getAiProvider(): AiProvider {
  return process.env.AI_PROVIDER === "openai-compatible" ? openAiCompatibleProvider : ollamaProvider;
}
