import { expect, it } from 'vitest';
import {
  Chess,
  DEFAULT_POSITION,
  importMainlinePgn,
} from '@chess-coach/chess-core';
import { addLine, createStudy, selectNode } from '@chess-coach/study-tree';
import book from './opening-book.json';
import { identifyOpening, OPENING_PLY_LIMIT } from './openings';

it('ships legal, bounded reference lines with pinned CC0 provenance', () => {
  expect(book.license).toBe('CC0-1.0');
  expect(book.revision).toMatch(/^[a-f0-9]{40}$/);
  expect(book.entries).toHaveLength(43);
  for (const entry of book.entries) {
    const game = new Chess();
    game.loadPgn(entry.pgn, { strict: true });
    expect(game.history().length).toBeLessThanOrEqual(OPENING_PLY_LIMIT);
    expect(entry.eco).toMatch(/^[A-E]\d{2}$/);
    expect(entry.idea.length).toBeGreaterThan(20);
    expect(entry.watch.length).toBeGreaterThan(20);
    const study = addLine(createStudy(), importMainlinePgn(entry.pgn).moves);
    expect(identifyOpening(study)).toMatchObject({
      status: 'matched',
      opening: { name: entry.name, eco: entry.eco },
      matchedPly: game.history().length,
    });
  }
});
it('identifies offered and accepted gambits, and distinguishes ordinary openings', () => {
  const lines = [
    {
      pgn: '1. e4 e5 2. f4',
      name: "King's Gambit",
      kind: 'gambit',
      eco: 'C30',
    },
    {
      pgn: '1. e4 e5 2. f4 exf4',
      name: "King's Gambit Accepted",
      kind: 'gambit',
      eco: 'C33',
    },
    {
      pgn: '1. d4 d5 2. c4 dxc4',
      name: "Queen's Gambit Accepted",
      kind: 'gambit',
      eco: 'D20',
    },
    { pgn: '1. e4 c5', name: 'Sicilian Defense', kind: 'opening', eco: 'B20' },
  ];
  for (const item of lines)
    expect(
      identifyOpening(
        addLine(createStudy(), importMainlinePgn(item.pgn).moves),
      ),
    ).toMatchObject({
      status: 'matched',
      opening: { name: item.name, kind: item.kind, eco: item.eco },
    });
});
it('recognizes a transposed reference position by legal board state', () => {
  const moves = importMainlinePgn('1. Nf3 d5 2. d4 Nf6 3. c4 e6 4. Nc3').moves;
  expect(identifyOpening(addLine(createStudy(), moves))).toMatchObject({
    status: 'matched',
    opening: { name: "Queen's Gambit Declined: Three Knights Variation" },
    matchedPly: 7,
    selectedPly: 7,
  });
});
it('follows the selected branch and identifies only confirmed history when a preview is canceled', () => {
  const kings = addLine(createStudy(), ['e2e4', 'e7e5', 'f2f4']);
  const queens = addLine(selectNode(kings, kings.rootNodeId), [
    'd2d4',
    'd7d5',
    'c2c4',
  ]);
  expect(identifyOpening(queens)).toMatchObject({
    opening: { name: "Queen's Gambit" },
  });
  expect(
    identifyOpening(selectNode(queens, kings.selectedNodeId)),
  ).toMatchObject({ opening: { name: "King's Gambit" } });
  const confirmed = addLine(createStudy(), ['e2e4', 'e7e5']);
  const original = JSON.stringify(confirmed);
  expect(identifyOpening(addLine(confirmed, ['f2f4']))).toMatchObject({
    opening: { name: "King's Gambit" },
  });
  expect(identifyOpening(confirmed)).toMatchObject({
    opening: { name: "King's Pawn Game" },
  });
  expect(JSON.stringify(confirmed)).toBe(original);
});
it('keeps unknown and custom roots neutral instead of inventing an opening', () => {
  expect(identifyOpening(createStudy())).toEqual({ status: 'start' });
  expect(identifyOpening(addLine(createStudy(), ['a2a3']))).toEqual({
    status: 'unknown',
  });
  expect(identifyOpening(createStudy('7k/8/8/8/8/8/P7/K7 w - - 0 1'))).toEqual({
    status: 'custom',
  });
});
it('records the last named reference without claiming that later moves are a catalog line', () => {
  const result = identifyOpening(
    addLine(createStudy(), ['e2e4', 'e7e5', 'a2a3']),
  );
  expect(result).toMatchObject({
    status: 'matched',
    opening: { name: "King's Pawn Game" },
    matchedPly: 2,
    selectedPly: 3,
    lastMove: '1... e5',
  });
});
it('stops opening tips after ten moves or in check/mate, and rejects corrupted selected FENs', () => {
  const later = addLine(
    createStudy(),
    importMainlinePgn(
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. c4',
    ).moves,
  );
  expect(identifyOpening(later)).toEqual({ status: 'later' });
  expect(
    identifyOpening(
      addLine(
        createStudy(),
        importMainlinePgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#').moves,
      ),
    ),
  ).toEqual({ status: 'terminal' });
  expect(
    identifyOpening(
      addLine(createStudy(), importMainlinePgn('1. e4 d5 2. Bb5+').moves),
    ),
  ).toEqual({ status: 'tactical' });
  const broken = addLine(createStudy(), ['e2e4']);
  broken.nodes[broken.selectedNodeId]!.fen = DEFAULT_POSITION;
  expect(identifyOpening(broken)).toEqual({ status: 'invalid' });
});
