import { z } from 'zod';
import type { ProviderId, ProviderSettings, Result } from '../../shared/contracts';
import { appError, err, ok } from '../result';
import { estTokens } from './cost';

/**
 * Batch text embeddings for semantic clustering. Supported: OpenAI
 * (text-embedding-3-small), Gemini (text-embedding-004), Ollama (/api/embed,
 * any local model). Anthropic and OpenRouter expose no embeddings API — the
 * caller falls back to lexical clustering. Failures are expected and cheap:
 * callers must always degrade gracefully.
 */

const TIMEOUT_MS = 12_000;
/** Compact vectors: plenty for short-title similarity, 6x smaller to cache. */
const DIMENSIONS = 256;

export interface EmbedResult {
  readonly vectors: readonly (readonly number[])[];
  readonly costUsd: number;
}

const EMBED_SUPPORT: Record<ProviderId, boolean> = {
  openai: true,
  gemini: true,
  ollama: true,
  anthropic: false,
  openrouter: false,
  // Chrome's built-in AI exposes no embeddings API; clustering falls back to
  // token-Jaccard (architecture rule 14).
  nano: false,
};

export function embeddingsSupported(provider: ProviderId): boolean {
  return EMBED_SUPPORT[provider];
}

/** USD per 1M input tokens (embeddings are ~100x cheaper than chat). */
const EMBED_PRICE_PER_M: Partial<Record<ProviderId, number>> = {
  openai: 0.02,
  gemini: 0.025,
  ollama: 0,
  nano: 0,
};

function embedCost(provider: ProviderId, texts: readonly string[]): number {
  const perM = EMBED_PRICE_PER_M[provider] ?? 0;
  const tokens = texts.reduce((acc, t) => acc + estTokens(t), 0);
  return Math.round((tokens / 1_000_000) * perM * 1_000_000) / 1_000_000;
}

const openaiEmbedSchema = z.object({
  data: z.array(z.object({ index: z.number(), embedding: z.array(z.number()) })),
});

const geminiEmbedSchema = z.object({
  embeddings: z.array(z.object({ values: z.array(z.number()) })),
});

const ollamaEmbedSchema = z.object({
  embeddings: z.array(z.array(z.number())),
});

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function embedOpenAi(apiKey: string, texts: readonly string[]): Promise<readonly (readonly number[])[] | null> {
  const json = await postJson(
    'https://api.openai.com/v1/embeddings',
    { authorization: `Bearer ${apiKey}` },
    { model: 'text-embedding-3-small', input: texts, dimensions: DIMENSIONS },
  );
  const parsed = openaiEmbedSchema.safeParse(json);
  if (!parsed.success || parsed.data.data.length !== texts.length) return null;
  // The API documents order-matching but indexes defensively.
  const out: (readonly number[])[] = new Array<readonly number[]>(texts.length).fill([]);
  for (const d of parsed.data.data) out[d.index] = d.embedding;
  return out.every((v) => v.length > 0) ? out : null;
}

async function embedGemini(apiKey: string, texts: readonly string[]): Promise<readonly (readonly number[])[] | null> {
  const model = 'models/text-embedding-004';
  const json = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/${model}:batchEmbedContents`,
    { 'x-goog-api-key': apiKey },
    {
      requests: texts.map((t) => ({
        model,
        content: { parts: [{ text: t }] },
        outputDimensionality: DIMENSIONS,
      })),
    },
  );
  const parsed = geminiEmbedSchema.safeParse(json);
  if (!parsed.success || parsed.data.embeddings.length !== texts.length) return null;
  return parsed.data.embeddings.map((e) => e.values);
}

async function embedOllama(model: string, texts: readonly string[]): Promise<readonly (readonly number[])[] | null> {
  const json = await postJson('http://localhost:11434/api/embed', {}, { model, input: texts });
  const parsed = ollamaEmbedSchema.safeParse(json);
  if (!parsed.success || parsed.data.embeddings.length !== texts.length) return null;
  return parsed.data.embeddings;
}

/** Embed a batch of texts (order-preserving). */
export async function embedTexts(
  settings: ProviderSettings,
  texts: readonly string[],
): Promise<Result<EmbedResult>> {
  if (texts.length === 0) return ok({ vectors: [], costUsd: 0 });
  let vectors: readonly (readonly number[])[] | null = null;
  if (settings.provider === 'openai') vectors = await embedOpenAi(settings.apiKey, texts);
  else if (settings.provider === 'gemini') vectors = await embedGemini(settings.apiKey, texts);
  else if (settings.provider === 'ollama') vectors = await embedOllama(settings.model, texts);
  if (!vectors) {
    return err(appError('PROVIDER_ERROR', 'Embeddings unavailable.'));
  }
  return ok({ vectors, costUsd: embedCost(settings.provider, texts) });
}
