'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Chess, Square } from '@chess-coach/chess-core';
import {
  positionWeaknesses,
  type PositionWeakness,
} from '@chess-coach/chess-analysis';
import { Button } from './ui/button';
export function WeaknessPanel({
  game,
  color,
  onHighlights,
  buttonTarget,
}: {
  game: Chess;
  color: 'w' | 'b';
  onHighlights?: (squares: Square[]) => void;
  buttonTarget?: HTMLDivElement | null;
}) {
  const [report, setReport] = useState<{
    key: string;
    items: PositionWeakness[];
  } | null>(null);
  const key = game.fen() + color;
  const items = report?.key === key ? report.items : null;
  const trigger = (
    <Button
      icon="shield"
      onClick={() => {
        const items = positionWeaknesses(game, color);
        setReport({ key, items });
        onHighlights?.(items.flatMap((item) => item.squares));
      }}
    >
      Show position weaknesses
    </Button>
  );
  return (
    <>
      {buttonTarget && createPortal(trigger, buttonTarget)}
      {(!buttonTarget || items) && (
        <section
          className="panel weakness-panel"
          aria-label="Position weaknesses"
        >
          {!buttonTarget && trigger}
          {items && (
            <div aria-live="polite">
              <h3>{color === 'w' ? 'White' : 'Black'} position</h3>
              {!items.length && (
                <p>
                  No specific weakness established by these local detectors.
                  This does not prove the position is safe.
                </p>
              )}
              {items.map((item, index) => (
                <article key={index}>
                  <strong>{item.title}</strong>
                  <p>{item.text}</p>
                  <p className="subtle">
                    {item.confidence} · {item.squares.join(', ')}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
