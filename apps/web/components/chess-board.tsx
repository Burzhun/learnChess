'use client';

import {
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Chessboard,
  defaultPieces,
  type PieceRenderObject,
  type Arrow,
} from 'react-chessboard';
import { type Chess, type Square } from '@chess-coach/chess-core';
import { Button } from './ui/button';
import { usePreferences } from '../features/preferences';
import { BOARD_THEMES } from '../features/board-themes';
const subscribe = () => () => {};
export const accessiblePieces: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([code, Render]) => [
    code,
    (props: Parameters<typeof Render>[0]) => (
      <span
        role="img"
        aria-label={`${code[0] === 'w' ? 'White' : 'Black'} ${{ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[code[1]!.toLowerCase() as 'p'] ?? 'piece'}${props?.square ? ` on ${props.square}` : ''}`}
        style={{ display: 'block', width: '100%', height: '100%' }}
      >
        <Render {...props} />
      </span>
    ),
  ]),
);

export function Board({
  game,
  onMove,
  orientation,
  disabled = false,
  highlights = [],
  controls,
  planArrows = [],
  planDescriptionId,
}: {
  game: Chess;
  onMove: (uci: string) => boolean;
  orientation: 'white' | 'black';
  disabled?: boolean;
  highlights?: Square[];
  controls?: ReactNode;
  planArrows?: Arrow[];
  planDescriptionId?: string;
}) {
  const theme =
    BOARD_THEMES[usePreferences((state) => state.preferences.boardTheme)];
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [from, setFrom] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const styles: Record<string, CSSProperties> = {};
  for (const square of highlights)
    styles[square] = { backgroundColor: '#e8a64a99' };
  if (from) {
    styles[from] = { backgroundColor: '#d3b95099' };
    for (const move of game.moves({ square: from, verbose: true }))
      styles[move.to] = {
        backgroundImage:
          'radial-gradient(circle, #112d3b88 24%, transparent 27%)',
      };
  }
  if (game.isCheck()) {
    const king = game
      .board()
      .flat()
      .find((piece) => piece?.type === 'k' && piece.color === game.turn());
    if (king) styles[king.square] = { backgroundColor: '#c24141' };
  }
  function attempt(source: string, target: string): boolean {
    if (disabled || game.isGameOver()) return false;
    const legal = game
      .moves({ verbose: true })
      .filter((move) => move.from === source && move.to === target);
    if (!legal.length) return false;
    if (legal.some((move) => move.promotion)) {
      setPromotion({ from: source, to: target });
      return false;
    }
    const accepted = onMove(source + target);
    if (accepted) {
      setFrom(null);
      setError('');
    }
    return accepted;
  }
  return (
    <>
      <div
        className="board-frame"
        data-testid="chessboard"
        role="group"
        aria-label="Chessboard"
        aria-describedby={planDescriptionId}
      >
        <Chessboard
          options={{
            id: 'study-board',
            position: game.fen(),
            boardOrientation: orientation,
            pieces: accessiblePieces,
            darkSquareStyle: { backgroundColor: theme.dark },
            lightSquareStyle: { backgroundColor: theme.light },
            darkSquareNotationStyle: { color: '#101820' },
            lightSquareNotationStyle: { color: '#101820' },
            squareStyles: styles,
            arrows: planArrows,
            allowDragging:
              ready && !disabled && !game.isGameOver() && !promotion,
            animationDurationInMs: 150,
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              targetSquare ? attempt(sourceSquare, targetSquare) : false,
            onSquareClick: ({ square }) => {
              if (disabled) return;
              if (from && attempt(from, square)) return;
              const piece = game.get(square as Square);
              setFrom(piece?.color === game.turn() ? (square as Square) : null);
            },
          }}
        />
      </div>
      {controls}
      {promotion && (
        <div
          role="dialog"
          aria-label="Choose promotion piece"
          className="panel"
        >
          <p>Promote pawn to</p>
          <div className="controls">
            {(['q', 'r', 'b', 'n'] as const).map((piece) => (
              <Button
                key={piece}
                disabled={disabled}
                onClick={() => {
                  onMove(promotion.from + promotion.to + piece);
                  setPromotion(null);
                  setFrom(null);
                }}
              >
                {{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[piece]}
              </Button>
            ))}
            <Button icon="close" onClick={() => setPromotion(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <form
        className="controls move-entry"
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          if (onMove(input.trim().toLowerCase())) {
            setInput('');
            setFrom(null);
            setError('');
          } else setError('Enter a legal UCI move, for example e2e4 or a7a8n.');
        }}
      >
        <label htmlFor="uci">Play a move</label>
        <input
          id="uci"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="e2e4"
          maxLength={5}
          autoComplete="off"
          disabled={disabled || !ready || game.isGameOver()}
        />
        <Button
          icon="play"
          type="submit"
          disabled={disabled || !ready || game.isGameOver()}
        >
          Play
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
