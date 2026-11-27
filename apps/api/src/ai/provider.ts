import { z } from 'zod';
import { type AiConfig } from './config';
export interface ProviderResult {
  content: unknown;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}
export interface Provider {
  generate(
    messages: { role: 'system' | 'user'; content: string }[],
    signal: AbortSignal,
  ): Promise<ProviderResult>;
}
const providerSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().max(8000) }) }))
    .min(1)
    .max(4),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
    completion_tokens_details: z
      .object({ reasoning_tokens: z.number().int().nonnegative().optional() })
      .optional(),
  }),
});
export class OpenAiCompatibleProvider implements Provider {
  constructor(private readonly config: AiConfig) {}
  async generate(
    messages: { role: 'system' | 'user'; content: string }[],
    signal: AbortSignal,
  ): Promise<ProviderResult> {
    const response = await fetch(this.config.url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.key}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        max_completion_tokens: this.config.maxOutput,
        response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) throw new Error('Provider unavailable');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Empty provider response');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32000) {
        await reader.cancel();
        throw new Error('Provider response too large');
      }
      chunks.push(value);
    }
    const data = providerSchema.parse(
      JSON.parse(Buffer.concat(chunks).toString('utf8')),
    );
    return {
      content: JSON.parse(data.choices[0]!.message.content),
      inputTokens: data.usage.prompt_tokens,
      outputTokens: data.usage.completion_tokens,
      reasoningTokens:
        data.usage.completion_tokens_details?.reasoning_tokens ?? 0,
    };
  }
}
