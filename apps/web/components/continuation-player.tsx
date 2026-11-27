'use client';
import {
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { Chessboard } from 'react-chessboard';
import type { Study } from '@chess-coach/study-tree';
import type { EngineAnalysis } from '@chess-coach/stockfish-client';
import { buildContinuation, type Continuation } from '../features/continuation';
import { accessiblePieces } from './chess-board';
import { Button } from './ui/button';
import { usePreferences } from '../features/preferences';
import { BOARD_THEMES } from '../features/board-themes';

const motionQuery = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (notify: () => void) => {
  const media = window.matchMedia(motionQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

export function ContinuationPlayer({
  study,
  analysis,
  status,
  orientation,
  active,
  raised = false,
  onClose,
}: {
  study: Study;
  analysis?: EngineAnalysis;
  status: string;
  orientation: 'white' | 'black';
  active: boolean;
  raised?: boolean;
  onClose?: () => void;
}) {
  const Heading = raised ? 'h2' : 'h3';
  const line = useMemo(
    () => (analysis ? buildContinuation(study, analysis) : null),
    [study, analysis],
  );
  return (
    <section
      className={`continuation${raised ? ' continuation-raised' : ''}`}
      aria-label="Stockfish continuation"
    >
      <Heading>Possible continuation</Heading>
      <details className="continuation-about">
        <summary>About this line</summary>
        <p className="subtle">
          The selected move, then Stockfish’s chosen reply at the coaching level
          and up to six continuation moves. This illustrates a possible
          continuation; it does not prove every reply is forced.
        </p>
      </details>
      {line ? (
        <Playback
          key={JSON.stringify([study.selectedNodeId, line])}
          line={line}
          orientation={orientation}
          active={active}
        />
      ) : (
        <p role="status">
          {status === 'loading'
            ? 'Waiting for a local Stockfish continuation…'
            : status === 'off'
              ? 'Analysis is off or paused. Enable the engine to see a continuation.'
              : status === 'error'
                ? 'Engine unavailable. Retry analysis to see a continuation.'
                : 'No legal Stockfish continuation is available for this move.'}
        </p>
      )}
      {onClose && (
        <Button icon="close" aria-label="Close animation" onClick={onClose}>
          Close
        </Button>
      )}
    </section>
  );
}
function Playback({
  line,
  orientation,
  active,
}: {
  line: Continuation;
  orientation: 'white' | 'black';
  active: boolean;
}) {
  const id = useId();
  const theme =
    BOARD_THEMES[usePreferences((state) => state.preferences.boardTheme)];
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => true,
  );
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);
  const [speed, setSpeed] = useState(1200);
  const last = line.frames.length - 1;
  const playing =
    active && !paused && (!reducedMotion || manual) && step < last;
  const frame = line.frames[step]!;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => setStep((current) => Math.min(current + 1, last)),
      speed,
    );
    return () => clearTimeout(timer);
  }, [playing, step, last, speed]);
  function go(index: number) {
    setPaused(true);
    setStep(index);
  }
  return (
    <>
      {line.partial && (
        <p className="subtle">
          Partial search — this continuation and its assessment are provisional.
        </p>
      )}
      {line.terminal && (
        <p>This move ends the game. There are no further replies.</p>
      )}
      {reducedMotion && (
        <p className="subtle">
          Reduced motion: use Next or choose Play to advance the line.
        </p>
      )}
      <figure>
        <div
          className="continuation-board"
          data-testid="continuation-board"
          data-fen={frame.fen}
          data-step={step}
          role="img"
          aria-label={`Continuation board: ${frame.label}`}
        >
          <div inert aria-hidden="true">
            <Chessboard
              options={{
                id: `continuation-${id}`,
                position: frame.fen,
                boardOrientation: orientation,
                pieces: accessiblePieces,
                allowDragging: false,
                allowDrawingArrows: false,
                showAnimations: !reducedMotion,
                animationDurationInMs: 300,
                darkSquareStyle: { backgroundColor: theme.dark },
                lightSquareStyle: { backgroundColor: theme.light },
                darkSquareNotationStyle: { color: '#101820' },
                lightSquareNotationStyle: { color: '#101820' },
                squareStyles:
                  frame.from && frame.to
                    ? {
                        [frame.from]: { backgroundColor: '#dfbd6599' },
                        [frame.to]: { backgroundColor: '#dfbd65bb' },
                      }
                    : {},
              }}
            />
          </div>
        </div>
        <figcaption aria-live={playing ? 'off' : 'polite'}>
          <strong>{frame.label}</strong>
          <p data-testid="continuation-caption">{frame.description}</p>
          <span className="subtle">
            Step {step} of {last}
            {step === last ? ' · End of line' : ''}
          </span>
        </figcaption>
      </figure>
      <div
        className="controls playback-controls"
        aria-label="Continuation playback"
      >
        <Button
          icon="back"
          aria-label="Previous reply"
          disabled={step === 0}
          onClick={() => go(step - 1)}
        >
          Previous
        </Button>
        <Button
          icon={playing ? 'pause' : 'play'}
          aria-label={playing ? 'Pause continuation' : 'Play continuation'}
          disabled={step === last}
          onClick={() => {
            setManual(true);
            setPaused(playing);
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </Button>
        <Button
          icon="forward"
          aria-label="Next reply"
          disabled={step === last}
          onClick={() => go(step + 1)}
        >
          Next
        </Button>
        <Button
          icon="reset"
          aria-label="Replay continuation"
          onClick={() => {
            setStep(0);
            setPaused(false);
            setManual(true);
          }}
        >
          Replay
        </Button>
        <label htmlFor={`speed-${id}`}>Playback speed</label>
        <select
          id={`speed-${id}`}
          value={speed}
          onChange={(event) => setSpeed(Number(event.target.value))}
        >
          <option value={1800}>Slow</option>
          <option value={1200}>Normal</option>
          <option value={650}>Fast</option>
        </select>
      </div>
      <div
        className="history continuation-moves"
        aria-label="Continuation moves"
      >
        {line.frames.map((frame, index) => (
          <Button
            key={index}
            aria-label={`Show continuation step ${index}: ${frame.label}`}
            aria-current={step === index ? 'step' : undefined}
            onClick={() => go(index)}
          >
            {index === 0 ? 'Start' : frame.label}
          </Button>
        ))}
      </div>
    </>
  );
}
