import { describe, it, expect, afterEach, vi } from 'vitest';
import { anthropicClient } from '../../src/background/llm/providers/anthropic';
import { openaiClient } from '../../src/background/llm/providers/openai';
import { ollamaClient } from '../../src/background/llm/providers/ollama';
import type { StreamOptions } from '../../src/background/llm/provider';

afterEach(() => {
  vi.unstubAllGlobals();
});

function sseResponse(events: readonly string[]): Response {
  const body = events.map((e) => `data: ${e}\n\n`).join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function opts(): StreamOptions {
  return {
    apiKey: 'k',
    model: 'm',
    system: 's',
    user: 'u',
    maxTokens: 10,
    signal: new AbortController().signal,
  };
}

describe('provider usage parsing', () => {
  it('should report anthropic usage from message_start + message_delta events', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([
      JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 120 } } }),
      JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'hi' } }),
      JSON.stringify({ type: 'message_delta', usage: { output_tokens: 45 } }),
    ])));
    const res = await anthropicClient.streamCompletion(opts(), () => undefined);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.text).toBe('hi');
      expect(res.value.usage).toEqual({ inputTokens: 120, outputTokens: 45 });
    }
  });

  it('should report openai usage from the final include_usage chunk', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([
      JSON.stringify({ choices: [{ delta: { content: 'hello' } }] }),
      JSON.stringify({ choices: [], usage: { prompt_tokens: 80, completion_tokens: 20 } }),
      '[DONE]',
    ])));
    const res = await openaiClient.streamCompletion(opts(), () => undefined);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.text).toBe('hello');
      expect(res.value.usage).toEqual({ inputTokens: 80, outputTokens: 20 });
    }
  });

  it('should omit usage when the provider never reports it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([
      JSON.stringify({ choices: [{ delta: { content: 'x' } }] }),
      '[DONE]',
    ])));
    const res = await openaiClient.streamCompletion(opts(), () => undefined);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.usage).toBeUndefined();
  });

  it('should report ollama usage from the final NDJSON line', async () => {
    const body = [
      JSON.stringify({ message: { content: 'lo' }, done: false }),
      JSON.stringify({ message: { content: 'cal' }, done: false }),
      JSON.stringify({ done: true, prompt_eval_count: 33, eval_count: 7 }),
    ].join('\n');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const res = await ollamaClient.streamCompletion(opts(), () => undefined);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.text).toBe('local');
      expect(res.value.usage).toEqual({ inputTokens: 33, outputTokens: 7 });
    }
  });
});
