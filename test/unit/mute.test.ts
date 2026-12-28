import { describe, expect, it } from 'vitest';
import { applyMutes } from '../../src/background/feeds/mute';
import type { StoryCluster } from '../../src/shared/contracts';

const cluster = (id: string, headline: string, outlets: readonly string[]): StoryCluster => ({
  id, headline, newestAt: '2026-12-28T10:00:00.000Z',
  articles: outlets.map((o, i) => ({
    id: `${id}-${i}`, title: headline, url: `https://x.com/${id}/${i}`, sourceId: o.toLowerCase(), sourceName: o,
    publishedAt: '2026-12-28T10:00:00.000Z',
  })),
});
const mute = (mutedOutlets: string[], mutedTopics: string[]) => ({ mutedOutlets, mutedTopics });

describe('applyMutes', () => {
  const party = cluster('1', 'Labour party meets in York', ['BBC News', 'Example']);
  const art = cluster('2', 'Art fair opens', ['Example']);

  it('should hide whole words only', () => {
    expect(applyMutes([party, art], mute([], ['ART'])).map((c) => c.id)).toEqual(['1']);
  });

  it('should drop a muted outlet and keep the rest of the story under a new id', () => {
    const [kept, ...rest] = applyMutes([party, art], mute([' example '], []));
    expect(rest).toEqual([]);
    expect(kept?.articles.map((a) => a.sourceName)).toEqual(['BBC News']);
    expect(kept?.id).not.toBe('1');
  });

  it('should treat punctuation in a muted topic as text', () => {
    expect(() => applyMutes([party], mute([], ['C++ (', '.*']))).not.toThrow();
    expect(applyMutes([party], mute([], ['.*']))).toHaveLength(1);
  });

  it('should match topics in scripts without Latin word characters', () => {
    expect(applyMutes([cluster('3', 'आज क्रिकेट मैच', ['A'])], mute([], ['क्रिकेट']))).toEqual([]);
  });
});
