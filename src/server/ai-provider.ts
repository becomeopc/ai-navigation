import Anthropic from "@anthropic-ai/sdk";
import { getRuntimeEnv, getWorkersAi } from "./runtime-env";

export type LlmEngine = "anthropic" | "openai-compatible" | "cloudflare-ai";

export const DEFAULT_CF_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const FALLBACK_CF_AI_MODEL = "@cf/qwen/qwen2.5-coder-32b-instruct";

/**
 * Extract plain text from any Cloudflare Workers AI response shape:
 * - OpenAI Chat Completion (Llama 3.3 / Qwen / DeepSeek): `{ choices: [{ message: { content: "..." } }] }`
 * - Legacy / Instruct: `{ response: "..." }` or `{ response: { ... } }`
 * - Text Completion: `{ choices: [{ text: "..." }] }`
 */
export function extractWorkersAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return "";

  const rec = result as {
    response?: unknown;
    choices?: Array<{
      text?: unknown;
      message?: { content?: unknown };
    }>;
  };

  const firstChoice = rec.choices?.[0];
  if (typeof firstChoice?.message?.content === "string" && firstChoice.message.content.trim()) {
    return firstChoice.message.content;
  }
  if (typeof rec.response === "string" && rec.response.trim()) {
    return rec.response;
  }
  if (rec.response && typeof rec.response === "object") {
    return JSON.stringify(rec.response);
  }
  if (typeof firstChoice?.text === "string" && firstChoice.text.trim()) {
    return firstChoice.text;
  }

  return "";
}

/**
 * Parse a JSON object out of model text, tolerating reasoning `<think>...</think>` blocks
 * and Markdown code fences.
 */
export function parseJsonObjectFromText<T>(rawText: string): T | null {
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?/gi, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  try {
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

export interface StructuredJsonCompletionOptions {
  prompt: string;
  maxTokens: number;
  temperature: number;
  tier: "primary" | "fast";
}

export interface StructuredJsonCompletionResult<T> {
  data: T;
  engine: LlmEngine;
  model: string;
}

/**
 * Unified 3-tier LLM provider chain for grounded JSON generation:
 * 1. Anthropic official SDK (`ANTHROPIC_API_KEY`)
 * 2. Any OpenAI-Compatible API (`OPENAI_API_KEY` + `OPENAI_BASE_URL`)
 * 3. Cloudflare Workers AI binding (`env.AI`, 10,000 free Neurons/day, zero external API key)
 *
 * Returns null gracefully when unconfigured or on transient provider errors so callers
 * fall back cleanly to deterministic zero-key behavior.
 */
export async function completeStructuredJson<T>(
  options: StructuredJsonCompletionOptions,
): Promise<StructuredJsonCompletionResult<T> | null> {
  // 1. Official Anthropic SDK
  const anthropicKey = getRuntimeEnv("ANTHROPIC_API_KEY");
  if (anthropicKey) {
    const model =
      options.tier === "fast"
        ? getRuntimeEnv("ANTHROPIC_FAST_MODEL") || "claude-haiku-5-5"
        : getRuntimeEnv("ANTHROPIC_MODEL") || "claude-sonnet-5-6";
    try {
      const client = new Anthropic({ apiKey: anthropicKey });
      const res = await client.messages.create({
        model,
        max_tokens: options.maxTokens,
        messages: [{ role: "user", content: options.prompt }],
      });
      const block = res.content.find((b) => b.type === "text");
      if (block && block.type === "text") {
        const parsed = parseJsonObjectFromText<T>(block.text);
        if (parsed) return { data: parsed, engine: "anthropic", model };
      }
    } catch {
      // fall through to next tier
    }
  }

  // 2. OpenAI-Compatible endpoint (Google AI Studio / Groq / OpenRouter / DeepSeek / Ollama / SiliconFlow)
  const openaiKey = getRuntimeEnv("OPENAI_API_KEY");
  const openaiBase = getRuntimeEnv("OPENAI_BASE_URL") || "https://api.openai.com/v1";
  if (openaiKey) {
    const model = getRuntimeEnv("OPENAI_MODEL") || "gpt-4o-mini";
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      const res = await fetch(`${openaiBase.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: options.temperature,
          max_tokens: options.maxTokens,
          messages: [{ role: "user", content: options.prompt }],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content ?? "";
        const parsed = parseJsonObjectFromText<T>(content);
        if (parsed) return { data: parsed, engine: "openai-compatible", model };
      }
    } catch {
      // fall through to Workers AI / deterministic fallback
    }
  }

  // 3. Native Cloudflare Workers AI binding (`env.AI`) — zero external API key required
  const workersAi = getWorkersAi();
  if (workersAi) {
    const configured = getRuntimeEnv("CF_AI_MODEL");
    const candidateModels = Array.from(
      new Set([configured || DEFAULT_CF_AI_MODEL, DEFAULT_CF_AI_MODEL, FALLBACK_CF_AI_MODEL]),
    );
    for (const model of candidateModels) {
      try {
        const result = await workersAi.run(model, {
          messages: [
            {
              role: "system",
              content:
                "You return strictly valid JSON objects with no extra prose or markdown wrappers.",
            },
            { role: "user", content: options.prompt },
          ],
          temperature: options.temperature,
          max_tokens: options.maxTokens,
        });
        const text = extractWorkersAiText(result);
        const parsed = parseJsonObjectFromText<T>(text);
        if (parsed) return { data: parsed, engine: "cloudflare-ai", model };
        console.warn("[ai-provider] cloudflare-ai returned unparseable JSON for model:", model);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn("[ai-provider] cloudflare-ai failed for model:", model, msg.slice(0, 180));
      }
    }
  }

  return null;
}
