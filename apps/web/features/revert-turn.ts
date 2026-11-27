import { pathTo, selectNode, type Study } from '@chess-coach/study-tree';

export function lastPlayerMoveParent(
  study: Study,
  color: 'white' | 'black',
): string | null {
  const side = color === 'white' ? 'w' : 'b';
  const played = pathTo(study)
    .slice()
    .reverse()
    .find(
      (node) =>
        node.parentId && study.nodes[node.parentId]?.fen.split(' ')[1] === side,
    );
  return played?.parentId ?? null;
}
export function revertPlayerTurn(
  study: Study,
  color: 'white' | 'black',
): Study {
  const parent = lastPlayerMoveParent(study, color);
  return parent ? selectNode(study, parent) : study;
}
