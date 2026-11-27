import { type Chess, type Color, type Square } from '@chess-coach/chess-core';
export interface PositionWeakness {
  title: string;
  text: string;
  squares: Square[];
  confidence: 'verified' | 'heuristic';
  priority: number;
}
const names = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};
export function positionWeaknesses(
  game: Chess,
  color: Color,
): PositionWeakness[] {
  const pieces = game
    .board()
    .flat()
    .filter((piece) => piece?.color === color);
  const result: PositionWeakness[] = [];
  const king = pieces.find((piece) => piece?.type === 'k');
  if (game.turn() === color && game.isCheck() && king)
    result.push({
      title: game.isCheckmate() ? 'Checkmate' : 'Your king is in check',
      text: game.isCheckmate()
        ? 'There is no legal escape from check.'
        : 'The next move must answer the check.',
      squares: [king.square],
      confidence: 'verified',
      priority: 100,
    });
  for (const piece of pieces) {
    if (!piece || piece.type === 'k') continue;
    const attackers = game.attackers(piece.square, color === 'w' ? 'b' : 'w');
    if (attackers.length) {
      const defenders = game.attackers(piece.square, color);
      result.push({
        title: `${names[piece.type]} on ${piece.square} is attacked`,
        text: `Board attacks from ${attackers.join(', ')}; ${defenders.length ? `defended from ${defenders.join(', ')}` : 'no friendly defender detected'}. An attack does not establish a legal capture or a forced loss; inspect the engine line.`,
        squares: [piece.square, ...attackers],
        confidence: 'verified',
        priority: defenders.length ? 60 : 80,
      });
    }
  }
  const pawns = pieces.filter((piece) => piece?.type === 'p');
  const files = new Set(pawns.map((piece) => piece!.square[0]));
  for (const file of files) {
    const same = pawns.filter((piece) => piece!.square[0] === file);
    if (same.length > 1)
      result.push({
        title: `Doubled pawns on the ${file}-file`,
        text: 'These pawns share a file. Their structure can restrict mobility, but this alone does not establish a disadvantage.',
        squares: same.map((piece) => piece!.square),
        confidence: 'heuristic',
        priority: 30,
      });
    const index = 'abcdefgh'.indexOf(file!);
    if (!files.has('abcdefgh'[index - 1]) && !files.has('abcdefgh'[index + 1]))
      result.push({
        title: `Isolated pawn${same.length > 1 ? 's' : ''} on the ${file}-file`,
        text: 'There are no friendly pawns on adjacent files. This is a structural observation; piece activity and concrete tactics may outweigh it.',
        squares: same.map((piece) => piece!.square),
        confidence: 'heuristic',
        priority: 20,
      });
  }
  return result
    .sort((a, b) => b.priority - a.priority)
    .filter((item) => !game.isCheckmate() || item.priority === 100)
    .slice(0, 5);
}
