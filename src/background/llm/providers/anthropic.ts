import type { Result } from '../../../shared/contracts';
import type { OnDelta, ProviderClient, StreamOptions, StreamSuccess } from '../provider';
import { readSse, runStream } from '../provider';

/** Anthropic Messages API client with SSE streaming (direct browser access). */
export const anthropicClient: ProviderClient = {
  async streamCompletion(opts: StreamOptions, onDelta: OnDelta): Promise<Result<StreamSuccess>> {
    return runStream(
      () =>
        fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: opts.signal,
          headers: {
            'content-type': 'application/json',
            'x-api-key': opts.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: opts.model,
            max_tokens: opts.maxTokens,
            stream: true,
            system: opts.system,
            messages: [{ role: 'user', content: opts.user }],
          }),
        }),
      async (res) => {
        let text = '';
        let inputTokens = 0;
        let outputTokens = 0;
        await readSse(
          res,
          (data) => {
            if (data === '[DONE]') return;
            try {
              const evt = JSON.parse(data) as {
                type?: string;
                delta?: { type?: string; text?: string };
                message?: { usage?: { input_tokens?: number } };
                usage?: { output_tokens?: number };
              };
              if (evt.type === 'content_block_delta' && evt.delta?.text) {
                text += evt.delta.text;
                onDelta(evt.delta.text);
              }
              // Real usage: input_tokens arrives on message_start, the final
              // output_tokens count on message_delta.
              if (evt.type === 'message_start' && evt.message?.usage?.input_tokens) {
                inputTokens = evt.message.usage.input_tokens;
              }
              if (evt.type === 'message_delta' && evt.usage?.output_tokens) {
                outputTokens = evt.usage.output_tokens;
              }
            } catch {
              /* ignore malformed SSE chunk */
            }
          },
          opts.signal,
        );
        return {
          text,
          ...(inputTokens > 0 || outputTokens > 0 ? { usage: { inputTokens, outputTokens } } : {}),
        };
      },
    );
  },
};
