import { describe, it, expect } from 'vitest';
import { estTokens, estCostUsd } from '../../src/background/llm/cost';

describe('estTokens', () => {
  it('should approximate tokens as ceil(chars/4) when given text', () => {
    expect(estTokens('')).toBe(0);
    expect(estTokens('abcd')).toBe(1);
    expect(estTokens('abcde')).toBe(2);
  });
});

describe('estCostUsd', () => {
  it('should return 0 for empty prompt and completion', () => {
    expect(estCostUsd('anthropic', 'claude-3-5-haiku-latest', '', '')).toBe(0);
  });

  it('should use the model-specific price when the model is known', () => {
    // gpt-5-mini: in 0.25/M, out 2/M. 4000 chars => 1000 tokens each.
    const prompt = 'a'.repeat(4000);
    const completion = 'b'.repeat(4000);
    const cost = estCostUsd('openai', 'gpt-5-mini', prompt, completion);
    // 1000/1e6*0.25 + 1000/1e6*2 = 0.00025 + 0.002 = 0.00225
    expect(cost).toBeCloseTo(0.00225, 6);
  });

  it('should fall back to provider defaults when the model is unknown', () => {
    const prompt = 'a'.repeat(4000);
    const cost = estCostUsd('anthropic', 'some-future-model', prompt, '');
    // default anthropic in 3/M (mid-tier, so unknown flagships aren't under-reported),
    // 1000 tokens => 0.003
    expect(cost).toBeCloseTo(0.003, 6);
  });

  it('should produce a higher cost for output than input given equal lengths and out>in pricing', () => {
    const text = 'x'.repeat(4000);
    const inOnly = estCostUsd('openai', 'gpt-4o', text, '');
    const outOnly = estCostUsd('openai', 'gpt-4o', '', text);
    expect(outOnly).toBeGreaterThan(inOnly);
  });

  it('should return a non-negative finite number for any input', () => {
    const cost = estCostUsd('gemini', 'gemini-1.5-flash', 'hello world', 'response here');
    expect(Number.isFinite(cost)).toBe(true);
    expect(cost).toBeGreaterThanOrEqual(0);
  });

  it('should round to 6 decimal places when computing cost', () => {
    const cost = estCostUsd('openai', 'gpt-4o-mini', 'tiny', 'x');
    const decimals = (cost.toString().split('.')[1] ?? '').length;
    expect(decimals).toBeLessThanOrEqual(6);
  });
});

import { bestCostUsd, costFromTokens } from '../../src/background/llm/cost';

describe('costFromTokens', () => {
  it('should compute cost from real token counts when model is known', () => {
    // claude-sonnet-4-6: $3/M in, $15/M out
    const cost = costFromTokens('anthropic', 'claude-sonnet-4-6', 1_000_000, 1_000_000);
    expect(cost).toBe(18);
  });

  it('should fall back to provider default pricing for unknown models', () => {
    const cost = costFromTokens('anthropic', 'mystery-model', 1_000_000, 0);
    expect(cost).toBe(3);
  });
});

describe('bestCostUsd', () => {
  it('should prefer real usage over the character estimate when usage is given', () => {
    const real = bestCostUsd('anthropic', 'claude-sonnet-4-6', 'x'.repeat(4000), 'y'.repeat(4000), {
      inputTokens: 10,
      outputTokens: 10,
    });
    expect(real).toBe(costFromTokens('anthropic', 'claude-sonnet-4-6', 10, 10));
  });

  it('should fall back to the character estimate when usage is absent', () => {
    const est = bestCostUsd('anthropic', 'claude-sonnet-4-6', 'x'.repeat(400), 'y'.repeat(400));
    expect(est).toBe(costFromTokens('anthropic', 'claude-sonnet-4-6', 100, 100));
  });
});
