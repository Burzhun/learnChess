'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { Chess, gameStatus, type Square } from '@chess-coach/chess-core';
import {
  strengthLevelSchema,
  type StrengthLevel,
} from '@chess-coach/contracts';
import { usePreferences } from '../features/preferences';
import { BOARD_THEMES } from '../features/board-themes';
import { STRENGTH_LEVELS } from '../features/strengths';
import {
  SETUP_SQUARES,
  canCastleInSetup,
  clearSetupPieces,
  moveSetupPiece,
  placeSetupPiece,
  playableSetupFen,
  setupFen,
  setupFromFen,
  type PositionSetup,
  type SetupPiece,
} from '../features/position-setup';
import { Button } from './ui/button';
import { BoardColors } from './board-colors';

const names = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
} as const;
type Tool = 'move' | 'erase' | SetupPiece;
const pieceName = (piece: SetupPiece) =>
  `${piece.color === 'w' ? 'White' : 'Black'} ${names[piece.type]}`;
function Piece({ piece }: { piece: SetupPiece }) {
  const Render = defaultPieces[piece.color + piece.type.toUpperCase()];
  return Render ? (
    <span aria-hidden="true" className="setup-piece">
      <Render />
    </span>
  ) : null;
}
export function PositionEditor({
  initialFen,
  color,
  difficulty,
  onCancel,
  onStart,
}: {
  initialFen: string;
  color: 'white' | 'black';
  difficulty: StrengthLevel;
  onCancel: () => void;
  onStart: (
    fen: string,
    color: 'white' | 'black',
    difficulty: StrengthLevel,
  ) => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [setup, setSetup] = useState(() => setupFromFen(initialFen));
  const [tool, setTool] = useState<Tool>('move');
  const [from, setFrom] = useState<Square | null>(null);
  const [playerColor, setPlayerColor] = useState(color);
  const [level, setLevel] = useState(difficulty);
  const [message, setMessage] = useState('');
  const squares =
    playerColor === 'white' ? SETUP_SQUARES : [...SETUP_SQUARES].reverse();
  const [focused, setFocused] = useState<Square>(squares[0]!);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const theme =
    BOARD_THEMES[usePreferences((state) => state.preferences.boardTheme)];
  let fen: string | undefined,
    problem: string | undefined,
    status: string | undefined;
  try {
    fen = playableSetupFen(setup);
    status = gameStatus(new Chess(fen));
  } catch (error) {
    problem =
      error instanceof Error
        ? error.message
        : 'Check this position before starting.';
  }
  function change(action: () => PositionSetup) {
    try {
      setSetup(action());
      setMessage('');
      setFrom(null);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Could not edit this square.',
      );
    }
  }
  function choose(square: Square) {
    if (tool === 'move') {
      if (from) change(() => moveSetupPiece(setup, from, square));
      else if (setup.pieces[square]) {
        setFrom(square);
        setMessage(
          `Move ${pieceName(setup.pieces[square]!)} from ${square}: choose a destination.`,
        );
      }
    } else
      change(() =>
        placeSetupPiece(setup, square, tool === 'erase' ? null : tool),
      );
  }
  const selectTool = (next: Tool) => {
    setTool(next);
    setFrom(null);
    setMessage('');
  };
  return (
    <section className="position-editor" aria-labelledby={`${id}-title`}>
      <div className="workspace-title">
        <div>
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
            Custom position
          </h2>
          <p className="subtle">
            Arrange both sides, then start a new Stockfish game. Both kings stay
            on the board.
          </p>
        </div>
        <Button icon="close" onClick={onCancel}>
          Cancel setup
        </Button>
      </div>
      <div className="position-editor-layout">
        <div>
          <div
            className="setup-board"
            role="group"
            aria-label="Position editor board"
            aria-describedby={`${id}-instructions`}
          >
            {squares.map((square, index) => {
              const piece = setup.pieces[square];
              const dark =
                ('abcdefgh'.indexOf(square[0]!) + Number(square[1])) % 2 === 1;
              return (
                <button
                  key={square}
                  ref={(element) => {
                    buttons.current[square] = element;
                  }}
                  type="button"
                  className="setup-square"
                  style={{ backgroundColor: dark ? theme.dark : theme.light }}
                  aria-label={`${square}, ${piece ? pieceName(piece) : 'empty'}`}
                  aria-pressed={from === square}
                  tabIndex={focused === square ? 0 : -1}
                  onFocus={() => setFocused(square)}
                  onClick={() => choose(square)}
                  draggable={tool === 'move' && !!piece}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', square);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    change(() =>
                      moveSetupPiece(
                        setup,
                        event.dataTransfer.getData('text/plain'),
                        square,
                      ),
                    );
                  }}
                  onKeyDown={(event) => {
                    const next =
                      event.key === 'ArrowRight' && index % 8 < 7
                        ? index + 1
                        : event.key === 'ArrowLeft' && index % 8 > 0
                          ? index - 1
                          : event.key === 'ArrowDown' && index < 56
                            ? index + 8
                            : event.key === 'ArrowUp' && index >= 8
                              ? index - 8
                              : event.key === 'Home'
                                ? index - (index % 8)
                                : event.key === 'End'
                                  ? index - (index % 8) + 7
                                  : null;
                    if (next !== null) {
                      event.preventDefault();
                      buttons.current[squares[next]!]?.focus();
                    }
                  }}
                >
                  <span className="setup-coordinate">{square}</span>
                  {piece && <Piece piece={piece} />}
                </button>
              );
            })}
          </div>
          <p id={`${id}-instructions`} className="subtle">
            Move: drag or select a piece and its destination. Add: choose a
            piece below, then a square. Use arrow keys to navigate the board.
          </p>
          <div className="controls setup-tools">
            <Button
              icon="forward"
              aria-pressed={tool === 'move'}
              onClick={() => selectTool('move')}
            >
              Move pieces
            </Button>
            <Button
              icon="close"
              aria-pressed={tool === 'erase'}
              onClick={() => selectTool('erase')}
            >
              Erase piece
            </Button>
          </div>
          <div className="setup-palette" role="group" aria-label="Add pieces">
            {(['w', 'b'] as const).map((pieceColor) => (
              <div key={pieceColor} className="setup-palette-row">
                {(['k', 'q', 'r', 'b', 'n', 'p'] as const).map((type) => {
                  const piece = { type, color: pieceColor };
                  return (
                    <button
                      type="button"
                      key={type}
                      className="setup-palette-piece"
                      aria-label={`Place ${pieceName(piece)}`}
                      title={`Place ${pieceName(piece)}`}
                      aria-pressed={
                        typeof tool === 'object' &&
                        tool.type === type &&
                        tool.color === pieceColor
                      }
                      onClick={() => selectTool(piece)}
                    >
                      <Piece piece={piece} />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="panel setup-options">
          <h3>Game setup</h3>
          <div className="stack">
            <label htmlFor={`${id}-side`}>Your side</label>
            <select
              id={`${id}-side`}
              value={playerColor}
              onChange={(event) =>
                setPlayerColor(event.target.value as 'white' | 'black')
              }
            >
              <option value="white">White</option>
              <option value="black">Black</option>
            </select>
            <label htmlFor={`${id}-turn`}>Side to move</label>
            <select
              id={`${id}-turn`}
              value={setup.turn}
              onChange={(event) =>
                setSetup({
                  ...setup,
                  turn: event.target.value as 'w' | 'b',
                  enPassant: '-',
                })
              }
            >
              <option value="w">White</option>
              <option value="b">Black</option>
            </select>
            <label htmlFor={`${id}-level`}>Difficulty</label>
            <select
              id={`${id}-level`}
              value={level}
              onChange={(event) =>
                setLevel(strengthLevelSchema.parse(event.target.value))
              }
            >
              {STRENGTH_LEVELS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <p className="subtle">Coaching uses the same difficulty.</p>
          <fieldset className="setup-castling">
            <legend>Allow castling</legend>
            {(['K', 'Q', 'k', 'q'] as const).map((right) => (
              <label key={right} className="check-label">
                <input
                  type="checkbox"
                  checked={setup.castling.includes(right)}
                  disabled={!canCastleInSetup(setup, right)}
                  onChange={(event) =>
                    setSetup({
                      ...setup,
                      castling: event.target.checked
                        ? [...setup.castling, right]
                        : setup.castling.filter((item) => item !== right),
                    })
                  }
                />
                {
                  {
                    K: 'White kingside',
                    Q: 'White queenside',
                    k: 'Black kingside',
                    q: 'Black queenside',
                  }[right]
                }
              </label>
            ))}
          </fieldset>
          <BoardColors />
          <div className="controls">
            <Button
              icon="reset"
              onClick={() => change(() => clearSetupPieces(setup))}
            >
              Clear pieces
            </Button>
            <Button icon="knight" onClick={() => change(() => setupFromFen())}>
              Standard start
            </Button>
          </div>
          <p className="subtle">
            {Object.keys(setup.pieces).length}/32 pieces. Extra queens and other
            pieces are allowed. Selecting a king moves the existing king.
          </p>
          <p role="status" className="setup-status">
            {message}
            {message && <br />}
            {problem || status}
          </p>
          <Button
            icon="play"
            variant="default"
            disabled={!fen}
            onClick={() => {
              if (fen) onStart(fen, playerColor, level);
            }}
          >
            Start this position
          </Button>
          <details>
            <summary>Position FEN</summary>
            <code className="fen">{setupFen(setup)}</code>
          </details>
        </div>
      </div>
    </section>
  );
}
