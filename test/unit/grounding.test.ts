import { describe, it, expect } from 'vitest';
import {
  anthropicSearchTool,
  buildGroundedRequest,
  cleanSources,
  parseGrounded,
} from '../../src/background/llm/grounding';

describe('cleanSources', () => {
  it('should keep https only, de-duplicate, and fall back to hostname titles', () => {
    const out = cleanSources([
      { url: 'https://a.com/x', title: 'A' },
      { url: 'https://a.com/x', title: 'dup' },
      { url: 'http://insecure.com', title: 'no' },
      { url: 'javascript:alert(1)', title: 'no' },
      { url: 'https://b.org/y' },
    ]);
    expect(out).toEqual([{ url: 'https://a.com/x', title: 'A' }, { url: 'https://b.org/y', title: 'b.org' }]);
  });
});

describe('anthropicSearchTool', () => {
  it('should use dynamic filtering on 4.6+ Opus/Sonnet and the basic tool otherwise', () => {
    expect(anthropicSearchTool('claude-sonnet-4-6')).toBe('web_search_20260209');
    expect(anthropicSearchTool('claude-opus-5-5')).toBe('web_search_20260209');
    expect(anthropicSearchTool('claude-haiku-4-5')).toBe('web_search_20250305');
  });
});

describe('buildGroundedRequest', () => {
  it('should return null for providers without hosted search', () => {
    expect(buildGroundedRequest({ provider: 'nano', apiKey: '', model: 'nano' }, 's', 'u', 100)).toBeNull();
    expect(buildGroundedRequest({ provider: 'ollama', apiKey: '', model: 'llama' }, 's', 'u', 100)).toBeNull();
  });

  it('should attach each provider\'s search tool', () => {
    const body = (p: 'anthropic' | 'openai' | 'gemini' | 'openrouter'): string =>
      buildGroundedRequest({ provider: p, apiKey: 'k', model: 'claude-sonnet-4-6' }, 's', 'u', 100)?.init.body as string;
    expect(body('anthropic')).toContain('"name":"web_search"');
    expect(body('openai')).toContain('"type":"web_search"');
    expect(body('gemini')).toContain('"google_search"');
    expect(body('openrouter')).toContain('"id":"web"');
  });
});

describe('parseGrounded', () => {
  it('should read Anthropic text and web_search_result_location citations', () => {
    const out = parseGrounded('anthropic', {
      content: [
        { type: 'server_tool_use', name: 'web_search' },
        { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://r.com', title: 'R' }] },
        { type: 'text', text: 'Rates rose ', citations: [{ type: 'web_search_result_location', url: 'https://c.com', title: 'C' }] },
        { type: 'text', text: 'last year.' },
      ],
    });
    expect(out.text).toBe('Rates rose last year.');
    expect(out.sources).toEqual([{ url: 'https://c.com', title: 'C' }]);
  });

  it('should survive an Anthropic search error block (object content, not a list)', () => {
    const out = parseGrounded('anthropic', {
      content: [{ type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } }],
    });
    expect(out).toEqual({ text: '', sources: [] });
  });

  it('should read OpenAI Responses url_citation annotations', () => {
    const out = parseGrounded('openai', {
      output: [
        { type: 'web_search_call' },
        { type: 'message', content: [{ type: 'output_text', text: 'Hi', annotations: [{ type: 'url_citation', url: 'https://o.com', title: 'O' }] }] },
      ],
    });
    expect(out).toEqual({ text: 'Hi', sources: [{ url: 'https://o.com', title: 'O' }] });
  });

  it('should read Gemini grounding chunks', () => {
    const out = parseGrounded('gemini', {
      candidates: [{
        content: { parts: [{ text: 'G' }] },
        groundingMetadata: { groundingChunks: [{ web: { uri: 'https://g.com', title: 'g.com' } }] },
      }],
    });
    expect(out).toEqual({ text: 'G', sources: [{ url: 'https://g.com', title: 'g.com' }] });
  });

  it('should read OpenRouter web plugin annotations and ignore non-string content', () => {
    const out = parseGrounded('openrouter', {
      choices: [{ message: { content: 'OR', annotations: [{ type: 'url_citation', url_citation: { url: 'https://or.com', title: 'OR' } }] } }],
    });
    expect(out).toEqual({ text: 'OR', sources: [{ url: 'https://or.com', title: 'OR' }] });
    expect(parseGrounded('openrouter', { choices: [{ message: { content: { x: 1 } } }] }).text).toBe('');
  });
});
