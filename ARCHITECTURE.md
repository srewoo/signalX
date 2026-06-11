# SignalX — Architecture (v1.4)

## Decision: Serverless extension. No SignalX backend server in MVP.

All logic runs inside the extension. BYOK keys never leave the device except to
the user's chosen AI provider. News fetched directly from public RSS feeds.

```
┌─────────────────────────────── Chrome ───────────────────────────────┐
│  Side Panel (per tab)            Service Worker (MV3)                │
│  src/panel/  ── chrome.runtime ──► src/background/                   │
│  vanilla TS + DOM, no framework   feeds / cluster / llm / extract /  │
│  renders states from prototype    storage / errors                   │
│                                       │         │          │        │
│                                  RSS feeds  AI provider  Offscreen  │
│                                  (30+ srcs) (BYOK/Ollama) document  │
│                                                          src/offscreen/
│                                                          (DOMParser for
│                                                           article text) │
└──────────────────────────────────────────────────────────────────────┘
```

## Module ownership

| Path | Owner | Contents |
|---|---|---|
| `src/shared/` | architect (frozen) | `contracts.ts` — types + message protocol; `lean.ts` — outlet-lean data |
| `src/background/` | backend agent | service worker, feeds, clustering, llm providers, extract pipeline, storage, retry/errors |
| `src/panel/` | UI agent | panel.html, views, components, router, theme |
| `src/offscreen/` | backend agent | offscreen document: DOMParser-based article text extraction |
| `test/` | test agent | Vitest unit tests |

## Hard rules

1. Panel and background communicate ONLY via the typed protocol in `contracts.ts`
   (`Request`/`ResponseMap` over `chrome.runtime.sendMessage`; streaming over
   Port `summary-stream`). No direct imports across `panel/` ↔ `background/`.
2. TypeScript strict. No `any` — `unknown` + type guards. All external input
   (RSS XML, LLM output, storage reads) validated before use.
3. Every async boundary returns `Result<T>` — no thrown errors crossing the
   message boundary; map all failures to `AppError` codes.
4. No file > 300 lines, no function > 50 lines.
5. LLM output is parsed defensively (JSON with fallback extraction); never
   trust it to be well-formed.
6. API key stored via chrome.storage.local with AES-GCM encryption
   (WebCrypto, key derived from a per-install random secret). Never in sync
   storage, never logged.
   Threat model (honest): the AES-GCM key lives in storage.local beside the
   ciphertext, so anyone who can read storage.local can decrypt it.
   This protects against sync leakage and casual at-rest dumps — NOT against a
   local attacker or another extension with storage access. It is sync-leak
   prevention + obfuscation, not real key-management security.
7. Retry policy: 429 → backoff with jitter, max 3, honor Retry-After.
   5xx/timeout → 1 retry. 401/billing → no retry, surface actionable error.
8. Feed cache: chrome.storage.session, 5-min TTL, stale-while-revalidate;
   offline serves stale with `fromCache: true`.
9. Summary cache: keyed `promptVersion+provider+model+type+clusterId`, 24h TTL.
10. Monthly AI budget (Preferences.monthlyBudgetUsd) is a HARD gate checked
    before every paid LLM call; spend is recorded per generation in a monthly
    ledger (storage.local) using real provider-reported token usage when
    available, chars/4 estimate otherwise.
11. Deep summaries: OPTIONAL `https://*/*` host permission, requested from the
    settings UI on user gesture. When granted, the background fetches the full
    article HTML and the offscreen document (the only context with DOMParser)
    extracts readable text; prompts then carry per-article EXCERPT blocks.
    Every failure degrades to snippet-only prompts. Offscreen messages use
    `target: 'signalx-offscreen'`; the worker's router ignores them.
12. Custom feeds: user-added RSS URLs (max 20), validated by a real fetch+parse
    before save; participate in the `top` category and need per-origin optional
    permission granted at add time.
13. Key storage modes: 'persistent' (storage.local) or 'session'
    (storage.session, cleared on browser exit). Exactly one copy exists; the
    other area is cleared on every save. Ollama is keyless (localhost).
14. Clustering is semantic-first: when the configured provider has an
    embeddings API (OpenAI/Gemini/Ollama) and the budget allows, titles are
    embedded (256-dim, session-cached per article) and clustered by cosine
    single-linkage — catching paraphrases and cross-language coverage. ANY
    failure (no key, unsupported provider, budget cap, API error) falls back
    to token-Jaccard. Feed loading must NEVER fail because of embeddings.
15. Digest: opt-in 6-hourly chrome.alarms pass over followed topics; one
    low-noise notification when unseen clusters appear; first run baselines
    silently. Notification click opens the side panel.
16. Feed contract monitoring is two-layer: a per-source consecutive-failure
    ledger surfaced in Settings ("Source health"), and a weekly CI cron
    (scripts/check-feeds.mjs) that fetches every registered native feed with
    two header profiles and fails on dead/empty feeds.
17. E2E: Playwright loads dist/ as an unpacked extension (new headless) and
    smoke-tests SW registration, first-run → feed terminal state, settings
    sections, and offscreen packaging. Runs as a separate CI job.

## Stack

- TypeScript 5 strict, Vite (rollup multi-entry: background, panel), Vitest.
- Zero runtime dependencies in panel; `zod` allowed in background for validation.
- Manifest V3, `side_panel` + `sidePanel` + `offscreen` permissions, host
  permissions for RSS endpoints + AI provider APIs (+ localhost for Ollama),
  optional `https://*/*` for deep summaries / custom feeds.
- CI: GitHub Actions runs typecheck, lint, tests, and build on every push/PR.
