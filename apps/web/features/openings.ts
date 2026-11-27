import {
  Chess,
  DEFAULT_POSITION,
  playUci,
  position,
} from '@chess-coach/chess-core';
import { pathTo, type Study } from '@chess-coach/study-tree';
import book from './opening-book.json';

export const OPENING_SOURCE = `https://github.com/lichess-org/chess-openings/tree/${book.revision}`;
export const OPENING_PLY_LIMIT = 20;
export type OpeningEntry = (typeof book.entries)[number];
export type OpeningIdentification =
  | {
      status: 'matched';
      opening: OpeningEntry;
      matchedPly: number;
      selectedPly: number;
      lastMove: string;
    }
  | {
      status:
        | 'start'
        | 'unknown'
        | 'custom'
        | 'later'
        | 'terminal'
        | 'tactical'
        | 'invalid';
    };
const positionKey = (game: Chess) =>
  game.fen().split(' ').slice(0, 4).join(' ');
let index: Map<string, OpeningEntry> | undefined;
function openingIndex(): Map<string, OpeningEntry> {
  if (index) return index;
  const compiled = new Map<string, OpeningEntry>();
  for (const entry of book.entries) {
    const game = new Chess();
    game.loadPgn(entry.pgn, { strict: true });
    compiled.set(positionKey(game), entry);
  }
  index = compiled;
  return compiled;
}

// Names describe legally reached reference positions, never inferred player intent.
export function identifyOpening(study: Study): OpeningIdentification {
  try {
    const game = position(study.initialFen);
    if (game.fen() !== DEFAULT_POSITION) return { status: 'custom' };
    const history = pathTo(study).flatMap((node) =>
      node.moveUci ? [node.moveUci] : [],
    );
    if (history.length > OPENING_PLY_LIMIT) return { status: 'later' };
    let match: OpeningIdentification = {
      status: history.length ? 'unknown' : 'start',
    };
    const catalog = openingIndex();
    for (const [index, uci] of history.entries()) {
      const move = playUci(game, uci);
      const opening = catalog.get(positionKey(game));
      if (opening)
        match = {
          status: 'matched',
          opening,
          matchedPly: index + 1,
          selectedPly: history.length,
          lastMove: `${move.before.split(' ')[5]}${move.color === 'w' ? '.' : '...'} ${move.san}`,
        };
    }
    if (game.fen() !== study.nodes[study.selectedNodeId]?.fen)
      return { status: 'invalid' };
    if (game.isGameOver()) return { status: 'terminal' };
    if (game.isCheck()) return { status: 'tactical' };
    return match;
  } catch {
    return { status: 'invalid' };
  }
}
