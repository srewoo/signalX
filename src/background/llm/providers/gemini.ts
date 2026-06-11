import type { Result } from '../../../shared/contracts';
import type { OnDelta, ProviderClient, StreamOptions, StreamSuccess } from '../provider';
import { readSse, runStream } from '../provider';

/** Google Gemini generateContent client with SSE streaming (alt=sse). */
export const geminiClient: ProviderClient = {
  async streamCompletion(opts: StreamOptions, onDelta: OnDelta): Promise<Result<StreamSuccess>> {
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}` +
      `:streamGenerateContent?alt=sse`;
    return runStream(
      () =>
        fetch(endpoint, {
          method: 'POST',
          signal: opts.signal,
          // Key goes in the x-goog-api-key header, never the URL query string,
          // so it can't leak via request logs, history, or referrers.
          headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: opts.system }] },
            contents: [{ role: 'user', parts: [{ text: opts.user }] }],
            generationConfig: { maxOutputTokens: opts.maxTokens },
          }),
        }),
      async (res) => {
        let text = '';
        let usage: { inputTokens: number; outputTokens: number } | undefined;
        await readSse(
          res,
          (data) => {
            try {
              const evt = JSON.parse(data) as {
                candidates?: { content?: { parts?: { text?: string }[] } }[];
                usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
              };
              const parts = evt.candidates?.[0]?.content?.parts ?? [];
              for (const p of parts) {
                if (p.text) {
                  text += p.text;
                  onDelta(p.text);
                }
              }
              // usageMetadata appears on chunks with cumulative counts; the
              // last one seen is the final total.
              if (evt.usageMetadata && typeof evt.usageMetadata.promptTokenCount === 'number') {
                usage = {
                  inputTokens: evt.usageMetadata.promptTokenCount,
                  outputTokens: evt.usageMetadata.candidatesTokenCount ?? 0,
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
