import { describe, it, expect } from 'vitest';
import {
  assembleExcerpt,
  cleanText,
  isBoilerplate,
} from '../../src/offscreen/extractCore';

const PROSE =
  'The central bank announced a quarter-point rate rise on Tuesday, citing persistent inflation in services and housing across the region.';

describe('cleanText', () => {
  it('should collapse whitespace runs and trim', () => {
    expect(cleanText('  a\n\n  b\t c ')).toBe('a b c');
  });
});

describe('isBoilerplate', () => {
  it('should keep real article prose', () => {
    expect(isBoilerplate(PROSE)).toBe(false);
  });

  it('should drop short fragments', () => {
    expect(isBoilerplate('Read more')).toBe(true);
  });

  it('should drop paragraphs that lead with marketing phrases', () => {
    expect(
      isBoilerplate(
        'Subscribe to our newsletter for the best daily round-up of news delivered straight to your inbox every morning.',
      ),
    ).toBe(true);
  });

  it('should keep long prose that merely mentions a keyword mid-paragraph', () => {
    const text =
      'Officials said the policy would be reviewed next quarter, and analysts expect the privacy policy debate in parliament to continue well into the autumn session regardless.';
    expect(isBoilerplate(text)).toBe(false);
  });
});

describe('assembleExcerpt', () => {
  it('should join prose paragraphs and skip boilerplate', () => {
    const out = assembleExcerpt([PROSE, 'Sign up here', PROSE], 10_000);
    expect(out).toBe(`${PROSE}\n${PROSE}`);
  });

  it('should stop before exceeding maxChars without cutting mid-paragraph', () => {
    const out = assembleExcerpt([PROSE, PROSE, PROSE], PROSE.length + 10);
    expect(out).toBe(PROSE);
  });

  it('should hard-truncate at a word edge when one paragraph exceeds the budget', () => {
    const out = assembleExcerpt([PROSE], 80);
    expect(out.length).toBeLessThanOrEqual(81);
    expect(out.endsWith('…')).toBe(true);
  });

  it('should return empty for boilerplate-only input', () => {
    expect(assembleExcerpt(['Click here', 'Advertisement'], 1000)).toBe('');
  });
});

describe('isBoilerplate — newsletter footer chrome', () => {
  it('should flag inbox-delivery promos that Readability can pick up as content', () => {
    expect(isBoilerplate('Get this delivered to your inbox, and more info about our products and services.')).toBe(true);
  });
});
