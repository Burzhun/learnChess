import { expect, it } from 'vitest';
import {
  addLine,
  addMove,
  createStudy,
  pathTo,
  selectNode,
} from '@chess-coach/study-tree';
import { historyPath } from './history-path';

it('keeps the complete line visible while reviewing an ancestor without changing the selected path', () => {
  const study = addLine(createStudy(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  const full = pathTo(study);
  const review = selectNode(study, full[1]!.id);
  expect(historyPath(review, study.selectedNodeId)).toEqual(full);
  expect(pathTo(review)).toEqual(full.slice(0, 2));
  expect(review.nodes).toBe(study.nodes);
});

it('shows the new branch after continuing elsewhere, preserving the original continuation', () => {
  const study = addLine(createStudy(), ['e2e4', 'e7e5', 'g1f3']);
  const firstMove = pathTo(study)[1]!;
  const alternate = addMove(selectNode(study, firstMove.id), 'c7c5');
  expect(
    historyPath(alternate, study.selectedNodeId).map((node) => node.moveUci),
  ).toEqual([null, 'e2e4', 'c7c5']);
  expect(alternate.nodes[firstMove.id]!.childIds).toHaveLength(2);
  expect(alternate.nodes[study.selectedNodeId]).toEqual(
    study.nodes[study.selectedNodeId],
  );
});

it('discards an old tip when importing a new study, even if the FEN matches', () => {
  const old = addMove(createStudy(), 'e2e4');
  const replacement = addMove(createStudy(), 'e2e4');
  expect(historyPath(replacement, old.selectedNodeId)).toEqual(
    pathTo(replacement),
  );
});
