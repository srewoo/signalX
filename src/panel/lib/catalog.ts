/** Static display catalogs: countries, categories, providers, models, profiles. */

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

interface ProviderInfo { readonly id: ProviderId; readonly name: string; readonly billingUrl: string; readonly keyUrl: string; readonly keyNote: string }

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'anthropic', name: 'Anthropic', billingUrl: 'https://console.anthropic.com/settings/billing', keyUrl: 'https://console.anthropic.com/settings/keys', keyNote: 'You pay that company for what you use.' },
  { id: 'openai', name: 'OpenAI', billingUrl: 'https://platform.openai.com/account/billing', keyUrl: 'https://platform.openai.com/api-keys', keyNote: 'You pay that company for what you use.' },
  { id: 'gemini', name: 'Gemini', billingUrl: 'https://aistudio.google.com/app/billing', keyUrl: 'https://aistudio.google.com/apikey', keyNote: "Google offers a free tier with limits, and may use what free-tier keys send to improve its products." },
  { id: 'openrouter', name: 'OpenRouter', billingUrl: 'https://openrouter.ai/credits', keyUrl: 'https://openrouter.ai/keys', keyNote: 'You pay that company for what you use.' },
  { id: 'ollama', name: 'Ollama (local)', billingUrl: 'https://ollama.com/download', keyUrl: 'https://ollama.com/download', keyNote: '' },
  { id: 'nano', name: 'Chrome AI (free)', billingUrl: 'https://developer.chrome.com/docs/ai/get-started', keyUrl: 'https://developer.chrome.com/docs/ai/get-started', keyNote: '' },
];

const FALLBACK_PROVIDER: ProviderInfo = PROVIDERS[0] ?? { id: 'anthropic', name: 'Anthropic', billingUrl: 'https://console.anthropic.com/settings/billing', keyUrl: 'https://console.anthropic.com/settings/keys', keyNote: 'You pay that company for what you use.' };

export function provider(id: ProviderId): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? FALLBACK_PROVIDER;
}

export const MODELS: Readonly<Record<ProviderId, readonly { id: string; label: string }[]>> = {
  anthropic: [
    { id: 'claude-haiku-4-5', label: 'claude-haiku-4-5 (recommended: fast, cheap)' },
    { id: 'claude-sonnet-4-6', label: 'claude-sonnet-4-6 (balanced)' },
    { id: 'claude-opus-4-8', label: 'claude-opus-4-8 (highest quality)' },
  ],
  openai: [
    { id: 'gpt-5-mini', label: 'gpt-5-mini (recommended: fast, cheap)' },
    { id: 'gpt-5.1', label: 'gpt-5.1 (balanced)' },
    { id: 'gpt-5-nano', label: 'gpt-5-nano (fastest · cheapest)' },
  ],
  gemini: [
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash (recommended: fast, cheap)' },
    { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite (fastest · cheapest)' },
    { id: 'gemini-3-pro-preview', label: 'gemini-3-pro-preview (highest quality)' },
  ],
  openrouter: [
    { id: 'anthropic/claude-haiku-4.5', label: 'claude-haiku-4.5 (via OpenRouter)' },
    { id: 'openai/gpt-5-mini', label: 'gpt-5-mini (via OpenRouter)' },
    { id: 'google/gemini-2.5-flash', label: 'gemini-2.5-flash (via OpenRouter)' },
  ],
  ollama: [
    { id: 'llama3.2', label: 'llama3.2 (local, no key needed)' },
    { id: 'mistral', label: 'mistral (local, no key needed)' },
    { id: 'qwen2.5', label: 'qwen2.5 (local, no key needed)' },
  ],
  nano: [{ id: 'gemini-nano', label: 'Gemini Nano (on-device, free)' }],
};

/** Recommended (first) model id for a provider, guaranteed defined. */
export function defaultModel(id: ProviderId): string {
  return MODELS[id][0]?.id ?? 'claude-haiku-4-5';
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
