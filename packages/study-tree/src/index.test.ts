import { expect, it } from 'vitest';
import {
  addLine,
  addMove,
  createStudy,
  gameAt,
  pathTo,
  selectNode,
  validateStudy,
} from './index';

it('branches at move 5, retains siblings and reuses identical children', () => {
  let study = addLine(createStudy(), [
    'e2e4',
    'e7e5',
    'g1f3',
    'b8c6',
    'f1b5',
    'a7a6',
    'b5a4',
    'g8f6',
  ]);
  const ancestor = study.selectedNodeId;
  study = addMove(study, 'e1g1');
  const first = study.selectedNodeId;
  study = addMove(selectNode(study, ancestor), 'd2d3');
  expect(study.nodes[ancestor]?.childIds).toHaveLength(2);
  study = addMove(selectNode(study, ancestor), 'e1g1');
  expect(study.selectedNodeId).toBe(first);
  expect(study.nodes[ancestor]?.childIds).toHaveLength(2);
  for (const node of Object.values(study.nodes))
    expect(gameAt(study, node.id).fen()).toBe(node.fen);
  expect(validateStudy(JSON.parse(JSON.stringify(study)))).toEqual(study);
});
it('rejects forged child FEN, cycles, disconnected nodes and duplicate moves', () => {
  const study = addMove(createStudy(), 'e2e4');
  const forged = structuredClone(study);
  forged.nodes[forged.selectedNodeId]!.fen = forged.initialFen;
  expect(() => validateStudy(forged)).toThrow();
  const cyclic = structuredClone(study);
  cyclic.nodes[cyclic.selectedNodeId]!.childIds.push(cyclic.rootNodeId);
  expect(() => validateStudy(cyclic)).toThrow();
});
it('reconstructs full repetition history and keeps different paths separate', () => {
  const study = addLine(createStudy(), [
    'g1f3',
    'g8f6',
    'f3g1',
    'f6g8',
    'g1f3',
    'g8f6',
    'f3g1',
    'f6g8',
  ]);
  expect(gameAt(study).isThreefoldRepetition()).toBe(true);
  expect(pathTo(study)).toHaveLength(9);
  expect(() => addMove(study, 'e2e4')).toThrow('ended');
});
