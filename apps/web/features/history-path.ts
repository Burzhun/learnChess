import { pathTo, type Study } from '@chess-coach/study-tree';

// Keep the rest of the reviewed line available when selecting an ancestor.
// A new branch or a different imported study starts its own path.
export function historyPath(study: Study, tipId: string) {
  if (study.nodes[tipId]) {
    const retained = pathTo(study, tipId);
    if (retained.some((node) => node.id === study.selectedNodeId))
      return retained;
  }
  return pathTo(study);
}
