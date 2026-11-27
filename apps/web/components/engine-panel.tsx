'use client';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  strengthLevelSchema,
  type StrengthLevel,
} from '@chess-coach/contracts';
import { replay } from '@chess-coach/chess-core';
import {
  STRENGTH_LEVELS,
  coachingSettings,
  strengthSettings,
} from '../features/strengths';
import {
  formatScore,
  type SearchSettings,
} from '@chess-coach/stockfish-client';
import { addLine, addMove, gameAt, type Study } from '@chess-coach/study-tree';
import { compareMove } from '@chess-coach/chess-analysis';
import { explainMove } from '@chess-coach/chess-explanations';
import { useEngine } from '../features/engine';
import { Button } from './ui/button';
import { AiExplanation } from './ai-explanation';
import { usePreferences } from '../features/preferences';
import { ContinuationPlayer } from './continuation-player';
import { OpeningGuide } from './opening-guide';

export function EnginePanel({
  study,
  replace,
  analysis,
  readOnly = false,
  onRetry,
  orientation,
  animationTarget,
  actionTarget,
  settingsTarget,
  moveHistory,
  fixedStrength,
}: {
  study: Study;
  replace: (study: Study) => void;
  analysis?: ReturnType<typeof useEngine>;
  readOnly?: boolean;
  onRetry?: () => void;
  orientation?: 'white' | 'black';
  animationTarget?: HTMLDivElement | null;
  actionTarget?: HTMLDivElement | null;
  settingsTarget?: HTMLDivElement | null;
  moveHistory: ReactNode;
  fixedStrength?: StrengthLevel;
}) {
  const { preferences, update } = usePreferences();
  const enabled = preferences.engineEnabled;
  const setEnabled = (engineEnabled: boolean) => update({ engineEnabled });
  const settings = preferences.engine;
  const setSettings = (engine: SearchSettings) =>
    update({ engine: { ...engine, multipv: engine.multipv as 1 | 3 | 5 } });
  const [retry, setRetry] = useState(0);
  const [showAnimation, setShowAnimation] = useState(false);
  const animationId = useId();
  const [tab, setTab] = useState<'coach' | 'engine' | 'moves'>('coach');
  const internal = useEngine(
    study,
    enabled && !analysis,
    coachingSettings(preferences, fixedStrength),
    retry,
  );
  const engine = analysis ?? internal;
  const selected = study.nodes[study.selectedNodeId]!;
  const coachingStrength = fixedStrength ?? preferences.coachingStrength;
  const level = coachingStrength === 'beginner' ? 'beginner' : 'intermediate';
  const strength = STRENGTH_LEVELS.find(
    (item) => item.id === coachingStrength,
  )!;
  const setLevel = (input: string) => {
    if (fixedStrength) return;
    const coachingStrength = strengthLevelSchema.parse(input);
    const preset = strengthSettings(coachingStrength);
    update({
      coachingStrength,
      level: coachingStrength === 'beginner' ? 'beginner' : 'intermediate',
      engine: {
        type: preset.type,
        value: preset.value,
        multipv: preset.multipv as 1 | 3 | 5,
      },
    });
  };
  useEffect(() => {
    if (showAnimation && animationTarget)
      animationTarget.scrollIntoView({ block: 'nearest' });
  }, [showAnimation, animationTarget]);
  const parentNode = selected.parentId
    ? study.nodes[selected.parentId]
    : undefined;
  const comparison = selected.moveUci
    ? compareMove(
        engine.parentResult,
        engine.result,
        gameAt(study),
        selected.moveUci,
      )
    : null;
  const local =
    parentNode && selected.moveUci
      ? explainMove(
          parentNode.fen,
          selected.moveUci,
          engine.result?.lines[0]?.uciMoves.slice(0, 20) ?? [],
          comparison ?? undefined,
          level,
        )
      : null;
  let replySan: string | undefined;
  if (engine.result?.bestMoveUci)
    try {
      replySan = replay(selected.fen, [engine.result.bestMoveUci]).san[0];
    } catch {
      /* Invalid or terminal replies are not displayed. */
    }
  const animation = showAnimation && selected.moveUci && (
    <ContinuationPlayer
      study={study}
      analysis={engine.result}
      status={engine.status}
      orientation={orientation ?? preferences.orientation}
      active={!!animationTarget || tab === 'coach'}
      raised={!!animationTarget}
      onClose={() => setShowAnimation(false)}
    />
  );
  const animationToggle = selected.moveUci && (
    <Button
      icon="eye"
      aria-expanded={showAnimation}
      aria-controls={animationTarget?.id ?? animationId}
      onClick={() => setShowAnimation(!showAnimation)}
    >
      {showAnimation ? 'Hide board animation' : 'Show board animation'}
    </Button>
  );
  const coachingControl = !fixedStrength && (
    <label className="coaching-control">
      Coaching level
      <select
        aria-label="Coaching level"
        value={coachingStrength}
        onChange={(event) => setLevel(event.target.value)}
      >
        {STRENGTH_LEVELS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="panel inspector" aria-label="Engine">
      <div className="controls tabs" role="tablist" aria-label="Study details">
        {(['coach', 'engine', 'moves'] as const).map((item, index) => (
          <Button
            icon={
              item === 'coach'
                ? 'book'
                : item === 'engine'
                  ? 'activity'
                  : 'list'
            }
            key={item}
            role="tab"
            id={`${item}-tab`}
            aria-controls={`${item}-panel`}
            aria-selected={tab === item}
            tabIndex={tab === item ? 0 : -1}
            onClick={() => setTab(item)}
            onKeyDown={(event) => {
              const tabs = ['coach', 'engine', 'moves'] as const;
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % 3
                  : event.key === 'ArrowLeft'
                    ? (index + 2) % 3
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? 2
                        : -1;
              if (next >= 0) {
                event.preventDefault();
                setTab(tabs[next]!);
                document.getElementById(`${tabs[next]}-tab`)?.focus();
              }
            }}
          >
            {item[0]!.toUpperCase() + item.slice(1)}
          </Button>
        ))}
      </div>
      <p className="inspector-kicker">
        <span className="local-dot" />
        Local coaching
      </p>
      <div
        className="coach"
        aria-label="Local coach"
        data-testid="local-coach"
        hidden={tab !== 'coach'}
        id="coach-panel"
        role="tabpanel"
        aria-labelledby="coach-tab"
      >
        <h2>Why this move matters</h2>
        {!settingsTarget && coachingControl}
        {replySan && (
          <p data-testid="coach-reply" data-uci={engine.result?.bestMoveUci}>
            <strong>
              {strength.name} reply: {replySan}
            </strong>
            <span className="subtle">
              {' '}
              · Selected for this level; move-quality assessments use the
              evaluated candidates.
            </span>
          </p>
        )}
        {local ? (
          <>
            <p>{local.shortSummary}</p>
            {local.insights.map((insight, index) => (
              <article key={index}>
                <p>{insight.text}</p>
                <p className="subtle">
                  {insight.evidence.confidence} · {insight.evidence.source} ·
                  confidence {local.analysisConfidence}
                </p>
                {insight.evidence.referencedUciLine && parentNode && (
                  <Button
                    icon="forward"
                    disabled={readOnly}
                    onClick={() =>
                      replace(
                        addLine(
                          { ...study, selectedNodeId: parentNode.id },
                          insight.evidence.referencedUciLine!,
                          'engine',
                        ),
                      )
                    }
                  >
                    Explore supporting line
                  </Button>
                )}
              </article>
            ))}
          </>
        ) : (
          <p>Select a move to see why it matters.</p>
        )}
        <OpeningGuide study={study} />
        {selected.moveUci && (
          <div className="optional-animation">
            {!actionTarget && animationToggle}
            <div id={animationId}>{!animationTarget && animation}</div>
          </div>
        )}
        <p className="subtle">
          Local rules. No model or API connection required.
        </p>
        {parentNode && selected.moveUci && (
          <AiExplanation
            request={{
              fenBefore: parentNode.fen,
              moveUci: selected.moveUci,
              level,
              language: 'en',
            }}
          />
        )}
      </div>
      {actionTarget &&
        animationToggle &&
        createPortal(animationToggle, actionTarget)}
      {settingsTarget && createPortal(coachingControl, settingsTarget)}
      {animationTarget &&
        animation &&
        createPortal(
          <div id={`${animationId}-raised`} className="raised-animation">
            {animation}
          </div>,
          animationTarget,
        )}
      <div
        hidden={tab !== 'engine'}
        id="engine-panel"
        role="tabpanel"
        aria-labelledby="engine-tab"
      >
        <h2>Explore the strongest replies</h2>
        <p className="subtle">
          Top engine candidates, not human move probabilities. Scores favor
          White when positive.
        </p>
        <div className="controls">
          <Button
            icon={enabled ? 'pause' : 'play'}
            onClick={() => setEnabled(!enabled)}
          >
            {enabled ? 'Turn engine off' : 'Turn engine on'}
          </Button>
          <Button
            icon="reset"
            disabled={!enabled}
            onClick={() => (onRetry ? onRetry() : setRetry(retry + 1))}
          >
            Retry analysis
          </Button>
        </div>
        <div className="controls engine-settings">
          <label>
            Search mode
            <select
              value={settings.type}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  type: event.target.value as 'time' | 'depth',
                  value: event.target.value === 'time' ? 300 : 10,
                })
              }
            >
              <option value="time">Time budget</option>
              <option value="depth">Depth limit</option>
            </select>
          </label>
          <label>
            Limit
            <select
              value={settings.value}
              onChange={(event) =>
                setSettings({ ...settings, value: Number(event.target.value) })
              }
            >
              {(settings.type === 'time'
                ? [200, 300, 1000, 2000]
                : [6, 10, 14, 18]
              ).map((value) => (
                <option key={value} value={value}>
                  {value}
                  {settings.type === 'time' ? ' ms' : ' ply'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Candidates
            <select
              value={settings.multipv}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  multipv: Number(event.target.value),
                })
              }
            >
              {[1, 3, 5].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
        <p aria-live="polite" data-testid="engine-status">
          {engine.status === 'loading'
            ? `Loading / searching locally${engine.depth ? ` — depth ${engine.depth}` : ''}…`
            : engine.status === 'off'
              ? 'Engine off. Board and local coaching remain available.'
              : (engine.error ??
                `Analysis ready${engine.cached ? ' — cached' : ''}.`)}
        </p>
        {engine.status === 'loading' && (
          <Button onClick={() => setEnabled(false)}>Cancel analysis</Button>
        )}
        {engine.result && (
          <div data-testid="engine-result" data-fen={engine.result.fen}>
            {comparison && (
              <div className="verdict" data-testid="verdict">
                <strong>{comparison.verdict}</strong>
                <p>{comparison.summary}</p>
                <p className="subtle">
                  Depth-dependent heuristic · confidence {comparison.confidence}
                  . Best alternative:{' '}
                  {comparison.bestAlternativeUci ?? 'not established'}.
                  Strongest reply:{' '}
                  {comparison.opponentReplyUci ?? 'not established'}.
                </p>
              </div>
            )}
            <p className="subtle">
              Depth {engine.result.depthReached} ·{' '}
              {engine.result.complete
                ? 'Completed bounded search'
                : 'Partial search — provisional assessment'}
            </p>
            {!engine.result.lines.length && (
              <p>
                {gameAt(study).isGameOver()
                  ? 'No legal engine continuation in this terminal position.'
                  : 'No valid engine lines were returned. Retry or continue exploring locally.'}
              </p>
            )}
            {engine.result.lines.map((line) => (
              <article className="candidate" key={line.rank}>
                <strong>{formatScore(line.score)}</strong>
                <div className="history">
                  {line.sanMoves.slice(0, 8).map((san, index) => (
                    <Button
                      disabled={readOnly}
                      key={index}
                      aria-label={`Replay candidate ${line.rank} through ${san}`}
                      onClick={() =>
                        replace(
                          addLine(
                            study,
                            line.uciMoves.slice(0, index + 1),
                            'engine',
                          ),
                        )
                      }
                    >
                      {san}
                    </Button>
                  ))}
                </div>
                <Button
                  disabled={readOnly}
                  onClick={() => {
                    const first = line.uciMoves[0];
                    if (first) replace(addMove(study, first, 'engine'));
                  }}
                >
                  Add suggestion {line.rank}
                </Button>
              </article>
            ))}
          </div>
        )}
        <p className="subtle">
          Stockfish 19 lite · one local worker · 16 MB hash ·{' '}
          <a href="/engine/COPYING.txt">GPLv3</a> ·{' '}
          <a href="/engine/stockfish-source-with-network.tar.gz">Source</a>
        </p>
      </div>
      <div
        hidden={tab !== 'moves'}
        id="moves-panel"
        role="tabpanel"
        aria-labelledby="moves-tab"
      >
        <h2>Selected path</h2>
        {moveHistory}
        <p className="subtle">
          Left / right arrows navigate the path. F flips the board. Input fields
          keep their usual keyboard behavior.
        </p>
      </div>
    </section>
  );
}
