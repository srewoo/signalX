import type { NanoAvailability } from '../../../shared/contracts';

/**
 * Minimal ambient typings for Chrome's built-in AI Prompt API (`LanguageModel`),
 * available in extension contexts from Chrome 138. Hand-written rather than
 * pulled from @types/dom-chromium-ai so the surface we depend on is explicit and
 * the build stays dependency-free.
 */

export type { NanoAvailability } from '../../../shared/contracts';

export interface NanoInitialPrompt {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface NanoMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { readonly loaded: number }) => void,
  ): void;
}

export interface NanoCreateOptions {
  readonly initialPrompts?: readonly NanoInitialPrompt[];
  readonly signal?: AbortSignal;
  readonly monitor?: (m: NanoMonitor) => void;
}

export interface NanoSession {
  promptStreaming(input: string, opts?: { readonly signal?: AbortSignal }): AsyncIterable<string>;
  measureInputUsage(input: string): Promise<number>;
  readonly inputQuota: number;
  destroy(): void;
}

export interface NanoApi {
  availability(): Promise<NanoAvailability>;
  create(opts?: NanoCreateOptions): Promise<NanoSession>;
}

/**
 * Resolve the `LanguageModel` global, or null where it does not exist (Chrome
 * without built-in AI, non-Chromium, or a context that does not expose it).
 * Feature-detected at call time — never captured at module load, so the check
 * survives a service-worker restart in a browser that gained the API.
 */
export function nanoApi(): NanoApi | null {
  const g = globalThis as unknown as { LanguageModel?: NanoApi };
  const api = g.LanguageModel;
  return api && typeof api.availability === 'function' && typeof api.create === 'function'
    ? api
    : null;
}
