import {
  detectEvidence,
  type Comparison,
  type Evidence,
} from '@chess-coach/chess-analysis';
export const TEMPLATE_VERSION = 'templates-1';
export interface LocalExplanation {
  verdict: Comparison['verdict'];
  shortSummary: string;
  insights: { text: string; evidence: Evidence }[];
  analysisConfidence: 'medium' | 'low';
}
export function renderEvidence(e: Evidence): string {
  const f = e.facts;
  switch (e.concept) {
    case 'CHECKMATE':
      return e.source === 'rules'
        ? 'This move delivers checkmate: the king is in check and there is no legal escape.'
        : `The replayed engine continuation ends in checkmate for the ${f.winner}. This shows the line, without proving every possible reply.`;
    case 'CHECK':
      return 'This move gives check. The opponent must answer the check.';
    case 'DRAW':
      return `This position is drawn by ${f.reason}.`;
    case 'CAPTURE':
      return `The move captures a ${f.piece}${f.enPassant ? ' en passant' : ` on ${f.square}`}. A capture alone does not establish a net material gain.`;
    case 'MATERIAL_GAIN':
      return `In the replayed continuation, the mover's material balance increases by ${f.points} points (pawn 1, minor piece 3, rook 5, queen 9). This describes that line.`;
    case 'MATERIAL_LOSS':
      return `In the replayed continuation, the mover's material balance falls by ${f.points} points after the shown exchanges. Explore the replies before drawing a broader conclusion.`;
    case 'HANGING_PIECE':
      return `The ${f.piece} on ${f.square} is undefended. The illustrated reply captures it; after the shown continuation, the mover has ${f.points} fewer material points.`;
    case 'FORK':
      return `The knight attacks ${Array.isArray(f.targets) ? f.targets.join(' and ') : ''}. The shown continuation illustrates a fork with a material gain of ${f.points} points; other replies are not proven here.`;
    case 'ATTACK':
      return `The moved piece attacks ${Array.isArray(f.targets) ? f.targets.join(', ') : ''}. An attack does not prove a piece can be won.`;
    case 'DEFENSE':
      return `The moved piece now defends ${Array.isArray(f.targets) ? f.targets.join(', ') : ''}. This is board influence, without a claim of a forced result.`;
    case 'CASTLING':
      return `The king castles ${f.side}, relocating both king and rook. Whether this improves safety depends on the position.`;
    case 'DEVELOPMENT':
      return `The ${f.piece} leaves its starting square ${f.from} for ${f.to}. Development is a coaching observation, not proof this is the best move.`;
    case 'CENTER_CONTROL':
      return `The mover gains influence over ${Array.isArray(f.squares) ? f.squares.join(', ') : ''}. Center control is a general coaching observation.`;
    default:
      return 'The precise strategic reason is not established by the verified detectors. Explore a legal continuation to investigate.';
  }
}
export function explainMove(
  fen: string,
  uci: string,
  continuation: readonly string[] = [],
  comparison?: Comparison,
  level: 'beginner' | 'intermediate' = 'beginner',
): LocalExplanation {
  const evidence = detectEvidence(fen, uci, continuation);
  const filtered = evidence.some((e) => e.concept === 'FORK')
    ? evidence.filter((e) => e.concept !== 'MATERIAL_GAIN')
    : evidence;
  const insights = filtered
    .slice(0, level === 'beginner' ? 1 : 2)
    .map((e) => ({ text: renderEvidence(e), evidence: e }));
  if (!insights.length) {
    const fallback: Evidence = {
      concept: 'GENERAL_EVALUATION',
      severity: 'informational',
      confidence: 'heuristic',
      priority: 0,
      squares: [],
      facts: {},
      source: 'heuristic',
    };
    insights.push({ text: renderEvidence(fallback), evidence: fallback });
  }
  return {
    verdict: comparison?.verdict ?? 'unknown',
    shortSummary:
      comparison?.summary ?? 'Local observations — no engine verdict required.',
    insights,
    analysisConfidence: comparison?.confidence ?? 'low',
  };
}
