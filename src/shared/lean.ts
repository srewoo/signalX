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
  // UK / AU
  guardian: 'left',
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
  // SG / AE
  cna: 'state',
  straitstimes: 'center',
  thenational: 'state',
  khaleejtimes: 'center',
  gulfnews: 'center',
  arabianbusiness: 'center',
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
 */
export function blindspot(sourceIds: readonly string[]): string | null {
  const leans = sourceIds.map(leanOf);
  const rated = leans.filter((l) => l !== 'unrated' && l !== 'state');
  if (rated.length < BLINDSPOT_MIN_RATED) return null;
  const hasLeft = rated.some((l) => LEFT_SIDE.includes(l));
  const hasRight = rated.some((l) => RIGHT_SIDE.includes(l));
  if (!hasRight && hasLeft) {
    return 'Blindspot: no center-right or right-leaning outlet covers this story in your sources.';
  }
  if (!hasLeft && hasRight) {
    return 'Blindspot: no left or center-left outlet covers this story in your sources.';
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
