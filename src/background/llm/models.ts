import { z } from 'zod';
import type { ProviderId, ProviderSettings, Result } from '../../shared/contracts';
import { ok } from '../result';
import { readRaw, session, writeRaw } from '../storage/area';
import { NANO_MODEL_ID } from './providers/nano';
import { mapHttpError, mapThrownError } from './errors';
import {
  parseAnthropicModels,
  parseGeminiModels,
  parseOllamaModels,
  parseOpenAiModels,
  parseOpenRouterModels,
  type ModelOption,
} from './modelParsers';

/**
 * Per-provider model listing for the settings screen. Each provider's /models
 * endpoint is fetched (8s timeout, zod-validated, filtered to chat-capable
 * ids), and the result is cached in storage.session.
 *
 * The listing is deliberately WIDE: it shows everything the key can actually
 * reach, minus families that cannot serve a chat completion (embeddings, audio,
 * image, moderation). Narrowing it to a hand-picked set hid models users had
 * paid access to.
 *
 * The cache is keyed by provider + a truncated SHA-256 of the key, so swapping
 * keys for the same provider doesn't serve the previous key's list. The digest
 * is one-way and truncated: it is not the key and cannot be turned back into
 * one, which is why it is safe in session storage next to nothing else.
 *
 * On ANY failure we return ok() with a static fallback list and
 * source:'fallback' so the settings screen never hard-fails on a flaky/offline
 * /models call.
 */

export interface ListModelsResult {
  readonly models: readonly ModelOption[];
  readonly source: 'live' | 'fallback';
}

const MODELS_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1h

// ───────────────────────── Static fallback lists ─────────────────────────
// Minimal, intentionally conservative. The panel keeps its own richer catalog
// as a last resort; these exist so listing never hard-fails from the worker.

export const FALLBACK_MODELS: Readonly<Record<ProviderId, readonly ModelOption[]>> = {
  anthropic: [
    { id: 'claude-haiku-4-5', label: 'claude-haiku-4-5' },
    { id: 'claude-sonnet-4-6', label: 'claude-sonnet-4-6' },
    { id: 'claude-opus-4-8', label: 'claude-opus-4-8' },
  ],
  openai: [
    { id: 'gpt-5-mini', label: 'gpt-5-mini' },
    { id: 'gpt-5.1', label: 'gpt-5.1' },
    { id: 'gpt-5-nano', label: 'gpt-5-nano' },
  ],
  gemini: [
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' },
    { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite' },
    { id: 'gemini-3-pro-preview', label: 'gemini-3-pro-preview' },
  ],
  openrouter: [
    { id: 'anthropic/claude-haiku-4.5', label: 'claude-haiku-4.5' },
    { id: 'openai/gpt-5-mini', label: 'gpt-5-mini' },
    { id: 'google/gemini-2.5-flash', label: 'gemini-2.5-flash' },
  ],
  ollama: [
    { id: 'llama3.2', label: 'llama3.2 (local)' },
    { id: 'mistral', label: 'mistral (local)' },
    { id: 'qwen2.5', label: 'qwen2.5 (local)' },
  ],
  // Chrome's built-in AI exposes exactly one model and no listing endpoint.
  nano: [{ id: NANO_MODEL_ID, label: 'Gemini Nano (on-device)' }],
};

function fallback(provider: ProviderId): ListModelsResult {
  return { models: FALLBACK_MODELS[provider], source: 'fallback' };
}

// ───────────────────────── Live fetchers ─────────────────────────

interface ProviderFetcher {
  readonly url: string;
  headers(apiKey: string): Record<string, string>;
  parse(json: unknown): ModelOption[];
}

/**
 * Providers with a live /models endpoint. Absent = a fixed catalog only
 * (Chrome's built-in AI has one model and no listing API).
 */
const FETCHERS: Partial<Record<ProviderId, ProviderFetcher>> = {
  openai: {
    url: 'https://api.openai.com/v1/models',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    parse: parseOpenAiModels,
  },
  anthropic: {
    url: 'https://api.anthropic.com/v1/models',
    headers: (key) => ({
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    }),
    parse: parseAnthropicModels,
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    headers: (key) => ({ 'x-goog-api-key': key }),
    parse: parseGeminiModels,
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/models',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    parse: parseOpenRouterModels,
  },
  ollama: {
    url: 'http://localhost:11434/api/tags',
    headers: () => ({}), // local daemon — keyless
    parse: parseOllamaModels,
  },
};

/** Fetch + parse the live list for a provider. Returns null on ANY failure. */
async function fetchLive(settings: ProviderSettings): Promise<ModelOption[] | null> {
  const fetcher = FETCHERS[settings.provider];
  if (!fetcher) return null; // no listing endpoint — serve the static catalog
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODELS_TIMEOUT_MS);
  try {
    const res = await fetch(fetcher.url, {
      method: 'GET',
      signal: controller.signal,
      headers: fetcher.headers(settings.apiKey),
    });
    if (!res.ok) {
      // Map for parity/logging discipline; listing must not surface this error.
      const body = await res.text().catch(() => '');
      mapHttpError(res.status, body, res.headers.get('retry-after'));
      return null;
    }
    const json: unknown = await res.json();
    const models = fetcher.parse(json);
    return models.length > 0 ? models : null;
  } catch (e) {
    mapThrownError(e); // categorize; swallowed by design (fallback path)
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ───────────────────────── Session cache (keyed by provider) ─────────────────────────

const cacheEntrySchema = z.object({
  models: z.array(z.object({ id: z.string(), label: z.string() })),
  cachedAt: z.number(),
});

/**
 * Truncated SHA-256 of the api key. One-way and 64 bits wide: enough to tell
 * two keys apart, never enough to reconstruct one. Keyless providers (Ollama,
 * Nano) hash the empty string and so share a single stable entry.
 */
export async function keyFingerprint(apiKey: string): Promise<string> {
  const bytes = new TextEncoder().encode(apiKey);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest).slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Cache key scopes the list to BOTH the provider and the specific key, so
 * pasting a different key for the same provider re-fetches instead of serving
 * the previous key's entitlements for up to an hour.
 */
async function cacheKey(settings: ProviderSettings): Promise<string> {
  return `__signalx_models_v2:${settings.provider}:${await keyFingerprint(settings.apiKey)}`;
}

async function readCache(settings: ProviderSettings, now: number): Promise<ModelOption[] | null> {
  const raw = await readRaw(session(), await cacheKey(settings));
  const parsed = cacheEntrySchema.safeParse(raw);
  if (!parsed.success) return null;
  if (now - parsed.data.cachedAt >= CACHE_TTL_MS) return null;
  return parsed.data.models;
}

async function writeCache(settings: ProviderSettings, models: readonly ModelOption[], now: number): Promise<void> {
  await writeRaw(session(), await cacheKey(settings), { models, cachedAt: now });
}

// ───────────────────────── Public entry point ─────────────────────────

/**
 * List models for the given provider settings. Serves a fresh (<1h) cached live
 * list when available, else fetches live, else returns the static fallback.
 * NEVER hard-fails: always resolves ok().
 */
export async function listModels(
  settings: ProviderSettings,
  now = Date.now(),
): Promise<Result<ListModelsResult>> {
  const cached = await readCache(settings, now);
  if (cached) return ok({ models: cached, source: 'live' });

  const live = await fetchLive(settings);
  if (live) {
    await writeCache(settings, live, now);
    return ok({ models: live, source: 'live' });
  }
  return ok(fallback(settings.provider));
}
