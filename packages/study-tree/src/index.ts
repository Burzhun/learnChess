import { z } from 'zod';
export { importPgn, exportPgn, importStudyJson } from './pgn';
import {
  DEFAULT_POSITION,
  playUci,
  position,
  replay,
  type Chess,
} from '@chess-coach/chess-core';

const id = z.uuid();
const nodeSchema = z
  .object({
    id,
    parentId: id.nullable(),
    childIds: z.array(id).max(218),
    fen: z.string().max(200),
    ply: z.number().int().min(0).max(1000),
    moveUci: z
      .string()
      .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
      .nullable(),
    moveSan: z.string().max(20).nullable(),
    origin: z.enum(['user', 'engine', 'import']),
    comment: z.string().max(4000).optional(),
  })
  .strict();
export const studySchema = z
  .object({
    schemaVersion: z.literal(2),
    id,
    title: z.string().max(150),
    rootNodeId: id,
    selectedNodeId: id,
    initialFen: z.string().max(200),
    nodes: z.record(id, nodeSchema),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type Study = z.infer<typeof studySchema>;
export type StudyNode = z.infer<typeof nodeSchema>;

export function createStudy(fen = DEFAULT_POSITION): Study {
  const canonical = position(fen).fen();
  const root = crypto.randomUUID();
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    id: crypto.randomUUID(),
    title: 'Untitled study',
    rootNodeId: root,
    selectedNodeId: root,
    initialFen: canonical,
    nodes: {
      [root]: {
        id: root,
        parentId: null,
        childIds: [],
        fen: canonical,
        ply: 0,
        moveUci: null,
        moveSan: null,
        origin: 'user',
      },
    },
    createdAt: now,
    updatedAt: now,
  };
}
export function pathTo(
  study: Study,
  nodeId = study.selectedNodeId,
): StudyNode[] {
  const path: StudyNode[] = [];
  let current: string | null = nodeId;
  const seen = new Set<string>();
  while (current !== null) {
    if (seen.has(current) || path.length > 1000)
      throw new Error('Invalid study path');
    seen.add(current);
    const node: StudyNode | undefined = study.nodes[current];
    if (!node) throw new Error('Missing study node');
    path.unshift(node);
    current = node.parentId;
  }
  if (path[0]?.id !== study.rootNodeId)
    throw new Error('Disconnected study path');
  return path;
}
export function gameAt(study: Study, nodeId = study.selectedNodeId): Chess {
  return replay(
    study.initialFen,
    pathTo(study, nodeId).flatMap((node) =>
      node.moveUci ? [node.moveUci] : [],
    ),
  ).game;
}
export function selectNode(study: Study, nodeId: string): Study {
  if (!study.nodes[nodeId]) throw new Error('Missing study node');
  return {
    ...study,
    selectedNodeId: nodeId,
    updatedAt: new Date().toISOString(),
  };
}
export function addMove(
  study: Study,
  uci: string,
  origin: StudyNode['origin'] = 'user',
): Study {
  const parent = study.nodes[study.selectedNodeId];
  if (!parent || parent.ply >= 1000 || Object.keys(study.nodes).length >= 2000)
    throw new Error('Study size limit reached');
  const existing = parent.childIds.find(
    (child) => study.nodes[child]?.moveUci === uci,
  );
  if (existing) return selectNode(study, existing);
  const game = gameAt(study);
  const move = playUci(game, uci);
  const nodeId = crypto.randomUUID();
  const node: StudyNode = {
    id: nodeId,
    parentId: parent.id,
    childIds: [],
    fen: game.fen(),
    ply: parent.ply + 1,
    moveUci: uci,
    moveSan: move.san,
    origin,
  };
  return {
    ...study,
    selectedNodeId: nodeId,
    updatedAt: new Date().toISOString(),
    nodes: {
      ...study.nodes,
      [parent.id]: { ...parent, childIds: [...parent.childIds, nodeId] },
      [nodeId]: node,
    },
  };
}
export function addLine(
  study: Study,
  moves: readonly string[],
  origin: StudyNode['origin'] = 'engine',
): Study {
  return moves.reduce((current, move) => addMove(current, move, origin), study);
}
export function validateStudy(input: unknown): Study {
  const study = studySchema.parse(input);
  if (Object.keys(study.nodes).length > 2000)
    throw new Error('Study too large');
  const root = study.nodes[study.rootNodeId];
  if (
    !root ||
    root.parentId !== null ||
    root.moveUci !== null ||
    root.moveSan !== null ||
    root.ply !== 0 ||
    root.fen !== position(study.initialFen).fen()
  )
    throw new Error('Invalid root');
  const seen = new Set<string>();
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i]!;
    if (
      seen.has(node.id) ||
      study.nodes[node.id] !== node ||
      new Set(node.childIds).size !== node.childIds.length
    )
      throw new Error('Cycle or duplicate child');
    seen.add(node.id);
    const moves = new Set<string>();
    for (const childId of node.childIds) {
      const child = study.nodes[childId];
      if (
        !child ||
        child.id !== childId ||
        child.parentId !== node.id ||
        child.ply !== node.ply + 1 ||
        !child.moveUci ||
        moves.has(child.moveUci)
      )
        throw new Error('Invalid child');
      moves.add(child.moveUci);
      const game = gameAt(study, node.id);
      const move = playUci(game, child.moveUci);
      if (child.fen !== game.fen() || child.moveSan !== move.san)
        throw new Error('Imported FEN/SAN does not match legal replay');
      queue.push(child);
    }
  }
  if (
    seen.size !== Object.keys(study.nodes).length ||
    !seen.has(study.selectedNodeId)
  )
    throw new Error('Disconnected nodes or missing selection');
  return study;
}
export function moveLabel(study: Study, node: StudyNode): string {
  if (!node.parentId) return 'Start';
  const parent = study.nodes[node.parentId]!;
  const parts = parent.fen.split(' ');
  return `${parts[5]}${parts[1] === 'w' ? '.' : '...'} ${node.moveSan}`;
}
