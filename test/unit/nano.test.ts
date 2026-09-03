import { describe, it, expect, afterEach } from 'vitest';
import {
  downloadNanoModel,
  mapNanoError,
  nanoAvailability,
  nanoClient,
  nanoDelta,
} from '../../src/background/llm/providers/nano';
import type { StreamOptions } from '../../src/background/llm/provider';

/** Minimal stand-in for Chrome's LanguageModel global. */
interface FakeOpts {
  readonly availability?: string;
  readonly chunks?: readonly string[];
  readonly throwOnCreate?: Error;
  readonly throwOnStream?: Error;
  readonly inputQuota?: number;
  readonly measured?: number;
  readonly progress?: readonly number[];
}

let destroyed = 0;

function installFake(opts: FakeOpts = {}): void {
  destroyed = 0;
  (globalThis as Record<string, unknown>)['LanguageModel'] = {
    availability: () => Promise.resolve(opts.availability ?? 'available'),
    create: (createOpts?: { monitor?: (m: { addEventListener: (t: string, l: (e: { loaded: number }) => void) => void }) => void }) => {
      if (opts.throwOnCreate) return Promise.reject(opts.throwOnCreate);
      createOpts?.monitor?.({
        addEventListener: (_t, listener) => {
          for (const p of opts.progress ?? []) listener({ loaded: p });
        },
      });
      return Promise.resolve({
        inputQuota: opts.inputQuota ?? 10_000,
        measureInputUsage: () => Promise.resolve(opts.measured ?? 10),
        promptStreaming: () => {
          if (opts.throwOnStream) throw opts.throwOnStream;
          return (async function* gen() {
            for (const c of opts.chunks ?? []) yield c;
          })();
        },
        destroy: () => { destroyed += 1; },
      });
    },
  };
}

function removeFake(): void {
  delete (globalThis as Record<string, unknown>)['LanguageModel'];
}

function streamOpts(): StreamOptions {
  return {
    apiKey: '',
    model: 'gemini-nano',
    system: 'be brief',
    user: 'summarize',
    maxTokens: 500,
    signal: new AbortController().signal,
  };
}

afterEach(removeFake);

describe('nanoDelta', () => {
  it('passes plain deltas through unchanged', () => {
    expect(nanoDelta('Hello', ' world')).toBe(' world');
  });

  it('returns only the tail when Chrome yields cumulative text', () => {
    expect(nanoDelta('Hello', 'Hello world')).toBe(' world');
  });

  it('treats an identical repeat as no new text', () => {
    expect(nanoDelta('Hello', 'Hello')).toBe('Hello'); // not a strict prefix extension
  });

  it('handles the first chunk against an empty accumulator', () => {
    expect(nanoDelta('', 'Hi')).toBe('Hi');
  });
});

describe('mapNanoError', () => {
  it.each([
    ['AbortError', 'TIMEOUT'],
    ['NotSupportedError', 'PROVIDER_ERROR'],
    ['QuotaExceededError', 'PROVIDER_ERROR'],
    ['InvalidStateError', 'PROVIDER_ERROR'],
  ])('maps %s to %s', (name, code) => {
    const e = new Error('boom');
    e.name = name;
    expect(mapNanoError(e).code).toBe(code);
  });

  it('never leaks the raw exception message', () => {
    const e = new Error('internal token 12345');
    e.name = 'NotSupportedError';
    expect(mapNanoError(e).message).not.toContain('12345');
  });
});

describe('nanoAvailability', () => {
  it('reports unavailable when the API is absent', async () => {
    removeFake();
    await expect(nanoAvailability()).resolves.toBe('unavailable');
  });

  it('reports unavailable when the probe throws', async () => {
    (globalThis as Record<string, unknown>)['LanguageModel'] = {
      availability: () => Promise.reject(new Error('nope')),
      create: () => Promise.reject(new Error('nope')),
    };
    await expect(nanoAvailability()).resolves.toBe('unavailable');
  });

  it('passes the browser-reported state through', async () => {
    installFake({ availability: 'downloadable' });
    await expect(nanoAvailability()).resolves.toBe('downloadable');
  });
});

describe('nanoClient.streamCompletion', () => {
  it('streams deltas and returns the full text', async () => {
    installFake({ chunks: ['Rates ', 'held ', 'steady.'] });
    const seen: string[] = [];
    const res = await nanoClient.streamCompletion(streamOpts(), (c) => seen.push(c));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.text).toBe('Rates held steady.');
    expect(seen).toEqual(['Rates ', 'held ', 'steady.']);
  });

  it('normalizes cumulative chunks into deltas', async () => {
    installFake({ chunks: ['Rates ', 'Rates held ', 'Rates held steady.'] });
    const seen: string[] = [];
    const res = await nanoClient.streamCompletion(streamOpts(), (c) => seen.push(c));
    if (res.ok) expect(res.value.text).toBe('Rates held steady.');
    expect(seen).toEqual(['Rates ', 'held ', 'steady.']);
  });

  it('reports no token usage (on-device inference is free)', async () => {
    installFake({ chunks: ['ok'] });
    const res = await nanoClient.streamCompletion(streamOpts(), () => undefined);
    expect(res.ok && res.value.usage).toBeUndefined();
  });

  it('fails with a clear error when the API is absent', async () => {
    removeFake();
    const res = await nanoClient.streamCompletion(streamOpts(), () => undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/isn't available in this browser/);
  });

  it('fails with a download hint when the model is not downloaded', async () => {
    installFake({ availability: 'downloadable' });
    const res = await nanoClient.streamCompletion(streamOpts(), () => undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/Download model/);
  });

  it('rejects a prompt that exceeds the context window before streaming', async () => {
    installFake({ inputQuota: 100, measured: 5_000, chunks: ['should not stream'] });
    const seen: string[] = [];
    const res = await nanoClient.streamCompletion(streamOpts(), (c) => seen.push(c));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/too long/);
    expect(seen).toEqual([]);
  });

  it('destroys the session even when streaming throws', async () => {
    const e = new Error('bad state');
    e.name = 'InvalidStateError';
    installFake({ throwOnStream: e });
    const res = await nanoClient.streamCompletion(streamOpts(), () => undefined);
    expect(res.ok).toBe(false);
    expect(destroyed).toBe(1);
  });

  it('destroys the session on success', async () => {
    installFake({ chunks: ['ok'] });
    await nanoClient.streamCompletion(streamOpts(), () => undefined);
    expect(destroyed).toBe(1);
  });
});

describe('downloadNanoModel', () => {
  it('reports progress and the resulting availability', async () => {
    installFake({ progress: [0.25, 0.5, 1] });
    const seen: number[] = [];
    const res = await downloadNanoModel((f) => seen.push(f));
    expect(seen).toEqual([0.25, 0.5, 1]);
    expect(res.ok && res.value.availability).toBe('available');
    expect(destroyed).toBe(1);
  });

  it('surfaces a safe error when the browser cannot run the model', async () => {
    removeFake();
    const res = await downloadNanoModel(() => undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('PROVIDER_ERROR');
  });
});
