'use client';
import { useMemo } from 'react';
import type { Study } from '@chess-coach/study-tree';
import { identifyOpening, OPENING_SOURCE } from '../features/openings';

export function OpeningGuide({ study }: { study: Study }) {
  const result = useMemo(() => identifyOpening(study), [study]);
  if (['later', 'terminal', 'tactical', 'invalid'].includes(result.status))
    return null;
  return (
    <section
      className="opening-guide"
      aria-label="Opening guide"
      data-testid="opening-guide"
    >
      {result.status === 'matched' ? (
        <>
          <p className="eyebrow">
            {result.opening.kind === 'gambit' ? 'Gambit' : 'Opening'} · ECO{' '}
            {result.opening.eco}
          </p>
          <h3>{result.opening.name}</h3>
          <p>{result.opening.idea}</p>
          <p className="subtle">
            <strong>Reference moves:</strong> {result.opening.pgn}
          </p>
          <p>
            <strong>Ideas to consider:</strong> {result.opening.watch}
          </p>
          {result.matchedPly < result.selectedPly && (
            <p className="subtle">
              Last recognized position: after {result.lastMove}. Your
              continuation goes beyond this catalog entry.
            </p>
          )}
          <p className="subtle">
            Opening background, not a verdict on this move.{' '}
            <a href={OPENING_SOURCE} target="_blank" rel="noreferrer">
              Lichess opening names
            </a>{' '}
            · <a href="/openings/CC0-1.0.txt">CC0</a>
          </p>
        </>
      ) : (
        <>
          <h3>Opening guide</h3>
          <p>
            {result.status === 'custom'
              ? 'Opening identification needs the move history from the standard starting position.'
              : result.status === 'start'
                ? 'Play the first moves to identify an opening or gambit.'
                : 'No opening identified in the local catalog yet.'}
          </p>
          <p className="subtle">
            Not every opening is a gambit. This guide recognizes a small set of
            common reference positions during the first ten moves.
          </p>
        </>
      )}
    </section>
  );
}
