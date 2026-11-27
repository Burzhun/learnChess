'use client';
import { useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from '@tanstack/react-query';
import { aiResponseSchema, type AiRequest } from '@chess-coach/contracts';
import { Button } from './ui/button';
export function AiExplanation({ request }: { request: AiRequest }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { mutations: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ExplainAction request={request} />
    </QueryClientProvider>
  );
}
function ExplainAction({ request }: { request: AiRequest }) {
  const key = JSON.stringify(request);
  const mutation = useMutation({
    mutationFn: async (input: { key: string; request: AiRequest }) => {
      const response = await fetch('/api/ai/explain-move', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input.request),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? 'AI rate limit or daily allowance reached. Local coaching is still available.'
            : 'AI unavailable or budget exhausted. Local coaching is still available.',
        );
      return aiResponseSchema.parse(await response.json());
    },
  });
  const current = mutation.variables?.key === key;
  return (
    <div className="ai-explanation">
      <p className="subtle">
        Optional AI sends this position and move to a provider. No study title,
        comments or full game is sent.
      </p>
      <Button
        icon="sparkles"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate({ key, request })}
      >
        {mutation.isPending ? 'Explaining…' : 'Explain in more detail'}
      </Button>
      {current && mutation.error && (
        <p role="status">{mutation.error.message}</p>
      )}
      {current && mutation.data && (
        <div data-testid="ai-result">
          <p className="eyebrow">
            AI-generated · {mutation.data.cached ? 'cached' : 'fresh'}
          </p>
          <p>{mutation.data.explanation.summary}</p>
          <p>{mutation.data.explanation.why}</p>
          <p className="subtle">
            {mutation.data.explanation.caveat} Complex positional reasoning may
            be incomplete.
          </p>
        </div>
      )}
    </div>
  );
}
