import { z } from 'zod';

/**
 * Pure parsers for each provider's /models response: zod-validated, then
 * filtered to the ids that can actually serve a chat completion and ordered so
 * the most useful appear first. Split out of models.ts (fetching + caching) so
 * both stay inside the 300-line limit and the filtering rules are testable on
 * their own.
 */

export interface ModelOption {
  readonly id: string;
  readonly label: string;
}

/**
 * OpenRouter exposes 300+ models; cap high enough to be complete, low enough
 * that the select stays renderable. The panel offers a filter box above it.
 */
const OPENROUTER_CAP = 200;

// ───────────────────────── Response schemas ─────────────────────────

const openaiSchema = z.object({
  data: z.array(z.object({ id: z.string(), created: z.number().optional() })),
});

const anthropicSchema = z.object({
  data: z.array(z.object({ id: z.string(), display_name: z.string().optional() })),
});

const geminiSchema = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      displayName: z.string().optional(),
      supportedGenerationMethods: z.array(z.string()).optional(),
    }),
  ),
});

const openrouterSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string().optional() })),
});

const ollamaSchema = z.object({
  models: z.array(z.object({ name: z.string() })),
});

// ───────────────────────── Pure parsers / filters ─────────────────────────

/**
 * Non-chat OpenAI model markers to exclude (embeddings, audio, image, legacy
 * completion-only engines). Everything else the key can list is offered —
 * including the o-series and any family OpenAI ships after this was written,
 * which an allowlist would have silently hidden.
 */
const OPENAI_EXCLUDE =
  /(embedding|audio|tts|whisper|dall-e|realtime|moderation|image|transcribe|instruct|davinci|babbage|curie|ada)/i;

/** Chat-capable ids, newest-ish first (by `created` desc when present). */
export function parseOpenAiModels(json: unknown): ModelOption[] {
  const parsed = openaiSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.data
    .filter((m) => !OPENAI_EXCLUDE.test(m.id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .map((m) => ({ id: m.id, label: m.id }));
}

/** Anthropic models; display_name as label when present. */
export function parseAnthropicModels(json: unknown): ModelOption[] {
  const parsed = anthropicSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.data.map((m) => ({ id: m.id, label: m.display_name ?? m.id }));
}

/** Gemini models supporting generateContent; "models/" prefix stripped from id. */
export function parseGeminiModels(json: unknown): ModelOption[] {
  const parsed = geminiSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.models
    .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m) => {
      const id = m.name.replace(/^models\//, '');
      return { id, label: m.displayName ?? id };
    });
}

/** Locally pulled Ollama models from /api/tags. */
export function parseOllamaModels(json: unknown): ModelOption[] {
  const parsed = ollamaSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.models.map((m) => ({ id: m.name, label: `${m.name} (local)` }));
}

/** Vendors surfaced first; everything else follows in the order OpenRouter gave. */
const OPENROUTER_PREFERRED = ['anthropic/', 'openai/', 'google/', 'meta-llama/'];

function openRouterRank(id: string): number {
  const i = OPENROUTER_PREFERRED.findIndex((p) => id.startsWith(p));
  return i === -1 ? OPENROUTER_PREFERRED.length : i;
}

/**
 * Every model the OpenRouter account can route to, major vendors first. Not
 * filtered by vendor: an OpenRouter key's whole point is breadth, and hiding
 * everything outside four prefixes made most of the catalog unreachable.
 */
export function parseOpenRouterModels(json: unknown): ModelOption[] {
  const parsed = openrouterSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.data
    .map((m, i) => ({ m, i }))
    .sort((a, b) => openRouterRank(a.m.id) - openRouterRank(b.m.id) || a.i - b.i)
    .slice(0, OPENROUTER_CAP)
    .map(({ m }) => ({ id: m.id, label: m.name ?? m.id }));
}
