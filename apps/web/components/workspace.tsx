'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { gameStatus } from '@chess-coach/chess-core';
import { createStudy, gameAt, type Study } from '@chess-coach/study-tree';
import { useStudy } from '../features/study';
import { VariationTree } from './variation-tree';
import { EnginePanel } from './engine-panel';
import { Board } from './chess-board';
import { Button } from './ui/button';
import { usePersistence } from '../features/persistence';
import { usePreferences } from '../features/preferences';
import { StudyTools } from './study-tools';
import { WeaknessPanel } from './weakness-panel';
import { BoardColors } from './board-colors';
import { MoveHistory } from './move-history';
import { historyPath } from '../features/history-path';

const subscribe = () => () => {};
export function Workspace() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return ready ? (
    <RestoredWorkspace />
  ) : (
    <main className="workspace">
      <p role="status">Opening your study…</p>
    </main>
  );
}
function RestoredWorkspace() {
  const storage = usePersistence();
  return storage.loaded ? (
    <StudyWorkspace storageMessage={storage.message} />
  ) : (
    <main className="workspace">
      <p role="status">Restoring your local study…</p>
    </main>
  );
}
function StudyWorkspace({ storageMessage }: { storageMessage: string }) {
  const {
    study,
    move,
    select: selectStudy,
    replace: replaceStudy,
  } = useStudy();
  const [historyTipId, setHistoryTipId] = useState(study.selectedNodeId);
  const [historyReview, setHistoryReview] = useState<{
    studyId: string;
    nodeId: string;
  } | null>(null);
  const reviewing =
    historyReview?.studyId === study.id &&
    historyReview.nodeId === study.selectedNodeId;
  const select = useCallback(
    (id: string) => {
      setHistoryTipId((current) => historyPath(study, current).at(-1)!.id);
      setHistoryReview(null);
      selectStudy(id);
    },
    [selectStudy, study],
  );
  const replace = useCallback(
    (next: Study) => {
      setHistoryTipId(next.selectedNodeId);
      setHistoryReview(null);
      replaceStudy(next);
    },
    [replaceStudy],
  );
  const { preferences, update } = usePreferences();
  const orientation = preferences.orientation;
  const setOrientation = (orientation: 'white' | 'black') =>
    update({ orientation });
  const [compact, setCompact] = useState(false);
  const [animationTarget, setAnimationTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const [actionTarget, setActionTarget] = useState<HTMLDivElement | null>(null);
  const [settingsTarget, setSettingsTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const game = gameAt(study);
  const historyNodes = historyPath(study, historyTipId);
  const node = study.nodes[study.selectedNodeId]!;
  const online = useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify);
      window.addEventListener('offline', notify);
      return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) ||
            event.target.isContentEditable))
      )
        return;
      if (event.key === 'ArrowLeft' && node.parentId) {
        event.preventDefault();
        select(node.parentId);
      }
      if (event.key === 'ArrowRight' && node.childIds.length === 1) {
        event.preventDefault();
        select(node.childIds[0]!);
      }
      if (event.key.toLowerCase() === 'f')
        update({ orientation: orientation === 'white' ? 'black' : 'white' });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [node, select, update, orientation]);
  const history = (label: string) => (
    <MoveHistory
      study={study}
      nodes={historyNodes}
      label={label}
      onSelect={(id) => {
        setHistoryTipId(historyNodes.at(-1)!.id);
        selectStudy(id);
        setHistoryReview({ studyId: study.id, nodeId: id });
      }}
      onPlayFromHere={() => setHistoryReview(null)}
      playDisabled={!reviewing || game.isGameOver()}
    />
  );
  return (
    <main className="workspace">
      <div className="workspace-title">
        <div>
          <h1>Analysis studio</h1>
        </div>
        <StudyTools study={study} replace={replace} />
      </div>
      <div className={`workspace-grid${compact ? ' compact' : ''}`}>
        <div
          className="board-settings workspace-toolbar"
          ref={setSettingsTarget}
        >
          <Button icon="plus" onClick={() => replace(createStudy())}>
            New study
          </Button>
          <Button icon="layers" onClick={() => setCompact(!compact)}>
            {compact ? 'Show variations' : 'Compact view'}
          </Button>
          <Button
            icon="flip"
            onClick={() =>
              setOrientation(orientation === 'white' ? 'black' : 'white')
            }
          >
            Flip board
          </Button>
          <BoardColors />
        </div>
        <div className="workspace-context">
          <p role="status">{gameStatus(game)}</p>
          <p className="subtle" data-testid="storage-status">
            {storageMessage}{' '}
            {!online &&
              'Offline — local play and coaching remain available; AI needs a connection.'}
          </p>
          {reviewing && (
            <p className="subtle">
              Reviewing a move. Choose Play from here to continue from this
              position.
            </p>
          )}
        </div>
        <section className="board-area" aria-label="Chess board">
          <div className="board-stage">
            <div className="main-board-column">
              <Board
                key={node.id}
                game={game}
                onMove={(uci) => !reviewing && move(uci)}
                disabled={reviewing}
                orientation={orientation}
                controls={
                  <div
                    className="board-actions"
                    aria-label="Study controls"
                    ref={setActionTarget}
                  >
                    <Button
                      icon="back"
                      disabled={!node.parentId}
                      onClick={() => node.parentId && select(node.parentId)}
                    >
                      Back
                    </Button>
                    <Button
                      icon="forward"
                      disabled={node.childIds.length !== 1}
                      onClick={() =>
                        node.childIds[0] && select(node.childIds[0])
                      }
                    >
                      Forward
                    </Button>
                  </div>
                }
              />
            </div>
            <div className="board-side-column">
              <div
                id="study-animation"
                className="animation-slot"
                ref={setAnimationTarget}
              />
              {history('Selected move history')}
            </div>
          </div>
          <details className="position-details">
            <summary>Position FEN</summary>
            <code className="fen" data-testid="fen">
              {game.fen()}
            </code>
          </details>
          <WeaknessPanel
            game={game}
            color={game.turn()}
            buttonTarget={actionTarget}
          />
        </section>
        <EnginePanel
          moveHistory={history('Details move history')}
          study={study}
          replace={replace}
          animationTarget={animationTarget}
          actionTarget={actionTarget}
          settingsTarget={settingsTarget}
        />
        {!compact && <VariationTree study={study} onSelect={select} />}
      </div>
    </main>
  );
}
