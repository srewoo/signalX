import { RESEARCH_PROVIDERS, type ProviderId, type ProviderSettings, type ResearchSource } from '../../shared/contracts';

/**
 * Provider-native grounded web search, one request shape + response parser per
 * provider (no shared wire format exists). Raw fetch, matching the streaming
 * clients in ./providers. Parsers are pure and exported for unit tests.
 * Nano and Ollama have no hosted search, so they are unsupported.
 */

export const GROUNDED_PROVIDERS: ReadonlySet<ProviderId> = new Set(RESEARCH_PROVIDERS);

/** Flat per-request search fee estimate (USD), added to the token estimate for the budget. */
export const SEARCH_FEE_USD: Partial<Record<ProviderId, number>> = {
  anthropic: 0.03, // $10 / 1k searches × max_uses 3
  openai: 0.025, // ~$10–25 / 1k web_search calls
  gemini: 0.035, // ~$35 / 1k grounded prompts
  openrouter: 0.02, // $4 / 1k results × 5 results
};

export interface GroundedOutput {
  readonly text: string;
  readonly sources: readonly ResearchSource[];
}

export interface GroundedRequest {
  readonly url: string;
  readonly init: RequestInit;
}

const MAX_SOURCES = 6;
const MAX_SEARCHES = 3;

/** https-only, de-duplicated, bounded. Titles fall back to the hostname. */
export function cleanSources(raw: readonly { url?: unknown; title?: unknown }[]): readonly ResearchSource[] {
  const seen = new Set<string>();
  const out: ResearchSource[] = [];
  for (const r of raw) {
    if (typeof r.url !== 'string' || !/^https:\/\//i.test(r.url) || seen.has(r.url)) continue;
    seen.add(r.url);
    const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : new URL(r.url).hostname;
    out.push({ url: r.url, title: title.slice(0, 200) });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

/** Dynamic-filtering web search needs Opus/Sonnet 4.6+; older Claude models use the basic tool. */
export function anthropicSearchTool(model: string): string {
  return /claude-(?:opus|sonnet)-(?:4-[6-9]|[5-9])/.test(model) ? 'web_search_20260209' : 'web_search_20250305';
}

export function buildGroundedRequest(
  s: ProviderSettings,
  system: string,
  user: string,
  maxTokens: number,
): GroundedRequest | null {
  const json = (url: string, headers: Record<string, string>, body: unknown): GroundedRequest => ({
    url,
    init: { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) },
  });
  switch (s.provider) {
    case 'anthropic':
      return json('https://api.anthropic.com/v1/messages', {
        'x-api-key': s.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      }, {
        model: s.model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
        tools: [{ type: anthropicSearchTool(s.model), name: 'web_search', max_uses: MAX_SEARCHES }],
      });
    case 'openai':
      return json('https://api.openai.com/v1/responses', { authorization: `Bearer ${s.apiKey}` }, {
        model: s.model,
        instructions: system,
        input: user,
        max_output_tokens: maxTokens,
        tools: [{ type: 'web_search' }],
      });
    case 'gemini':
      return json(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`,
        { 'x-goog-api-key': s.apiKey },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          tools: [{ google_search: {} }],
          generationConfig: { maxOutputTokens: maxTokens },
        },
      );
    case 'openrouter':
      return json('https://openrouter.ai/api/v1/chat/completions', {
        authorization: `Bearer ${s.apiKey}`,
        'HTTP-Referer': 'https://signalx.extension',
        'X-Title': 'SignalX',
      }, {
        model: s.model,
        max_tokens: maxTokens,
        plugins: [{ id: 'web', max_results: 5 }],
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      });
    default:
      return null;
  }
}

type Json = Record<string, unknown>;
const arr = (v: unknown): readonly Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const obj = (v: unknown): Json => (typeof v === 'object' && v !== null ? (v as Json) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Anthropic: text blocks carry web_search_result_location citations; result blocks list pages. */
function parseAnthropic(body: Json): GroundedOutput {
  const blocks = arr(body.content);
  const text = blocks.filter((b) => b.type === 'text').map((b) => str(b.text)).join('');
  const cited = blocks.flatMap((b) => arr(b.citations)).filter((c) => c.type === 'web_search_result_location');
  // Search errors arrive as a result block whose content is an object, not a list.
  const found = blocks.filter((b) => b.type === 'web_search_tool_result').flatMap((b) => arr(b.content));
  return { text, sources: cleanSources(cited.length > 0 ? cited : found) };
}

/** OpenAI Responses: message items → output_text parts with url_citation annotations. */
function parseOpenAI(body: Json): GroundedOutput {
  const parts = arr(body.output).filter((o) => o.type === 'message').flatMap((o) => arr(o.content));
  const textParts = parts.filter((p) => p.type === 'output_text');
  const notes = textParts.flatMap((p) => arr(p.annotations)).filter((a) => a.type === 'url_citation');
  return { text: textParts.map((p) => str(p.text)).join(''), sources: cleanSources(notes) };
}

/** Gemini: groundingMetadata.groundingChunks[].web.{uri,title}. */
function parseGemini(body: Json): GroundedOutput {
  const cand = obj(arr(body.candidates)[0]);
  const text = arr(obj(cand.content).parts).map((p) => str(p.text)).join('');
  const chunks = arr(obj(cand.groundingMetadata).groundingChunks).map((c) => obj(c.web));
  return { text, sources: cleanSources(chunks.map((w) => ({ url: w.uri, title: w.title }))) };
}

/** OpenRouter: choices[0].message.annotations[].url_citation.{url,title}. */
function parseOpenRouter(body: Json): GroundedOutput {
  const msg = obj(obj(arr(body.choices)[0]).message);
  const notes = arr(msg.annotations).filter((a) => a.type === 'url_citation').map((a) => obj(a.url_citation));
  return { text: str(msg.content), sources: cleanSources(notes) };
}

export function parseGrounded(provider: ProviderId, body: unknown): GroundedOutput {
  const b = obj(body);
  switch (provider) {
    case 'anthropic': return parseAnthropic(b);
    case 'openai': return parseOpenAI(b);
    case 'gemini': return parseGemini(b);
    case 'openrouter': return parseOpenRouter(b);
    default: return { text: '', sources: [] };
  }
}
