'use client';
import { useId, useState, type ReactNode } from 'react';
import type { StrengthLevel } from '@chess-coach/contracts';
import { gameStatus, type Color, type Square } from '@chess-coach/chess-core';
import {
  addMove,
  gameAt,
  pathTo,
  selectNode,
  type Study,
} from '@chess-coach/study-tree';
import { compareMove } from '@chess-coach/chess-analysis';
import { usePreferences } from '../features/preferences';
import { useEngine } from '../features/engine';
import { Board } from './chess-board';
import { EnginePanel } from './engine-panel';
import { WeaknessPanel } from './weakness-panel';
import { Button } from './ui/button';
import { coachingSettings, STRENGTH_LEVELS } from '../features/strengths';
import { BoardColors } from './board-colors';
import { MoveHistory } from './move-history';
import { AiPlans } from './ai-plans';
import { AI_PLAN_COLORS, potentialAiReplies } from '../features/ai-plans';

export function PlaySurface({
  study,
  color,
  aiColor,
  canMove,
  analysisEnabled = true,
  status,
  onCommit,
  onRevert,
  onRestart,
  canRevert = false,
  onPlayFromHere,
  gameControls,
  help,
  notice,
  allowReview = true,
  helpersAllowed = true,
  topPlayer,
  bottomPlayer,
  coachingStrength,
}: {
  study: Study;
  color: 'white' | 'black';
  aiColor?: Color;
  canMove: boolean;
  analysisEnabled?: boolean;
  status: string;
  onCommit: (uci: string) => void | Promise<void>;
  onRevert?: () => void;
  onRestart?: () => void;
  canRevert?: boolean;
  onPlayFromHere?: (nodeId: string) => void;
  gameControls?: ReactNode;
  help?: ReactNode;
  notice?: ReactNode;
  allowReview?: boolean;
  helpersAllowed?: boolean;
  topPlayer?: ReactNode;
  bottomPlayer?: ReactNode;
  coachingStrength?: StrengthLevel;
}) {
  const { preferences, update } = usePreferences();
  const planId = useId();
  const [guided, setGuided] = useState(false);
  const [pending, setPending] = useState<{
    base: string;
    study: Study;
    uci: string;
  } | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<{
    fen: string;
    squares: Square[];
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const [animationTarget, setAnimationTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const [actionTarget, setActionTarget] = useState<HTMLDivElement | null>(null);
  const [settingsTarget, setSettingsTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const base = study.selectedNodeId;
  const preview = allowReview && pending?.base === base ? pending : null;
  const displayed =
    preview?.study ??
    (review && study.nodes[review] ? selectNode(study, review) : study);
  const game = gameAt(displayed);
  const engine = useEngine(
    displayed,
    helpersAllowed && preferences.engineEnabled && analysisEnabled,
    coachingSettings(preferences, coachingStrength),
    retry,
  );
  const comparison = preview
    ? compareMove(engine.parentResult, engine.result, game, preview.uci)
    : null;
  const reviewing = displayed.selectedNodeId !== base && !preview;
  const showPlans = !!aiColor && preferences.showAiPlans;
  const atAiReply =
    !!aiColor &&
    !preview &&
    !reviewing &&
    study.nodes[base]?.origin === 'engine' &&
    !game.isGameOver() &&
    game.turn() !== aiColor;
  const plans =
    showPlans && atAiReply
      ? potentialAiReplies(study, engine.result, aiColor!)
      : [];
  const planMessage =
    preview || reviewing
      ? 'Plans are hidden while previewing a move or reviewing history.'
      : game.isGameOver()
        ? 'The game has ended. There are no further AI plans.'
        : !atAiReply
          ? 'Plans appear after Stockfish moves.'
          : engine.status === 'off'
            ? 'Analysis is off. Turn the engine on in Engine to see AI plans.'
            : engine.status === 'loading'
              ? 'Checking possible AI replies locally…'
              : engine.status === 'error'
                ? 'AI plans are unavailable. Retry analysis in Engine.'
                : 'No validated AI follow-up is available for these candidate replies.';
  function move(uci: string): boolean {
    if (!canMove || preview || reviewing) return false;
    try {
      const next = addMove(study, uci);
      if (allowReview && guided) setPending({ base, study: next, uci });
      else void onCommit(uci);
      return true;
    } catch {
      return false;
    }
  }
  const history = (label: string) => (
    <MoveHistory
      key={study.id}
      study={{
        ...study,
        selectedNodeId: reviewing ? displayed.selectedNodeId : base,
      }}
      nodes={pathTo(study)}
      label={label}
      disabled={!!preview}
      onSelect={(nodeId) => setReview(nodeId === base ? null : nodeId)}
      onPlayFromHere={
        onPlayFromHere
          ? () => {
              const nodeId = displayed.selectedNodeId;
              setPending(null);
              setReview(null);
              onPlayFromHere(nodeId);
            }
          : undefined
      }
      playDisabled={!reviewing || game.isGameOver()}
    />
  );
  return (
    <div className="workspace-grid compact play-grid">
      <div className="board-settings workspace-toolbar" ref={setSettingsTarget}>
        {gameControls}
        <BoardColors />
      </div>
      <div className="workspace-context">
        <p role="status" data-testid="game-status">
          {reviewing ? 'Reviewing earlier position' : status} ·{' '}
          {gameStatus(game)}
        </p>
        {aiColor && (
          <div className="ai-plan-controls" aria-label="AI move arrows">
            <Button
              icon="forward"
              aria-pressed={preferences.showAiPlans}
              aria-expanded={preferences.showAiPlans}
              aria-controls={showPlans ? planId : undefined}
              onClick={() => update({ showAiPlans: !preferences.showAiPlans })}
            >
              {preferences.showAiPlans ? 'Hide AI plans' : 'Show AI plans'}
            </Button>
            <span className="subtle" role="status" aria-label="AI arrow status">
              {showPlans
                ? plans.length
                  ? `${plans.length} possible AI ${plans.length === 1 ? 'reply' : 'replies'} marked on the board`
                  : planMessage
                : 'AI move arrows are off'}
            </span>
            {showPlans &&
              engine.status === 'off' &&
              !preferences.engineEnabled && (
                <Button
                  icon="play"
                  onClick={() => update({ engineEnabled: true })}
                >
                  Enable analysis
                </Button>
              )}
            {showPlans && engine.status === 'error' && (
              <Button icon="reset" onClick={() => setRetry(retry + 1)}>
                Retry AI plans
              </Button>
            )}
          </div>
        )}
        {allowReview && (
          <label className="check-label">
            <input
              type="checkbox"
              checked={guided}
              disabled={!!preview}
              onChange={(event) => setGuided(event.target.checked)}
            />
            Review my move before sending
          </label>
        )}
        {help}
        {notice}
      </div>
      <section className="board-area" aria-label="Game board">
        <div className={`board-stage${topPlayer ? ' has-clocks' : ''}`}>
          <div className="main-board-column">
            {topPlayer}
            <Board
              key={displayed.selectedNodeId}
              game={game}
              orientation={color}
              onMove={move}
              disabled={!canMove || !!preview || reviewing}
              highlights={
                highlights?.fen === game.fen() ? highlights.squares : []
              }
              planArrows={plans.map((plan, index) => ({
                startSquare: plan.from,
                endSquare: plan.to,
                color: AI_PLAN_COLORS[index]!,
              }))}
              planDescriptionId={showPlans ? planId : undefined}
              controls={
                <>
                  {bottomPlayer}
                  <div
                    className="board-actions"
                    role="group"
                    aria-label="Game controls"
                    ref={setActionTarget}
                  >
                    {preview && (
                      <>
                        <Button
                          icon="check"
                          variant="default"
                          disabled={!canMove || engine.status === 'loading'}
                          onClick={() => {
                            const uci = preview.uci;
                            setPending(null);
                            setReview(null);
                            void onCommit(uci);
                          }}
                        >
                          Confirm move
                        </Button>
                        <Button icon="close" onClick={() => setPending(null)}>
                          Cancel move
                        </Button>
                      </>
                    )}
                    {onRevert && (
                      <Button
                        icon="undo"
                        disabled={!canRevert || !!preview}
                        title="Return to before your last move, including the opponent’s reply"
                        onClick={() => {
                          setReview(null);
                          setPending(null);
                          onRevert();
                        }}
                      >
                        Revert move
                      </Button>
                    )}
                    {onRestart && (
                      <Button
                        icon="reset"
                        title="Restart from this game's original starting position"
                        onClick={onRestart}
                      >
                        Restart
                      </Button>
                    )}
                    {reviewing && (
                      <Button icon="forward" onClick={() => setReview(null)}>
                        Return to live position
                      </Button>
                    )}
                  </div>
                  {showPlans && (
                    <AiPlans
                      id={planId}
                      plans={plans}
                      message={planMessage}
                      partial={engine.result?.complete === false}
                      strength={
                        STRENGTH_LEVELS.find(
                          (level) =>
                            level.id ===
                            (coachingStrength ?? preferences.coachingStrength),
                        )!.name
                      }
                    />
                  )}
                  {preview && (
                    <section
                      className="preview-inline"
                      aria-label="Move preview"
                    >
                      <h2>Review before committing</h2>
                      <p data-testid="preview-verdict" aria-live="polite">
                        {engine.status === 'loading'
                          ? 'Checking the move locally…'
                          : comparison
                            ? `${comparison.verdict}: ${comparison.summary}`
                            : 'No reliable engine verdict is available. Read the local coaching; confirming is your choice.'}
                      </p>
                      <p className="subtle">
                        Your move is tentative. The opponent has not received
                        it.
                      </p>
                    </section>
                  )}
                </>
              }
            />
          </div>
          <div className="board-side-column">
            <div
              id="play-animation"
              className="animation-slot"
              ref={setAnimationTarget}
            />
            {history('Game move history')}
          </div>
        </div>
        <details className="position-details">
          <summary>Position FEN</summary>
          <code className="fen" data-testid="fen">
            {game.fen()}
          </code>
        </details>
        {helpersAllowed && (
          <WeaknessPanel
            buttonTarget={actionTarget}
            game={game}
            color={color === 'white' ? 'w' : 'b'}
            onHighlights={(squares) =>
              setHighlights({ fen: game.fen(), squares })
            }
          />
        )}
      </section>
      {helpersAllowed ? (
        <EnginePanel
          moveHistory={history('Details move history')}
          study={displayed}
          replace={() => {}}
          analysis={engine}
          readOnly
          orientation={color}
          animationTarget={animationTarget}
          actionTarget={actionTarget}
          settingsTarget={settingsTarget}
          onRetry={() => setRetry(retry + 1)}
          fixedStrength={coachingStrength}
        />
      ) : (
        <section className="panel inspector" aria-label="Game assistance">
          <h2>Helpers off</h2>
          <p>AI helpers are disabled for you in this game.</p>
          <p className="subtle">
            Moves are sent immediately. Your clock keeps running while reviewing
            history.
          </p>
        </section>
      )}
    </div>
  );
}
