import {
  playUci,
  position,
  type Chess,
  type Color,
  type PieceSymbol,
  type Square,
} from '@chess-coach/chess-core';
export const RULES_VERSION = 'rules-1';
export interface Evidence {
  concept:
    | 'CHECK'
    | 'CHECKMATE'
    | 'DRAW'
    | 'CAPTURE'
    | 'MATERIAL_GAIN'
    | 'MATERIAL_LOSS'
    | 'HANGING_PIECE'
    | 'FORK'
    | 'ATTACK'
    | 'DEFENSE'
    | 'DEVELOPMENT'
    | 'CENTER_CONTROL'
    | 'CASTLING'
    | 'GENERAL_EVALUATION';
  severity: 'positive' | 'informational' | 'warning' | 'critical';
  confidence: 'verified' | 'heuristic';
  priority: number;
  squares: string[];
  referencedUciLine?: string[];
  facts: Record<string, string | number | boolean | string[]>;
  source: 'rules' | 'engine-pv' | 'heuristic';
}
const values: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};
const names: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};
function material(game: Chess, color: Color): number {
  return game
    .board()
    .flat()
    .reduce(
      (sum, piece) =>
        sum +
        (piece ? values[piece.type] * (piece.color === color ? 1 : -1) : 0),
      0,
    );
}
export function detectEvidence(
  fenBefore: string,
  uci: string,
  continuation: readonly string[] = [],
): Evidence[] {
  if (continuation.length > 20)
    throw new Error('Evidence continuation too long');
  const before = position(fenBefore);
  const color = before.turn();
  const child = position(fenBefore);
  const played = playUci(child, uci);
  const out: Evidence[] = [];
  const add = (
    concept: Evidence['concept'],
    priority: number,
    facts: Evidence['facts'],
    extra: Partial<Evidence> = {},
  ) =>
    out.push({
      concept,
      priority,
      facts,
      squares: [played.from, played.to],
      severity: 'informational',
      confidence: 'verified',
      source: 'rules',
      ...extra,
    });
  if (child.isCheckmate()) {
    add('CHECKMATE', 100, { san: played.san }, { severity: 'positive' });
    return out;
  }
  if (
    child.isStalemate() ||
    child.isInsufficientMaterial() ||
    child.isDrawByFiftyMoves()
  ) {
    add('DRAW', 99, {
      reason: child.isStalemate()
        ? 'stalemate'
        : child.isInsufficientMaterial()
          ? 'insufficient material'
          : 'the fifty-move rule',
    });
    return out;
  }
  if (child.isCheck()) add('CHECK', 80, { san: played.san });
  const final = position(child.fen());
  const pvMoves = continuation.map((move) => playUci(final, move));
  const line = [uci, ...continuation];
  if (pvMoves.length && final.isCheckmate())
    add(
      'CHECKMATE',
      110,
      {
        continuation: true,
        winner: final.turn() === color ? 'opponent' : 'mover',
      },
      {
        severity: final.turn() === color ? 'critical' : 'positive',
        source: 'engine-pv',
        referencedUciLine: line,
      },
    );
  const delta = material(final, color) - material(before, color);
  // A PV can stop in the middle of an exchange. Suppress material conclusions
  // if the disadvantaged side has a legal capture at that horizon.
  const disadvantaged = delta > 0 ? (color === 'w' ? 'b' : 'w') : color;
  const unsettled =
    final.isCheck() ||
    (() => {
      const replyCheck = position(final.fen());
      replyCheck.setTurn(disadvantaged);
      return replyCheck
        .moves({ verbose: true })
        .some((move) => !!move.captured);
    })();
  let hanging = false;
  if (pvMoves.length >= 2 && delta !== 0 && !final.isGameOver() && !unsettled) {
    const first = pvMoves[0]!;
    const target = child.get(first.to);
    if (
      delta < 0 &&
      first.captured &&
      target?.color === color &&
      child.attackers(first.to, color).length === 0
    ) {
      hanging = true;
      add(
        'HANGING_PIECE',
        95,
        {
          piece: names[target.type],
          square: first.to,
          points: Math.abs(delta),
        },
        {
          severity: 'critical',
          source: 'engine-pv',
          squares: [first.from, first.to],
          referencedUciLine: line,
        },
      );
    }
    if (!hanging)
      add(
        delta < 0 ? 'MATERIAL_LOSS' : 'MATERIAL_GAIN',
        90,
        { points: Math.abs(delta) },
        {
          severity: delta < 0 ? 'warning' : 'positive',
          source: 'engine-pv',
          referencedUciLine: line,
        },
      );
  }
  if (played.captured)
    add('CAPTURE', 70, {
      piece: names[played.captured],
      square: played.to,
      enPassant: played.isEnPassant(),
    });
  const targets = child
    .board()
    .flat()
    .filter(
      (piece) =>
        piece &&
        piece.color !== color &&
        (values[piece.type] >= 3 || piece.type === 'k') &&
        child.attackers(piece.square, color).includes(played.to),
    );
  if (
    played.piece === 'n' &&
    targets.length >= 2 &&
    pvMoves[1]?.from === played.to &&
    pvMoves[1].captured &&
    delta >= 3 &&
    continuation.length >= 2 &&
    !final.isGameOver() &&
    !unsettled
  )
    add(
      'FORK',
      92,
      { targets: targets.map((p) => p!.square), points: delta },
      {
        severity: 'positive',
        source: 'engine-pv',
        referencedUciLine: line,
        squares: [played.to, ...targets.map((p) => p!.square)],
      },
    );
  else if (targets.length)
    add(
      'ATTACK',
      45,
      { targets: targets.map((p) => `${names[p!.type]} on ${p!.square}`) },
      { squares: [played.to, ...targets.map((p) => p!.square)] },
    );
  const defended = child
    .board()
    .flat()
    .filter(
      (piece) =>
        piece &&
        piece.color === color &&
        piece.square !== played.to &&
        child.attackers(piece.square, color).includes(played.to) &&
        !before.attackers(piece.square, color).includes(played.from),
    );
  if (defended.length)
    add('DEFENSE', 30, {
      targets: defended
        .slice(0, 3)
        .map((p) => `${names[p!.type]} on ${p!.square}`),
    });
  if (played.isKingsideCastle() || played.isQueensideCastle())
    add('CASTLING', 60, {
      side: played.isKingsideCastle() ? 'kingside' : 'queenside',
    });
  const home =
    color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
  if (['n', 'b'].includes(played.piece) && home.includes(played.from))
    add(
      'DEVELOPMENT',
      40,
      { piece: names[played.piece], from: played.from, to: played.to },
      { confidence: 'heuristic', source: 'heuristic' },
    );
  const center: Square[] = ['d4', 'e4', 'd5', 'e5'];
  const gained = center.filter(
    (square) =>
      child.isAttacked(square, color) && !before.isAttacked(square, color),
  );
  if (gained.length)
    add(
      'CENTER_CONTROL',
      20,
      { squares: gained },
      { confidence: 'heuristic', source: 'heuristic', squares: gained },
    );
  const critical = out.some((e) => e.priority >= 90);
  return out
    .filter((e) => !critical || e.priority >= 70)
    .sort((a, b) => b.priority - a.priority);
}
