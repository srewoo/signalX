# SignalX — Improvement & Feature Plan

> Living tracker. Every item from the codebase review is captured here so nothing is missed.
> Status legend: `[ ]` not started · `[~]` in progress · `[x]` done · `[d]` deferred (documented, not in this pass)

Baseline: serverless MV3 side-panel extension, vanilla TS, BYOK LLM (Anthropic/OpenAI/Gemini/OpenRouter),
~17 RSS sources across IN/US/GB/AU/SG/AE, title-Jaccard clustering, streaming summaries.
`npm run check` (typecheck + lint + vitest) must pass after every phase.

---

## Phase 0 — Foundations & quick wins

### 0.1 `[x]` CI pipeline
**Why:** No automated gate; commits like "bug fixes" land unverified.
**What:** `.github/workflows/ci.yml` — on push/PR to main: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
**Accept:** workflow file present, runs all four steps, caches npm.

### 0.2 `[x]` Real token usage for cost (replace chars/4 guess)
**Why:** `estCostUsd()` approximates tokens as chars/4; every provider reports real usage in its final stream event.
**What:**
- `provider.ts`: `StreamSuccess` gains optional `usage?: { inputTokens: number; outputTokens: number }`.
- Each provider parses usage: Anthropic `message_start`/`message_delta.usage`, OpenAI `stream_options: {include_usage}` final chunk, Gemini `usageMetadata`, OpenRouter (OpenAI-shaped) `usage`.
- `cost.ts`: new `costFromTokens(provider, model, inTok, outTok)`; `estCostUsd` kept as fallback when usage is absent.
- `generate.ts`: prefer real usage for `estCostUsd` field.
**Accept:** unit tests for usage parsing per provider fixture; fallback path still tested.

---

## Phase 1 — Source expansion (verify every URL live before adding — repo hard rule)

### 1.1 `[x]` New US/global sources
- NPR (native RSS, topic ids), Politico (politics), CNBC (business/tech/top), ESPN (sports-only).
- AP has no official public RSS → `[d]` unless a stable endpoint verifies live.
**Rule respected:** no silent fallback to home feed for missing categories — absent category ⇒ `null`.

### 1.2 `[x]` UAE local sources (AE currently has ZERO locals despite being a supported country)
- Khaleej Times, Gulf News, The National — verify live, add the ones that respond.

### 1.3 `[x]` More India sources
- LiveMint (business strength), ThePrint, The Wire, Scroll — verify live, add responders.

### 1.4 `[x]` Tech verticals (tech category only)
- TechCrunch, The Verge, Ars Technica, Hacker News (hnrss.org front page).

### 1.5 `[x]` Manifest host permissions updated for every new feed domain.

### 1.6 `[d]` GDELT as aggregation backbone
Free, global, pre-clustered events; would reduce Google News dependency structurally.
Deferred: large architectural change; documented in §Future.

---

## Phase 2 — Clustering quality

### 2.1 `[x]` Fix order-dependent greedy clustering
**Why:** current algorithm compares only against the FIRST member of each group — article C matching B but not A never joins; transitive stories fragment.
**What:** single-linkage agglomerative pass in `cluster.ts`: candidate joins a group if it matches ANY member (max-Jaccard ≥ threshold, within time window); if it matches multiple groups, those groups merge (union-find). Deterministic ordering preserved (newest-first input, stable ids).
**Accept:** new unit tests: transitive chain A~B~C clusters together; merge case; determinism regression; existing tests updated.

### 2.2 `[d]` Embeddings-based clustering (BYOK embeddings endpoint, token-Jaccard as keyless fallback)
Deferred to Future — needs per-provider embeddings clients + vector cache; documented design in §Future.

---

## Phase 3 — Full-text article extraction (the biggest quality fix)

**Why:** summaries are generated from headline + ≤280-char snippet; "detailed" mode asks for names/numbers/quotes the model cannot have → hallucination pressure.

### 3.1 `[x]` Offscreen document for DOM parsing
- `manifest`: add `"offscreen"` permission; `optional_host_permissions: ["https://*/*"]`.
- `src/offscreen/offscreen.html` + `offscreen.ts`: receives `{html, url}`, parses with real `DOMParser`, returns readable text via readability heuristic (article/main containers, paragraph-density scoring, boilerplate stripping). Pure scoring helpers unit-tested.
- Vite config: third entry point for offscreen.

### 3.2 `[x]` Extraction pipeline in background
- `src/background/extract/`: `ensureOffscreen()`, fetch article HTML (8s timeout, 1.5MB cap), delegate parse to offscreen, cache extracted text in `chrome.storage.session` (keyed by article id, 24h TTL), per-cluster cap (top 4 articles, ~6k chars total budget).
- Graceful degradation: no permission / fetch fail / extraction fail ⇒ snippet-only prompt (current behaviour).

### 3.3 `[x]` Prompts use article bodies
- `prompts.ts`: article block includes `EXCERPT:` body text when available; `PROMPT_VERSION` → v4; summary cache version-keyed so v3 entries don't serve for v4.

### 3.4 `[x]` Settings UI: "Deep summaries" toggle
- Panel requests `https://*/*` optional permission on user gesture (`chrome.permissions.request`); shows granted/denied state; copy explains exactly what it's used for.
- New contract messages: `permissions/deepFetch` (get), `settings/setDeepFetch` handled panel-side via `chrome.permissions` directly (no key material involved).

---

## Phase 4 — Spend tracking & budget cap

### 4.1 `[x]` Aggregate usage ledger
- `src/background/storage/usage.ts`: per-month record `{ month: 'YYYY-MM', totalUsd, requests, byModel }` in `storage.local`; written after every generation (summary/compare/overview).

### 4.2 `[x]` Monthly budget cap
- `Preferences` gains `monthlyBudgetUsd` (0 = unlimited). New `AppErrorCode: 'BUDGET_EXCEEDED'`.
- Checked in background before any LLM call; clear actionable error in panel.

### 4.3 `[x]` Settings UI: spend dashboard
- Current-month spend, request count, budget input; contract `usage/get`.

---

## Phase 5 — Key handling improvements

### 5.1 `[x]` Session-only key mode
- `ProviderSettings` gains `keyStorage: 'persistent' | 'session'`. Session mode stores the encrypted key in `chrome.storage.session` (cleared on browser exit, survives SW restarts).
- Settings UI: radio + copy stating the at-rest guarantee honestly (mirrors crypto.ts threat-model comment).

### 5.2 `[x]` Honest security copy in Settings
- Short paragraph: what encryption does/doesn't protect against; recommendation to use a scoped, low-limit API key.

---

## Phase 6 — Custom RSS feeds

### 6.1 `[x]` User-added feeds
- Contracts: `sources/listCustom`, `sources/addCustom {url, name}`, `sources/removeCustom {id}`.
- `storage/customFeeds.ts` (zod-validated, max 20 feeds). Add flow validates by fetching+parsing the feed once (reuses `fetchFeed`).
- Custom feeds participate in every country, `top` category (plus search indexing).
- Host access: covered by deep-fetch optional permission, or per-origin `chrome.permissions.request` from panel on add.
- Settings UI section: list, add (URL + name), remove.

---

## Phase 7 — Topic following & digest

### 7.1 `[x]` Follow topics
- `Preferences.followedTopics: readonly string[]` (cap 10). Follow/unfollow from trending chips and search header.

### 7.2 `[x]` "Following" feed view
- Panel view: per-topic clusters via existing `search/query` path.

### 7.3 `[d]` Scheduled digest notifications (chrome.alarms + notifications permissions)
Deferred: needs notification permission + UX design; documented in §Future.

---

## Phase 8 — UX features

### 8.1 `[x]` Export summary as Markdown (copy to clipboard) from summary view.
### 8.2 `[x]` Story timeline — chronological article list (source + relative time) inside the summary view; data already exists on the cluster.
### 8.3 `[x]` Summary language preference — `Preferences.summaryLanguage` ('auto' = English); injected into prompts ("Respond in X"). Groundwork for multilingual.
### 8.4 `[d]` Search filters (date/source), saved searches — deferred, low risk, panel-only.

---

## Phase 9 — Perspective transparency (bias labels)

### 9.1 `[x]` Static outlet-lean dataset
- `src/background/feeds/lean.ts`: hand-curated indicative lean per sourceId (`left | center-left | center | center-right | right | state | unrated`) with explicit "indicative, not authoritative" disclaimer string. No proprietary AllSides/MBFC data copied.
### 9.2 `[x]` Compare view shows per-source lean chips + coverage-spread line; feed cards unaffected (no editorializing the feed).

---

## Phase 10 — Keyless / local AI

### 10.1 `[x]` Ollama provider (local, no key)
- New `ProviderId: 'ollama'`; client hits `http://localhost:11434/api/chat` (stream). `host_permissions` add `http://localhost/*`. Key field optional for this provider ("(none required)").
- Model list from `/api/tags`, fallback static.
### 10.2 `[d]` WebLLM in-extension model — deferred (bundle size, WebGPU variability).
### 10.3 `[d]` Cross-language clustering — depends on 2.2 embeddings.

---

## Phase 11 — Test & tooling hardening

### 11.1 `[x]` Contract tests pinning Google News assumptions (title " - Publisher" split, redirect unwrap) — extend existing parse tests with full GN fixture.
### 11.2 `[x]` Unit tests for every new module (extract scoring, usage ledger, budget gate, custom feeds, lean map, cluster merge, usage parsing).
### 11.3 `[d]` Playwright E2E loading `dist/` as an unpacked extension (smoke: panel opens, feed renders from fixture). Deferred: needs headed Chrome in CI; scaffold documented in §Future.

---

## Phase 12 — Road to 9/10 (closing the five rated gaps)

### 12.1 `[x]` Embeddings-based semantic clustering (was 2.2, now in scope)
- `llm/embeddings.ts`: batch embedding clients — OpenAI text-embedding-3-small (256-dim),
  Gemini text-embedding-004, Ollama /api/embed. Anthropic/OpenRouter have no embeddings
  API → lexical fallback.
- `feeds/vectorCluster.ts`: pure cosine single-linkage clustering (same window/merge
  semantics as token clustering); unit-tested with synthetic vectors.
- `feeds/embedCache.ts`: storage.session vector cache keyed by article id (bounded, rounded).
- Orchestration in feeds/index: semantic when provider supports it AND budget allows;
  ANY failure → token-Jaccard. Feed loading must never error because of embeddings.
- Embedding spend recorded in the usage ledger.

### 12.2 `[x]` Digest & notifications (was 7.3, now in scope)
- Manifest: `alarms`, `notifications` permissions.
- `Preferences.digestEnabled` (default false) + Settings toggle.
- `background/digest.ts`: 6-hourly alarm → search each followed topic → diff cluster ids
  vs seen-set → one low-noise notification ("N new stories across your topics").
- Notification click opens the side panel (best-effort, current tab).

### 12.3 `[x]` Feed contract monitoring (Google News dependency hardening)
- `feeds/health.ts`: per-source consecutive-failure counter + lastOkAt recorded on every
  aggregate; `sources/health` request; Settings "Source health" list flags sources
  failing ≥3 consecutive fetches.
- `scripts/check-feeds.mjs` + weekly GitHub Actions cron: curl every registered native
  feed URL, fail the job on dead/empty feeds — broken-contract alerts BEFORE users see it.

### 12.4 `[x]` Richer perspective data + blindspot detection
- `shared/lean.ts` gains per-source ownership/funding metadata (public-broadcaster,
  private, nonprofit, state) — factual, not editorial.
- `blindspot()` — Ground-News-style gap callout computed from cluster sources:
  "No right-leaning / left-leaning outlet in this coverage set" (only when ≥3 rated
  sources, so small clusters don't false-positive). Shown in compare view.

### 12.5 `[x]` Playwright E2E (was 11.3, now in scope)
- `@playwright/test` devDep, `playwright.config.ts`, `test/e2e/extension.spec.ts`:
  loads dist/ as an unpacked extension (new headless), asserts SW registers, panel
  renders, feed reaches a terminal state (cards / empty / error card — never stuck),
  settings screen renders all sections.
- `npm run test:e2e`; separate CI job (build → playwright install → e2e).
- vitest excludes test/e2e.

---

## Future / deferred backlog (explicitly NOT lost)

- **GDELT backbone** (1.6): replace Google News proxy for CNN/Reuters/search; free global event data, pre-clustered, multi-language.
- **Search filters & saved searches** (8.4).
- **WebLLM** (10.2).
- **Cross-language clustering** via multilingual embedding models (12.1 enables this).
- **Reddit/community sources**: hnrss done; Reddit deferred (rate limits, content risk).
- **Fact-check layer**: Google Fact Check Tools API on compare view.
- **Reactive panel layer**: ~3KB signals lib if views keep growing (rendering is fine today).
- **feedback/submit consumer**: per-model quality stats in Settings from stored verdicts.

---

## Execution order & gates

1. Phase 0 → `npm run check` ✓
2. Phase 1 (curl-verify every URL first) → check ✓
3. Phase 2 → check ✓
4. Phase 4 + 5 (storage/contracts churn together) → check ✓
5. Phase 8.1–8.3 (small UI wins) → check ✓
6. Phase 3 (offscreen extraction — biggest change, isolated behind optional permission) → check ✓
7. Phase 9, 10.1, 6, 7.1–7.2 → check ✓
8. Phase 11 wrap-up, bump version to 1.3, update ARCHITECTURE.md → final `npm run check` + `npm run build` ✓

**Invariants that must hold throughout** (from ARCHITECTURE.md):
- Panel ↔ background only via typed contracts; no cross imports.
- TS strict, no `any`; zod for external input; `Result<T>` across async boundaries.
- No file > 300 lines, no function > 50 lines.
- Dynamic text → `textContent` only.
- LLM output parsed defensively; key never crosses to panel; key never logged.
