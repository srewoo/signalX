import { beforeEach, describe, expect, it } from 'vitest';
import { initRouter, navigate, rememberSearch, storyOrigin } from '../../src/panel/router';
import type { StoryCluster } from '../../src/shared/contracts';

const cluster: StoryCluster = { id: 'c', headline: 'h', articles: [], newestAt: '2026-06-03T12:00:00.000Z' };

describe('storyOrigin', () => {
  beforeEach(() => {
    initRouter({ view: 'feed' }, () => undefined);
    navigate({ view: 'feed' });
  });

  it('should return to the feed when no search is open', () => {
    navigate({ view: 'summary', cluster, summaryType: 'short' });
    expect(storyOrigin()).toEqual({ label: 'Feed', route: { view: 'feed' } });
  });

  it('should return to the search even after visiting the comparison', () => {
    navigate({ view: 'search' });
    rememberSearch('rail');
    navigate({ view: 'summary', cluster, summaryType: 'short' });
    navigate({ view: 'compare', cluster });
    navigate({ view: 'summary', cluster, summaryType: 'short' });
    expect(storyOrigin().route).toEqual({ view: 'search', query: 'rail' });
  });

  it('should forget the search once the user goes back to the feed', () => {
    navigate({ view: 'search' });
    rememberSearch('rail');
    navigate({ view: 'feed' });
    expect(storyOrigin().label).toBe('Feed');
  });
});
