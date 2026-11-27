import { expect, it } from 'vitest';
import {
  addLine,
  addMove,
  createStudy,
  gameAt,
  pathTo,
} from '@chess-coach/study-tree';
import { lastPlayerMoveParent, revertPlayerTurn } from './revert-turn';

it('does nothing before the player has moved, including Black awaiting the opening', () => {
  const root = createStudy();
  const opening = addMove(root, 'e2e4', 'engine');
  expect(lastPlayerMoveParent(root, 'white')).toBeNull();
  expect(revertPlayerTurn(root, 'white')).toBe(root);
  expect(revertPlayerTurn(opening, 'black')).toBe(opening);
});

it('reverts an unanswered White move and a complete turn without deleting branches', () => {
  const root = createStudy();
  const pending = addMove(root, 'e2e4');
  expect(revertPlayerTurn(pending, 'white').selectedNodeId).toBe(
    root.rootNodeId,
  );
  const answered = addMove(pending, 'e7e5', 'engine');
  const reverted = revertPlayerTurn(answered, 'white');
  expect(gameAt(reverted).fen()).toBe(root.initialFen);
  expect(reverted.nodes).toBe(answered.nodes);
  const alternate = addMove(reverted, 'd2d4');
  expect(alternate.nodes[root.rootNodeId]!.childIds).toHaveLength(2);
  expect(addMove(reverted, 'e2e4').selectedNodeId).toBe(pending.selectedNodeId);
});

it('returns Black to after the opening and permits repeated turn reverts', () => {
  const study = addLine(createStudy(), [
    'e2e4',
    'e7e5',
    'g1f3',
    'b8c6',
    'f1b5',
  ]);
  const once = revertPlayerTurn(study, 'black');
  expect(pathTo(once).flatMap((node) => node.moveUci ?? [])).toEqual([
    'e2e4',
    'e7e5',
    'g1f3',
  ]);
  const twice = revertPlayerTurn(once, 'black');
  expect(pathTo(twice).flatMap((node) => node.moveUci ?? [])).toEqual(['e2e4']);
  expect(revertPlayerTurn(twice, 'black')).toBe(twice);
});

it('reopens a checkmated game with the correct complete history', () => {
  const study = addLine(createStudy(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  expect(gameAt(study).isCheckmate()).toBe(true);
  const restored = gameAt(revertPlayerTurn(study, 'white'));
  expect(restored.history()).toEqual(['f3', 'e5']);
  expect(restored.isGameOver()).toBe(false);
  expect(restored.turn()).toBe('w');
});

it.each([
  ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1g1', 'e8c8']],
  ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', ['e5d6', 'e8d7']],
  ['4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q', 'e8d7']],
])('restores full FEN and rights after a special move: %s', (fen, moves) => {
  const root = createStudy(fen);
  const study = addLine(root, moves);
  expect(gameAt(revertPlayerTurn(study, 'white')).fen()).toBe(root.initialFen);
});
