/** Static display catalogs: countries, categories, providers, models, source pips. */

import type { CountryCode, Category, ProfileId, ProviderId, SummaryType } from '../../shared/contracts';

export const COUNTRIES: readonly { code: CountryCode; name: string }[] = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'AU', name: 'Australia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'AE', name: 'UAE' },
  { code: 'CA', name: 'Canada' },
  { code: 'IE', name: 'Ireland' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'JP', name: 'Japan' },
  { code: 'BR', name: 'Brazil' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'GLOBAL', name: 'Global' },
];

export function country(code: CountryCode): { name: string } {
  return COUNTRIES.find((c) => c.code === code) ?? { name: 'Global' };
}

export const CATEGORIES: readonly { id: Category; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'tech', label: 'Tech' },
  { id: 'business', label: 'Business' },
  { id: 'finance', label: 'Finance' },
  { id: 'politics', label: 'Politics' },
  { id: 'sports', label: 'Sports' },
  { id: 'world', label: 'World' },
];

export const SUMMARY_TABS: readonly { type: SummaryType; label: string }[] = [
  { type: 'short', label: 'Short' },
  { type: 'detailed', label: 'Detailed' },
  { type: 'keyfacts', label: 'Key Facts' },
];

export const SUMMARY_LENGTHS: readonly { type: SummaryType; label: string }[] = [
  { type: 'short', label: 'Short (100 words)' },
  { type: 'detailed', label: 'Detailed (300 words)' },
  { type: 'keyfacts', label: 'Key Facts (bullets)' },
];

interface ProviderInfo { readonly id: ProviderId; readonly name: string; readonly billingUrl: string }

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'anthropic', name: 'Anthropic', billingUrl: 'https://console.anthropic.com/settings/billing' },
  { id: 'openai', name: 'OpenAI', billingUrl: 'https://platform.openai.com/account/billing' },
  { id: 'gemini', name: 'Gemini', billingUrl: 'https://aistudio.google.com/app/billing' },
  { id: 'openrouter', name: 'OpenRouter', billingUrl: 'https://openrouter.ai/credits' },
  { id: 'ollama', name: 'Ollama (local)', billingUrl: 'https://ollama.com/download' },
  { id: 'nano', name: 'Chrome AI (free)', billingUrl: 'https://developer.chrome.com/docs/ai/get-started' },
];

const FALLBACK_PROVIDER: ProviderInfo = PROVIDERS[0] ?? { id: 'anthropic', name: 'Anthropic', billingUrl: 'https://console.anthropic.com/settings/billing' };

export function provider(id: ProviderId): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? FALLBACK_PROVIDER;
}

export const MODELS: Readonly<Record<ProviderId, readonly { id: string; label: string }[]>> = {
  anthropic: [
    { id: 'claude-haiku-4-5', label: 'claude-haiku-4-5 (fast · cheap — recommended)' },
    { id: 'claude-sonnet-4-6', label: 'claude-sonnet-4-6 (balanced)' },
    { id: 'claude-opus-4-8', label: 'claude-opus-4-8 (highest quality)' },
  ],
  openai: [
    { id: 'gpt-5-mini', label: 'gpt-5-mini (fast · cheap — recommended)' },
    { id: 'gpt-5.1', label: 'gpt-5.1 (balanced)' },
    { id: 'gpt-5-nano', label: 'gpt-5-nano (fastest · cheapest)' },
  ],
  gemini: [
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash (fast · cheap — recommended)' },
    { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite (fastest · cheapest)' },
    { id: 'gemini-3-pro-preview', label: 'gemini-3-pro-preview (highest quality)' },
  ],
  openrouter: [
    { id: 'anthropic/claude-haiku-4.5', label: 'claude-haiku-4.5 (via OpenRouter)' },
    { id: 'openai/gpt-5-mini', label: 'gpt-5-mini (via OpenRouter)' },
    { id: 'google/gemini-2.5-flash', label: 'gemini-2.5-flash (via OpenRouter)' },
  ],
  ollama: [
    { id: 'llama3.2', label: 'llama3.2 (local — no key needed)' },
    { id: 'mistral', label: 'mistral (local — no key needed)' },
    { id: 'qwen2.5', label: 'qwen2.5 (local — no key needed)' },
  ],
  nano: [{ id: 'gemini-nano', label: 'Gemini Nano (on-device — free)' }],
};

/** Recommended (first) model id for a provider, guaranteed defined. */
export function defaultModel(id: ProviderId): string {
  return MODELS[id][0]?.id ?? 'claude-haiku-4-5';
}

/** Map a sourceId to a pip CSS class + single-letter initial used in the prototype. */
export function pipClass(sourceId: string): string {
  const map: Record<string, string> = {
    bbc: 'pip-bbc', cnn: 'pip-cnn', reuters: 'pip-reu', reu: 'pip-reu',
    toi: 'pip-toi', ht: 'pip-ht', thehindu: 'pip-toi', ie: 'pip-toi',
  };
  return map[sourceId.toLowerCase()] ?? 'pip-default';
}

/** Perspective card class for the comparison view, by source name. */
export function perspClass(sourceName: string): string {
  const n = sourceName.toLowerCase();
  if (n.includes('bbc')) return 'p-bbc';
  if (n.includes('cnn')) return 'p-cnn';
  if (n.includes('reuters')) return 'p-reu';
  if (n.includes('hindustan')) return 'p-ht';
  if (n.includes('times') || n.includes('hindu') || n.includes('express')) return 'p-toi';
  return '';
}

export function pipInitial(sourceName: string): string {
  return (sourceName.trim()[0] ?? '?').toUpperCase();
}

/** Summary profiles for Settings, plus the section headings each one uses. */
export const PROFILE_OPTIONS: readonly { id: ProfileId | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto (match each story)' },
  { id: 'general', label: 'General news' },
  { id: 'tech-news', label: 'Tech news' },
  { id: 'tech-blog', label: 'Engineering deep dives' },
  { id: 'ai-creator', label: 'AI content creator' },
  { id: 'finance-news', label: 'Finance news' },
];

export interface SectionLabels {
  readonly what: string;
  readonly events: string;
  readonly next: string;
}

export const PROFILE_SECTIONS: Readonly<Record<ProfileId, SectionLabels>> = {
  general: { what: 'What happened', events: 'Key events', next: 'What happens next' },
  'tech-news': { what: 'What changed', events: 'Key details', next: 'Impact' },
  'tech-blog': { what: 'Background & problem', events: 'Approach', next: 'Takeaways' },
  'ai-creator': { what: 'Summary', events: 'Hooks', next: 'Content angles' },
  'finance-news': { what: 'What moved', events: 'Key figures', next: 'What to watch' },
};
