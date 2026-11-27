'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_POSITION } from '@chess-coach/chess-core';
import {
  createStudy,
  addMove,
  gameAt,
  pathTo,
  selectNode,
  type Study,
} from '@chess-coach/study-tree';
import { cacheKey, StockfishClient } from '@chess-coach/stockfish-client';
import {
  strengthLevelSchema,
  type StrengthLevel,
} from '@chess-coach/contracts';
import { STRENGTH_LEVELS, opponentSettings } from '../features/strengths';
import { usePreferences } from '../features/preferences';
import { cachedAnalysis, cacheAnalysis } from '../features/engine-cache';
import { PlaySurface } from './play-surface';
import { Button } from './ui/button';
import { PositionEditor } from './position-editor';
import {
  lastPlayerMoveParent,
  revertPlayerTurn,
} from '../features/revert-turn';

export function EngineGame() {
  const [study, setStudy] = useState<Study>(() => createStudy());
  const [color, setColor] = useState<'white' | 'black'>('white');
  const [level, setLevel] = useState<StrengthLevel>('beginner');
  const [editing, setEditing] = useState(false);
  const preferences = usePreferences((state) => state.preferences);
  const search = JSON.stringify(opponentSettings(level, preferences));
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState<{
    node: string;
    message: string;
  } | null>(null);
  const game = gameAt(study);
  const over = game.isGameOver();
  const botTurn =
    !editing && !over && game.turn() !== (color === 'white' ? 'w' : 'b');
  const node = study.selectedNodeId;
  const error = failure?.node === node ? failure.message : null;
  function restart() {
    setStudy((current) => createStudy(current.initialFen));
    setFailure(null);
  }
  useEffect(() => {
    if (!botTurn) return;
    const abort = new AbortController();
    const client = new StockfishClient();
    const timer = setTimeout(() => {
      void (async () => {
        const settings = JSON.parse(search) as ReturnType<
          typeof opponentSettings
        >;
        const moves = pathTo(study).flatMap((node) =>
          node.moveUci ? [node.moveUci] : [],
        );
        const key = cacheKey(study.initialFen, moves, settings);
        const cached = await cachedAnalysis(key, gameAt(study).fen());
        if (abort.signal.aborted) return;
        const result = cached?.bestMoveUci
          ? cached
          : await client.analyze(
              study.initialFen,
              moves,
              settings,
              abort.signal,
            );
        if (abort.signal.aborted) return;
        await cacheAnalysis(key, result);
        if (abort.signal.aborted) return;
        if (!result.bestMoveUci)
          throw new Error('Stockfish did not return a legal move.');
        setStudy((current) =>
          current.selectedNodeId === node
            ? addMove(current, result.bestMoveUci!, 'engine')
            : current,
        );
      })().catch((error) => {
        if (!abort.signal.aborted)
          setFailure({
            node,
            message:
              error instanceof Error ? error.message : 'Engine unavailable',
          });
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
      client.cancel();
    };
  }, [botTurn, study, node, search, retry]);
  return (
    <main className="workspace">
      <div className="workspace-title">
        <div>
          <h1>Play Stockfish</h1>
        </div>
      </div>
      {editing ? (
        <PositionEditor
          initialFen={game.fen({ forceEnpassantSquare: true })}
          color={color}
          difficulty={level}
          onCancel={() => setEditing(false)}
          onStart={(fen, side, difficulty) => {
            setStudy(createStudy(fen));
            setColor(side);
            setLevel(difficulty);
            setFailure(null);
            setEditing(false);
          }}
        />
      ) : (
        <PlaySurface
          key={study.id}
          study={study}
          color={color}
          aiColor={color === 'white' ? 'b' : 'w'}
          coachingStrength={level}
          onRestart={restart}
          canMove={!botTurn && !over}
          analysisEnabled={!botTurn}
          onPlayFromHere={(nodeId) => {
            setStudy((current) => selectNode(current, nodeId));
            setFailure(null);
          }}
          canRevert={!!lastPlayerMoveParent(study, color)}
          onRevert={() => {
            setStudy((current) => revertPlayerTurn(current, color));
            setFailure(null);
          }}
          gameControls={
            <div className="controls game-options">
              <Button icon="plus" onClick={restart}>
                New game
              </Button>
              <Button icon="settings" onClick={() => setEditing(true)}>
                Custom position
              </Button>
              {study.initialFen !== DEFAULT_POSITION && (
                <Button
                  icon="reset"
                  onClick={() => {
                    setStudy(createStudy());
                    setFailure(null);
                  }}
                >
                  Standard game
                </Button>
              )}
              <label>
                Your side
                <select
                  value={color}
                  onChange={(event) => {
                    setColor(event.target.value as 'white' | 'black');
                    setStudy(createStudy(study.initialFen));
                    setFailure(null);
                  }}
                >
                  <option value="white">White</option>
                  <option value="black">Black</option>
                </select>
              </label>
              <label>
                Difficulty
                <select
                  value={level}
                  onChange={(event) => {
                    setLevel(strengthLevelSchema.parse(event.target.value));
                    setStudy(createStudy(study.initialFen));
                    setFailure(null);
                  }}
                >
                  {STRENGTH_LEVELS.map((item) => (
                    <option key={item.name} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          }
          help={
            <details className="game-help">
              <summary>About practice levels</summary>
              <p>
                Four Stockfish skill settings, with bounded thinking time. These
                are practice levels, not Elo ratings. Changing side or
                difficulty starts a new game from the current starting position.
                Coaching always matches Difficulty. New game restarts the same
                setup; Custom position lets you rearrange it. This game lasts
                until you leave this page.
              </p>
            </details>
          }
          notice={
            <>
              {study.initialFen !== DEFAULT_POSITION && (
                <p className="subtle">
                  Custom starting position · New game restarts this setup.
                </p>
              )}
              {error && (
                <div role="alert" className="panel">
                  <p>{error} Your game is preserved.</p>
                  <Button
                    icon="reset"
                    onClick={() => {
                      setFailure(null);
                      setRetry(retry + 1);
                    }}
                  >
                    Retry opponent
                  </Button>
                </div>
              )}
            </>
          }
          status={
            over
              ? 'Game finished'
              : botTurn
                ? error
                  ? 'Opponent unavailable'
                  : 'Stockfish is thinking…'
                : 'Your turn'
          }
          onCommit={(uci) => setStudy((current) => addMove(current, uci))}
        />
      )}
    </main>
  );
}
