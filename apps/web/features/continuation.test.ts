import { expect, it } from 'vitest';
import { DEFAULT_POSITION, replay } from '@chess-coach/chess-core';
import { addLine, createStudy, type Study } from '@chess-coach/study-tree';
import {
  ENGINE_VERSION,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';
import { buildContinuation } from './continuation';

function analysis(study: Study, moves: string[]): EngineAnalysis {
  return {
    fen: study.nodes[study.selectedNodeId]!.fen,
    engineVersion: ENGINE_VERSION,
    limit: { type: 'time', value: 300, multipv: 1 },
    depthReached: 12,
    complete: true,
    lines: moves.length
      ? [
          {
            rank: 1,
            depth: 12,
            score: { kind: 'cp', whiteCp: 0 },
            uciMoves: moves,
            sanMoves: moves.map(() => 'Untrusted SAN'),
          },
        ]
      : [],
  };
}
it('replays the selected move and bounded opponent replies without mutating the study or trusting SAN', () => {
  const study = addLine(createStudy(), ['e2e4']);
  const original = JSON.stringify(study);
  const pv = ['e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6'];
  const line = buildContinuation(study, analysis(study, pv))!;
  expect(line.frames).toHaveLength(8);
  expect(line.frames[0]?.fen).toBe(DEFAULT_POSITION);
  expect(line.frames[1]?.label).toBe('1. e4 (selected move)');
  expect(line.frames[2]?.label).toBe('1... e5');
  expect(line.frames.at(-1)?.fen).toBe(
    replay(DEFAULT_POSITION, ['e2e4', ...pv.slice(0, 6)]).game.fen(),
  );
  expect(JSON.stringify(study)).toBe(original);
});
it('animates the actual skill-level choice instead of the strongest candidate, including a single-reply fallback', () => {
  const study = addLine(createStudy(), ['e2e4']);
  const strongest = analysis(study, ['e7e5']);
  const choice = {
    ...strongest,
    bestMoveUci: 'c7c5',
    lines: [
      ...strongest.lines,
      {
        ...strongest.lines[0]!,
        rank: 2,
        uciMoves: ['c7c5', 'g1f3'],
        sanMoves: ['c5', 'Nf3'],
      },
    ],
  };
  expect(buildContinuation(study, choice)?.frames[2]?.uci).toBe('c7c5');
  const fallback = buildContinuation(study, {
    ...strongest,
    bestMoveUci: 'a7a6',
  });
  expect(fallback?.frames).toHaveLength(3);
  expect(fallback?.frames[2]?.uci).toBe('a7a6');
});
it('rejects stale results and illegal PVs, including illegality beyond the displayed prefix', () => {
  const study = addLine(createStudy(), ['e2e4']);
  const output = analysis(study, ['e7e5']);
  expect(
    buildContinuation(study, { ...output, fen: DEFAULT_POSITION }),
  ).toBeNull();
  expect(buildContinuation(study, analysis(study, ['e7e4']))).toBeNull();
  expect(
    buildContinuation(
      study,
      analysis(study, ['e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'e7e5']),
    ),
  ).toBeNull();
  expect(buildContinuation(study, analysis(study, []))).toBeNull();
});
it('shows a legal capture with board evidence and preserves partial-search provenance', () => {
  const study = addLine(createStudy('3r3k/8/8/8/8/8/3Q4/K7 w - - 0 1'), [
    'd2d4',
  ]);
  const line = buildContinuation(study, {
    ...analysis(study, ['d8d4']),
    complete: false,
  })!;
  expect(line.partial).toBe(true);
  expect(line.frames.at(-1)?.description).toContain('Black captures a queen');
});
it('handles castling, en passant and underpromotion through legal replay', () => {
  const fixtures = [
    {
      fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
      played: 'e1g1',
      pv: ['e8c8'],
      label: '1... O-O-O',
    },
    {
      fen: '7k/8/8/3pP3/8/8/8/K7 w - d6 0 1',
      played: 'e5d6',
      pv: ['h8g8'],
      label: '1... Kg8',
    },
    {
      fen: '7k/P7/8/8/8/8/8/K7 w - - 0 1',
      played: 'a7a8r',
      pv: ['h8h7'],
      label: '1... Kh7',
    },
  ];
  for (const fixture of fixtures) {
    const study = addLine(createStudy(fixture.fen), [fixture.played]);
    const line = buildContinuation(study, analysis(study, fixture.pv))!;
    expect(line.frames.at(-1)?.label).toBe(fixture.label);
    expect(line.frames.at(-1)?.fen).toBe(
      replay(fixture.fen, [fixture.played, ...fixture.pv]).game.fen(),
    );
  }
});
it('stops at checkmate and retains full-history repetition instead of inventing replies', () => {
  const mate = addLine(createStudy(), ['f2f3', 'e7e5', 'g2g4']);
  const line = buildContinuation(mate, analysis(mate, ['d8h4']))!;
  expect(line.frames.at(-1)?.description).toContain('Black gives checkmate');
  expect(line.frames.at(-1)?.label).toContain('Qh4#');
  const repeated = addLine(createStudy(), [
    'g1f3',
    'g8f6',
    'f3g1',
    'f6g8',
    'g1f3',
    'g8f6',
    'f3g1',
    'f6g8',
  ]);
  const terminal = buildContinuation(repeated, analysis(repeated, []))!;
  expect(terminal.terminal).toBe(true);
  expect(terminal.frames.at(-1)?.description).toContain('threefold repetition');
  expect(buildContinuation(repeated, analysis(repeated, ['e2e4']))).toBeNull();
});
