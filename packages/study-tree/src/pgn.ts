import { DEFAULT_POSITION, toUci } from '@chess-coach/chess-core';
import {
  addMove,
  createStudy,
  gameAt,
  moveLabel,
  selectNode,
  type Study,
  validateStudy,
} from './index';

export function importStudyJson(text: string): Study {
  if (text.length > 1500000) throw new Error('Study JSON exceeds 1.5 MB');
  return validateStudy(JSON.parse(text));
}
export function importPgn(text: string): Study {
  if (text.length > 250000) throw new Error('PGN exceeds 250 KB');
  let remaining = text.trim();
  const headers: Record<string, string> = {};
  while (remaining.startsWith('[')) {
    const match = /^\[([A-Za-z]\w*)\s+"((?:\\["\\]|[^"\\])*)"\]\s*/.exec(
      remaining,
    );
    if (!match || headers[match[1]!] !== undefined)
      throw new Error('Invalid or duplicate PGN header');
    headers[match[1]!] = match[2]!.replace(/\\(["\\])/g, '$1');
    remaining = remaining.slice(match[0].length);
  }
  if (headers.FEN && headers.SetUp !== '1')
    throw new Error('FEN requires a SetUp "1" header');
  if (headers.SetUp === '1' && !headers.FEN)
    throw new Error('SetUp requires FEN');
  let study = createStudy(headers.FEN ?? DEFAULT_POSITION);
  study.title = (headers.Event ?? 'Imported study').slice(0, 150);
  const frames: { resume: string; hadMove: boolean; ended: boolean }[] = [];
  let hadMove = false;
  let ended = false;
  let mainEnd = study.rootNodeId;
  while (remaining.length) {
    remaining = remaining.trimStart();
    if (!remaining) break;
    if (remaining[0] === '{') {
      const end = remaining.indexOf('}');
      if (end < 0) throw new Error('Unclosed PGN comment');
      const comment = remaining.slice(1, end);
      if (comment.includes('{'))
        throw new Error('Nested PGN comments are not supported');
      const selected = study.nodes[study.selectedNodeId]!;
      if (comment.length > 4000) throw new Error('Comment too long');
      study = {
        ...study,
        nodes: { ...study.nodes, [selected.id]: { ...selected, comment } },
      };
      remaining = remaining.slice(end + 1);
      continue;
    }
    if (remaining[0] === ';') {
      const end = remaining.indexOf('\n');
      remaining = end < 0 ? '' : remaining.slice(end + 1);
      continue;
    }
    if (remaining[0] === '(') {
      const selected = study.nodes[study.selectedNodeId]!;
      if (!hadMove || ended || !selected.parentId || frames.length >= 30)
        throw new Error('Invalid variation start');
      frames.push({ resume: selected.id, hadMove, ended });
      study = selectNode(study, selected.parentId);
      hadMove = false;
      ended = false;
      remaining = remaining.slice(1);
      continue;
    }
    if (remaining[0] === ')') {
      const frame = frames.pop();
      if (!frame || !hadMove)
        throw new Error('Empty or unmatched PGN variation');
      study = selectNode(study, frame.resume);
      hadMove = frame.hadMove;
      ended = frame.ended;
      remaining = remaining.slice(1);
      continue;
    }
    const match = /^[^\s(){};]+/.exec(remaining);
    if (!match) throw new Error('Invalid PGN token');
    remaining = remaining.slice(match[0].length);
    let token = match[0].replace(/^\d+\.(?:\.\.)?/, '');
    if (!token || token === '...' || /^\$\d+$/.test(token)) continue;
    if (ended) throw new Error('Unexpected moves after PGN result');
    if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(token)) {
      ended = true;
      continue;
    }
    token = token.replace(/[!?]+$/, '');
    try {
      const game = gameAt(study);
      const move = game.move(token, { strict: true });
      study = addMove(study, toUci(move), 'import');
    } catch {
      throw new Error(`Illegal or invalid PGN move: ${token.slice(0, 30)}`);
    }
    hadMove = true;
    if (!frames.length) mainEnd = study.selectedNodeId;
  }
  if (frames.length) throw new Error('Unclosed PGN variation');
  return validateStudy(selectNode(study, mainEnd));
}
export function exportPgn(study: Study): string {
  validateStudy(study);
  const escape = (value: string) =>
    value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/[\r\n]/g, ' ');
  const nodeText = (id: string): string => {
    const node = study.nodes[id]!;
    return `${moveLabel(study, node)}${node.comment ? ` {${node.comment.replace(/[{}]/g, '')}}` : ''}`;
  };
  function children(parent: string): string {
    const ids = study.nodes[parent]!.childIds;
    const first = ids[0];
    if (!first) return '';
    const variations = ids
      .slice(1)
      .map((id) => `(${nodeText(id)} ${children(id)})`)
      .join(' ');
    return `${nodeText(first)} ${variations} ${children(first)}`.trim();
  }
  let main = study.rootNodeId;
  while (study.nodes[main]!.childIds[0]) main = study.nodes[main]!.childIds[0]!;
  const game = gameAt(study, main);
  const result = game.isCheckmate()
    ? game.turn() === 'b'
      ? '1-0'
      : '0-1'
    : game.isDraw()
      ? '1/2-1/2'
      : '*';
  return `[Event "${escape(study.title)}"]\n[Result "${result}"]\n[SetUp "1"]\n[FEN "${study.initialFen}"]\n\n${children(study.rootNodeId)} ${result}`;
}
