import "server-only";

import { AiUnavailableError } from "./errors";
import type { AiProvider, JsonSchema } from "./provider";

// Any hosted model API that speaks the OpenAI "chat completions" format: Groq, Together AI, OpenRouter,
// Mistral, OpenAI, a self-hosted vLLM... (Ollama too, at http://localhost:11434/v1).
// Configured only through environment variables, so switching provider needs no code change.
const TIMEOUT_MS = 120_000;

type Config = { baseUrl: string; apiKey: string; model: string; reasoningEffort?: string };

function readConfig(): Config {
  const baseUrl = process.env.AI_BASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY?.trim();
  const model = process.env.AI_MODEL?.trim();
  const missing = [!baseUrl && "AI_BASE_URL", !apiKey && "AI_API_KEY", !model && "AI_MODEL"].filter(Boolean);
  if (missing.length) {
    // Logged for the operator; users only see a generic message
    console.error(`[ai] AI_PROVIDER=openai-compatible but ${missing.join(", ")} is not set`);
    throw new AiUnavailableError("The AI service is not configured on this server yet.");
  }
  // Optional: for reasoning models ("thinking" models such as Qwen3 or DeepSeek-R1), how long they may think
  // before answering ("none", "low", "medium", "high"). Only sent when set: some providers reject it for
  // models that do not reason.
  const reasoningEffort = process.env.AI_REASONING_EFFORT?.trim() || undefined;
  return { baseUrl: baseUrl!, apiKey: apiKey!, model: model!, reasoningEffort };
}

type ResponseFormat =
  | { type: "json_schema"; json_schema: { name: string; schema: JsonSchema; strict: boolean } }
  | { type: "json_object" };

async function chat(cfg: Config, messages: { role: string; content: string }[], responseFormat: ResponseFormat) {
  try {
    return await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.4,
        messages,
        response_format: responseFormat,
        ...(cfg.reasoningEffort && { reasoning_effort: cfg.reasoningEffort }),
      }),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new AiUnavailableError(
      timedOut ? "The AI service took too long to answer. Try again in a moment." : "Could not reach the AI service. Try again later.",
    );
  }
}

// The provider rejected the request shape itself (most often: no JSON-schema support), not the key or the load
const isFormatRejection = (status: number, body: string) =>
  (status === 400 || status === 422) && /response_format|json_schema|schema|not supported|unsupported/i.test(body);

function errorFor(status: number, body: string): AiUnavailableError {
  console.error(`[ai] provider returned ${status}: ${body.slice(0, 300)}`);
  if (status === 401 || status === 403) return new AiUnavailableError("The AI service rejected this server's API key.");
  if (status === 404) return new AiUnavailableError("The AI model configured on this server was not found.");
  if (status === 429) return new AiUnavailableError("The AI service is busy right now. Try again in a minute.");
  if (status >= 500) return new AiUnavailableError("The AI service had a problem. Try again in a moment.");
  return new AiUnavailableError("The AI service refused the request. Try again later.");
}

/** The JSON object in the reply, even if the model wrapped it in ```json fences or added a sentence around it. */
function parseJson(content: string): unknown {
  const text = content
    .replace(/<think>[\s\S]*?<\/think>/gi, "") // reasoning some providers put inline in the answer
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
    throw new AiUnavailableError("The AI service returned an unreadable answer. Try again.");
  }
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "custom";
  }
}

export const openAiCompatibleProvider: AiProvider = {
  get id() {
    const model = process.env.AI_MODEL?.trim() || "unconfigured";
    return `${hostOf(process.env.AI_BASE_URL ?? "")}:${model}`;
  },
  isLocal: false,

  async generateJson({ system, prompt, schema }) {
    const cfg = readConfig();
    const messages = [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ];

    // 1. Structured output: the reply must match the schema
    let res = await chat(cfg, messages, { type: "json_schema", json_schema: { name: "answer", schema, strict: false } });

    // 2. Provider without JSON-schema support: plain JSON mode, with the schema spelled out in the instructions
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (!isFormatRejection(res.status, body)) throw errorFor(res.status, body);
      const withSchema = [
        {
          role: "system",
          content: `${system}\n\nAnswer with one JSON object only, matching this JSON Schema:\n${JSON.stringify(schema)}`,
        },
        { role: "user", content: prompt },
      ];
      res = await chat(cfg, withSchema, { type: "json_object" });
      if (!res.ok) throw errorFor(res.status, await res.text().catch(() => ""));
    }

    let data: {
      choices?: { finish_reason?: string; message?: { content?: string | null } }[];
      error?: { message?: string; code?: number | string };
    };
    try {
      data = await res.json();
    } catch {
      throw new AiUnavailableError("The AI service returned an unreadable answer. Try again.");
    }
    // Some gateways (OpenRouter) report upstream failures as HTTP 200 with an "error" object
    if (data.error) {
      const status = Number(data.error.code);
      throw errorFor(Number.isInteger(status) && status >= 400 ? status : 502, JSON.stringify(data.error));
    }
    const choice = data.choices?.[0];
    const content = choice?.message?.content?.trim();
    if (!content || choice?.finish_reason === "length") {
      // Usually a reasoning model that spent its whole token budget thinking
      console.error(`[ai] no usable answer (finish_reason=${choice?.finish_reason ?? "none"}); try AI_REASONING_EFFORT=low`);
      throw new AiUnavailableError(
        choice?.finish_reason === "length"
          ? "The AI answer was cut off before it finished. Try again."
          : "The AI service returned an empty answer. Try again.",
      );
    }
    return parseJson(content);
  },
};
