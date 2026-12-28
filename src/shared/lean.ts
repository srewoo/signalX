/**
 * Indicative editorial-lean labels per source, surfaced in the compare view so
 * readers can see the spread of outlets covering a story.
 *
 * HONESTY RULES: these are coarse, hand-curated indications based on widely
 * reported public characterizations — NOT authoritative ratings (no AllSides /
 * MBFC data is copied here). Unknown sources are 'unrated', never guessed.
 * 'state' marks public/state-funded broadcasters, which is an ownership fact,
 * not a lean judgement.
 */

export type Lean =
  | 'left'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'right'
  | 'state'
  | 'unrated';

export const LEAN_DISCLAIMER =
  'Lean labels are indicative editorial-stance hints, not authoritative ratings.';

const SOURCE_LEAN: Record<string, Lean> = {
  // Global
  bbc: 'state',
  cnn: 'center-left',
  reuters: 'center',
  aljazeera: 'state',
  dw: 'state',
  // US
  nyt: 'center-left',
  wsj: 'center-right',
  npr: 'center-left',
  politico: 'center',
  cnbc: 'center',
  espn: 'unrated',
  foxnews: 'right',
  nypost: 'right',
  // UK / AU
  guardian: 'left',
  telegraph: 'right',
  thetimes: 'center-right',
  theaustralian: 'center-right',
  abcau: 'state',
  smh: 'center-left',
  // India
  toi: 'center',
  ht: 'center',
  thehindu: 'center-left',
  ie: 'center',
  ndtv: 'center-left',
  livemint: 'center',
  scroll: 'center-left',
  swarajya: 'center-right',
  // SG / AE
  cna: 'state',
  straitstimes: 'center',
  thenational: 'state',
  khaleejtimes: 'center',
  gulfnews: 'center',
  arabianbusiness: 'center',
  // Canada / Ireland
  cbc: 'state',
  nationalpost: 'center-right',
  rte: 'state',
  // Germany / France
  spiegel: 'center-left',
  zeit: 'center-left',
  tagesschau: 'state',
  welt: 'center-right',
  lemonde: 'center-left',
  liberation: 'left',
  lefigaro: 'center-right',
  france24: 'state',
  // Brazil
  estadao: 'center-right',
  agenciabrasil: 'state',
  // Tech verticals — product/industry press, not political outlets.
  techcrunch: 'unrated',
  theverge: 'unrated',
  arstechnica: 'unrated',
  hackernews: 'unrated',
};

/** Lean for a sourceId; user/custom/unknown feeds are 'unrated'. */
export function leanOf(sourceId: string): Lean {
  return SOURCE_LEAN[sourceId.toLowerCase()] ?? 'unrated';
}

/** Publisher names as Google News prints them, where they differ from ours. */
const NAME_ALIASES: Record<string, string> = {
  bbcnews: 'bbc', cnncom: 'cnn', deutschewelle: 'dw', dwcom: 'dw',
  newyorktimes: 'nyt', wallstreetjournal: 'wsj', wsjcom: 'wsj', politicocom: 'politico',
  newyorkpost: 'nypost', dailytelegraph: 'telegraph', timesofindia: 'toi', hindustantimes: 'ht', hindu: 'thehindu',
  indianexpress: 'ie', mint: 'livemint', scrollin: 'scroll', abcnewsau: 'abcau', channelnewsasia: 'cna',
  times: 'thetimes', thetimesuk: 'thetimes', straitstimes: 'straitstimes', national: 'thenational',
  derspiegel: 'spiegel', diezeit: 'zeit', zeitonline: 'zeit', diewelt: 'welt', rténews: 'rte',
};

/**
 * Our id for an article's outlet. Search results all arrive as "Google News"
 * and carry the publisher only as a name, so fall back to matching that.
 */
export function outletId(article: { readonly sourceId: string; readonly sourceName: string }): string {
  if (article.sourceId in SOURCE_LEAN) return article.sourceId;
  const key = article.sourceName.toLowerCase().replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '');
  const id = NAME_ALIASES[key] ?? key;
  if (id in SOURCE_LEAN) return id;
  return `the${id}` in SOURCE_LEAN ? `the${id}` : article.sourceId;
}

const LABELS: Record<Lean, string> = {
  left: 'Left',
  'center-left': 'Center-left',
  center: 'Center',
  'center-right': 'Center-right',
  right: 'Right',
  state: 'Public/state-funded',
  unrated: 'Unrated',
};

export function leanLabel(lean: Lean): string {
  return LABELS[lean];
}

// ── Ownership / funding (factual classification, not a lean judgement) ──

export type Ownership = 'public-broadcaster' | 'private' | 'nonprofit' | 'state-owned';

const SOURCE_OWNERSHIP: Record<string, Ownership> = {
  bbc: 'public-broadcaster',
  abcau: 'public-broadcaster',
  dw: 'public-broadcaster',
  npr: 'nonprofit',
  scroll: 'nonprofit',
  aljazeera: 'state-owned',
  cna: 'state-owned',
  thenational: 'state-owned',
  cbc: 'public-broadcaster',
  rte: 'public-broadcaster',
  tagesschau: 'public-broadcaster',
  france24: 'public-broadcaster',
  agenciabrasil: 'state-owned',
};

/** Ownership/funding class; unknown sources default to 'private'. */
export function ownershipOf(sourceId: string): Ownership {
  return SOURCE_OWNERSHIP[sourceId.toLowerCase()] ?? 'private';
}

export const OWNERSHIP_LABELS: Record<Ownership, string> = {
  'public-broadcaster': 'Public broadcaster',
  private: 'Private',
  nonprofit: 'Nonprofit',
  'state-owned': 'State-owned',
};

// ── Blindspot detection (Ground-News-style coverage-gap callout) ──

/** Minimum politically rated sources before a gap is meaningful. */
const BLINDSPOT_MIN_RATED = 3;

const LEFT_SIDE: readonly Lean[] = ['left', 'center-left'];
const RIGHT_SIDE: readonly Lean[] = ['center-right', 'right'];

/**
 * Coverage-gap callout: when a story is covered by enough politically rated
 * outlets but an entire side of the spectrum is absent, say so. Returns null
 * when the cluster is too small to judge or no side is missing. State/unrated
 * outlets count toward neither side.
 *
 * `roster` is every outlet the reader's feed draws on. A side the feed does not
 * carry at all cannot be missing from one story, so no gap is reported for it.
 * Omit it for searches, which draw on every publisher.
 */
export function blindspot(sourceIds: readonly string[], roster?: readonly string[]): string | null {
  const carried = (side: readonly Lean[]): boolean => !roster || roster.some((id) => side.includes(leanOf(id)));
  const leans = sourceIds.map(leanOf);
  const rated = leans.filter((l) => l !== 'unrated' && l !== 'state');
  if (rated.length < BLINDSPOT_MIN_RATED) return null;
  const hasLeft = rated.some((l) => LEFT_SIDE.includes(l));
  const hasRight = rated.some((l) => RIGHT_SIDE.includes(l));
  if (!hasRight && hasLeft && carried(RIGHT_SIDE)) {
    return 'Possible blindspot: no center-right or right-leaning outlet was found on this story.';
  }
  if (!hasLeft && hasRight && carried(LEFT_SIDE)) {
    return 'Possible blindspot: no left or center-left outlet was found on this story.';
  }
  return null;
}

/**
 * One-line coverage-spread summary for a set of sourceIds, e.g.
 * "Coverage spread: 2 center-left · 1 center · 1 public/state-funded".
 * Unrated sources are counted but listed last.
 */
export function coverageSpread(sourceIds: readonly string[]): string {
  const counts = new Map<Lean, number>();
  for (const id of sourceIds) {
    const lean = leanOf(id);
    counts.set(lean, (counts.get(lean) ?? 0) + 1);
  }
  const order: readonly Lean[] = [
    'left', 'center-left', 'center', 'center-right', 'right', 'state', 'unrated',
  ];
  const parts = order
    .filter((l) => (counts.get(l) ?? 0) > 0)
    .map((l) => `${counts.get(l) ?? 0} ${leanLabel(l).toLowerCase()}`);
  return parts.length > 0 ? `Coverage spread: ${parts.join(' · ')}` : '';
}
