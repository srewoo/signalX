import type { Result } from '../../../shared/contracts';
import type { OnDelta, ProviderClient, StreamOptions, StreamSuccess } from '../provider';
import { readSse, runStream } from '../provider';

/** gpt-5*, o-series and newer require max_completion_tokens (OpenAI endpoint only). */
function isGpt5Family(model: string): boolean {
  return /^(gpt-5|o\d)/.test(model);
}

/** OpenAI Chat Completions client with SSE streaming. */
function makeClient(endpoint: string, extraHeaders: Readonly<Record<string, string>> = {}): ProviderClient {
  return {
    async streamCompletion(opts: StreamOptions, onDelta: OnDelta): Promise<Result<StreamSuccess>> {
      return runStream(
        () =>
          fetch(endpoint, {
            method: 'POST',
            signal: opts.signal,
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${opts.apiKey}`,
              ...extraHeaders,
            },
            body: JSON.stringify({
              model: opts.model,
              // GPT-5-family models reject the legacy `max_tokens` param and
              // require `max_completion_tokens`; older models accept it too only
              // on the OpenAI endpoint, so branch on model family for safety.
              ...(isGpt5Family(opts.model)
                ? { max_completion_tokens: opts.maxTokens }
                : { max_tokens: opts.maxTokens }),
              stream: true,
              // Ask for real token usage in the final stream chunk (supported
              // by both OpenAI and OpenRouter).
              stream_options: { include_usage: true },
              messages: [
                { role: 'system', content: opts.system },
                { role: 'user', content: opts.user },
              ],
            }),
          }),
        async (res) => {
          let text = '';
          let usage: { inputTokens: number; outputTokens: number } | undefined;
          await readSse(
            res,
            (data) => {
              if (data === '[DONE]') return;
              try {
                const evt = JSON.parse(data) as {
                  choices?: { delta?: { content?: string } }[];
                  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
                };
                const piece = evt.choices?.[0]?.delta?.content;
                if (piece) {
                  text += piece;
                  onDelta(piece);
                }
                // With include_usage, the final chunk carries real token counts.
                if (evt.usage && typeof evt.usage.prompt_tokens === 'number') {
                  usage = {
                    inputTokens: evt.usage.prompt_tokens,
                    outputTokens: evt.usage.completion_tokens ?? 0,
                  };
                }
              } catch {
                /* ignore malformed SSE chunk */
              }
            },
            opts.signal,
          );
          return { text, ...(usage ? { usage } : {}) };
        },
      );
    },
  };
}

export const openaiClient: ProviderClient = makeClient('https://api.openai.com/v1/chat/completions');

/** OpenRouter is OpenAI-compatible; only the endpoint and a referer header differ. */
export const openrouterClient: ProviderClient = makeClient(
  'https://openrouter.ai/api/v1/chat/completions',
  { 'HTTP-Referer': 'https://signalx.extension', 'X-Title': 'SignalX' },
);
