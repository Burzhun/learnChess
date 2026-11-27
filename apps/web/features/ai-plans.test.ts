import { expect, it } from 'vitest';
import {
  addLine,
  addMove,
  createStudy,
  gameAt,
  type Study,
} from '@chess-coach/study-tree';
import {
  ENGINE_VERSION,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';
import { potentialAiReplies } from './ai-plans';

function analysis(study: Study, lines: string[][]): EngineAnalysis {
  return {
    fen: gameAt(study).fen(),
    engineVersion: ENGINE_VERSION,
    depthReached: 10,
    complete: true,
    limit: { type: 'time', value: 400, multipv: 5 },
    lines: lines.map((uciMoves, index) => ({
      rank: index + 1,
      depth: 10,
      score: { kind: 'cp', whiteCp: 0 },
      uciMoves,
      sanMoves: ['Untrusted SAN'],
    })),
  };
}
const whiteGame = () => addLine(createStudy(), ['e2e4', 'e7e5'], 'engine');

it('shows future Black replies conditional on different legal White moves, without changing the study', () => {
  const study = whiteGame();
  const saved = JSON.stringify(study);
  const plans = potentialAiReplies(
    study,
    analysis(study, [
      ['g1f3', 'b8c6'],
      ['f1c4', 'g8f6'],
      ['d2d4', 'e5d4'],
    ]),
    'b',
  );
  expect(
    plans.map((plan) => [plan.playerSan, plan.aiSan, plan.from, plan.to]),
  ).toEqual([
    ['Nf3', 'Nc6', 'b8', 'c6'],
    ['Bc4', 'Nf6', 'g8', 'f6'],
    ['d4', 'exd4', 'e5', 'd4'],
  ]);
  expect(JSON.stringify(study)).toBe(saved);
});

it('handles White AI plans when the player is Black, including partial but legal lines', () => {
  const study = addMove(createStudy(), 'e2e4', 'engine');
  const result = { ...analysis(study, [['e7e5', 'g1f3']]), complete: false };
  expect(potentialAiReplies(study, result, 'w')).toMatchObject([
    {
      playerUci: 'e7e5',
      playerSan: 'e5',
      aiUci: 'g1f3',
      aiSan: 'Nf3',
      from: 'g1',
      to: 'f3',
    },
  ]);
  expect(potentialAiReplies(study, result, 'b')).toEqual([]);
});

it('rejects stale analysis, non-engine positions and lines without a legal human/AI reply pair', () => {
  const study = whiteGame();
  const result = analysis(study, [['g1f3', 'b8c6']]);
  expect(potentialAiReplies(study, undefined, 'b')).toEqual([]);
  expect(
    potentialAiReplies(
      study,
      { ...result, fen: createStudy().initialFen },
      'b',
    ),
  ).toEqual([]);
  expect(potentialAiReplies(addMove(study, 'g1f3'), result, 'b')).toEqual([]);
  expect(
    potentialAiReplies(
      study,
      analysis(study, [[], ['g1f3'], ['e2e4', 'b8c6'], ['g1f3', 'a8a1']]),
      'b',
    ),
  ).toEqual([]);
});

it('rejects an illegal suffix beyond the displayed pair and skips invalid candidates independently', () => {
  const study = whiteGame();
  expect(
    potentialAiReplies(
      study,
      analysis(study, [
        ['g1f3', 'b8c6', 'a1a8'],
        ['f1c4', 'g8f6'],
      ]),
      'b',
    ),
  ).toMatchObject([{ playerSan: 'Bc4', aiSan: 'Nf6' }]);
});

it('deduplicates arrow geometry and caps the overlay at three distinct AI moves', () => {
  const study = whiteGame();
  const plans = potentialAiReplies(
    study,
    analysis(study, [
      ['g1f3', 'b8c6'],
      ['f1c4', 'b8c6'],
      ['d2d4', 'e5d4'],
      ['b1c3', 'g8f6'],
      ['d2d3', 'f8c5'],
    ]),
    'b',
  );
  expect(plans.map((plan) => plan.aiUci)).toEqual(['b8c6', 'e5d4', 'g8f6']);
});

it.each([
  {
    fen: 'r3k2r/8/8/8/8/8/7P/R3K2R w KQkq - 0 1',
    played: 'h2h3',
    pv: ['e8g8', 'e1c1'],
    playerSan: 'O-O',
    aiSan: 'O-O-O',
  },
  {
    fen: 'r3k2r/8/8/8/3p4/8/4P3/R3K1NR w KQkq - 0 1',
    played: 'e2e4',
    pv: ['d4e3', 'g1f3'],
    playerSan: 'dxe3',
    aiSan: 'Nf3',
  },
  {
    fen: '7k/P7/8/8/8/8/8/7K w - - 0 1',
    played: 'h1g1',
    pv: ['h8h7', 'a7a8n'],
    playerSan: 'Kh7',
    aiSan: 'a8=N',
  },
  {
    fen: '7k/3p4/8/4P3/8/8/8/7K w - - 0 1',
    played: 'h1g1',
    pv: ['d7d5', 'e5d6'],
    playerSan: 'd5',
    aiSan: 'exd6',
  },
])(
  'legally replays special moves: $aiSan after $playerSan',
  ({ fen, played, pv, playerSan, aiSan }) => {
    const study = addMove(createStudy(fen), played, 'engine');
    expect(potentialAiReplies(study, analysis(study, [pv]), 'w')).toMatchObject(
      [{ playerSan, aiSan }],
    );
  },
);

it('uses complete history to suppress plans after repetition, even when moves are legal from the FEN alone', () => {
  const study = addLine(
    createStudy(),
    ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'],
    'engine',
  );
  expect(gameAt(study).isThreefoldRepetition()).toBe(true);
  expect(
    potentialAiReplies(study, analysis(study, [['e2e4', 'e7e5']]), 'b'),
  ).toEqual([]);
});

it('suppresses terminal continuations, including a human move that would end the game', () => {
  const study = addLine(createStudy(), ['f2f3', 'e7e5', 'g2g4'], 'engine');
  expect(
    potentialAiReplies(study, analysis(study, [['d8h4', 'e1d2']]), 'w'),
  ).toEqual([]);
  const mate = addMove(study, 'd8h4', 'engine');
  expect(potentialAiReplies(mate, analysis(mate, []), 'b')).toEqual([]);
});
