'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { io, type Socket } from 'socket.io-client';
import {
  gameAckSchema,
  lobbySchema,
  socketTicketSchema,
  type Lobby,
  type GameSnapshot,
  type CommunitySession,
  type GameSettings,
} from '@chess-coach/contracts';
import { addLine, createStudy } from '@chess-coach/study-tree';
import {
  communityRequest,
  CommunityRequestError,
  useCommunitySession,
  validatedGame,
} from '../features/community';
import { Button } from './ui/button';
import { PlaySurface } from './play-surface';
import {
  DEFAULT_FRIEND_SETTINGS,
  GameRules,
  GameSettingsFields,
} from './game-settings';
import { PlayerClock } from './player-clock';

export function Friends() {
  const { session, loaded, error, reload } = useCommunitySession();
  return (
    <main className="workspace">
      <p className="eyebrow">Play and learn together</p>
      <h1>Friends & games</h1>
      <p>
        Challenge a friend with your choice of clock and AI helpers for each
        player. Online moves are sent immediately.
      </p>
      {!loaded ? (
        <p role="status">Checking session…</p>
      ) : session.user && session.csrf ? (
        <ConnectedFriends key={session.user.id} session={session} />
      ) : (
        <section className="panel">
          <p>
            <Link href="/account">Register or log in</Link> to add friends and
            play online.
          </p>
          {error && <p role="alert">{error}</p>}
          <Button onClick={() => void reload()}>Retry connection</Button>
          <p>
            <Link href="/play">Play Stockfish without an account</Link>
          </p>
        </section>
      )}
    </main>
  );
}
function ConnectedFriends({ session }: { session: CommunitySession }) {
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [synced, setSynced] = useState(false);
  const [game, setGame] = useState<GameSnapshot | null>(null);
  const [gameId, setGameId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [inviteColor, setInviteColor] = useState<'white' | 'black'>('white');
  const [inviteSettings, setInviteSettings] = useState<GameSettings>(
    DEFAULT_FRIEND_SETTINGS,
  );
  const socket = useRef<Socket | null>(null);
  const selected = useRef<string | null>(null);
  const request = useCallback(
    async (path: string, body?: unknown) =>
      communityRequest(path, body, session.csrf),
    [session.csrf],
  );
  const refresh = useCallback(async () => {
    try {
      setLobby(lobbySchema.parse(await request('lobby')));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Lobby unavailable');
    }
  }, [request]);
  const acceptSnapshot = useCallback((input: unknown) => {
    const next = validatedGame(input);
    if (next.id !== selected.current) return;
    setGame((previous) =>
      previous?.id === next.id &&
      (previous.stateVersion > next.stateVersion ||
        (previous.stateVersion === next.stateVersion &&
          previous.serverNow > next.serverNow))
        ? previous
        : next,
    );
    setSynced(true);
  }, []);
  const join = useCallback(
    (id: string) => {
      setSynced(false);
      if (!socket.current?.connected) return;
      socket.current
        .timeout(8000)
        .volatile.emit(
          'game:join',
          { gameId: id },
          (failure: Error | null, input: unknown) => {
            if (selected.current !== id) return;
            if (failure) {
              setError(
                'Could not synchronize the game. Reconnect to try again.',
              );
              return;
            }
            try {
              const ack = gameAckSchema.parse(input);
              if (!ack.ok) throw new Error(ack.message);
              acceptSnapshot(ack.game);
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : 'Invalid server response',
              );
            }
          },
        );
    },
    [acceptSnapshot],
  );
  useEffect(() => {
    let disposed = false;
    let authRequest = 0;
    const connection = io(process.env.NEXT_PUBLIC_SOCKET_ORIGIN || undefined, {
      path: '/socket.io',
      addTrailingSlash: false,
      transports: ['websocket'],
      auth: (done) => {
        const request = ++authRequest;
        void communityRequest('socket-ticket', {}, session.csrf)
          .then((raw) => {
            if (disposed || request !== authRequest) return;
            const { ticket } = socketTicketSchema.parse(raw);
            done({ ticket });
          })
          .catch((error: unknown) => {
            if (disposed || request !== authRequest) return;
            const retryable =
              error instanceof CommunityRequestError &&
              (error.status === undefined ||
                error.status === 429 ||
                error.status >= 500);
            setError(
              error instanceof Error
                ? error.message
                : 'Socket authentication unavailable.',
            );
            setConnected(false);
            setSynced(false);
            if (retryable) retryConnection();
            else connection.disconnect();
          });
      },
      autoConnect: false,
      reconnectionDelayMax: 5000,
    });
    socket.current = connection;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    const retryConnection = () => {
      if (disposed) return;
      if (retryTimer) clearTimeout(retryTimer);
      connection.disconnect();
      if (!navigator.onLine) return;
      retryTimer = setTimeout(
        () => {
          if (!disposed) connection.connect();
        },
        Math.min(500 * 2 ** Math.min(retries++, 4), 5000),
      );
    };
    const load = () => {
      void refresh();
    };
    connection.on('connect', () => {
      if (retryTimer) clearTimeout(retryTimer);
      retries = 0;
      setConnected(true);
      setError('');
      load();
      if (selected.current) join(selected.current);
    });
    connection.on('disconnect', () => {
      setConnected(false);
      setSynced(false);
    });
    connection.on('connect_error', (error) => {
      setError(
        'Online connection unavailable. Check the API service or log in again.',
      );
      setConnected(false);
      setSynced(false);
      const data: unknown = error.data;
      if (
        data &&
        typeof data === 'object' &&
        'retryable' in data &&
        data.retryable === true &&
        !connection.active
      ) {
        retryConnection();
      }
    });
    connection.on('lobby:changed', load);
    connection.on('game:state', (input: unknown) => {
      try {
        acceptSnapshot(input);
      } catch {
        setSynced(false);
        setError('Game update failed validation. Reconnect before moving.');
      }
    });
    const offline = () => {
      authRequest++;
      if (retryTimer) clearTimeout(retryTimer);
      connection.disconnect();
      setConnected(false);
      setSynced(false);
    };
    const online = () => {
      if (!disposed) connection.connect();
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    if (navigator.onLine) connection.connect();
    load();
    return () => {
      disposed = true;
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      if (retryTimer) clearTimeout(retryTimer);
      connection.removeAllListeners();
      connection.disconnect();
      socket.current = null;
    };
  }, [session.csrf, refresh, join, acceptSnapshot]);
  useEffect(() => {
    const resync = () => {
      if (selected.current && socket.current?.connected) join(selected.current);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') resync();
    };
    window.addEventListener('focus', resync);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('focus', resync);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [join]);
  function open(id: string) {
    selected.current = id;
    setGameId(id);
    setGame(null);
    setError('');
    join(id);
  }
  async function action(path: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      const response = await request(path, body);
      if (path === 'games/rematch') {
        const ack = gameAckSchema.parse(response);
        if (!ack.ok) throw new Error(ack.message);
        acceptSnapshot(ack.game);
      }
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  function command(uci?: string): void {
    const connection = socket.current;
    if (!connection?.connected || !game || !synced || sending) return;
    const id = game.id;
    setSending(true);
    setError('');
    connection.timeout(8000).volatile.emit(
      uci ? 'game:move' : 'game:resign',
      {
        gameId: id,
        commandId: crypto.randomUUID(),
        revision: game.revision,
        ...(uci ? { uci } : {}),
      },
      (failure: Error | null, input: unknown) => {
        setSending(false);
        if (id !== selected.current) return;
        if (failure) {
          setError(
            'Delivery is uncertain. Synchronizing the authoritative position; no move is assumed to have succeeded.',
          );
          join(id);
          return;
        }
        try {
          const ack = gameAckSchema.parse(input);
          if (!ack.ok) throw new Error(ack.message);
          acceptSnapshot(ack.game);
        } catch (error) {
          setError(error instanceof Error ? error.message : 'Move rejected');
          join(id);
        }
      },
    );
  }
  const movesKey = game
    ? JSON.stringify([game.id, game.initialFen, game.moves])
    : '';
  const study = useMemo(() => {
    if (!movesKey) return null;
    const [, fen, moves] = JSON.parse(movesKey) as [string, string, string[]];
    return moves.length
      ? addLine(createStudy(fen), moves, 'import')
      : createStudy(fen);
  }, [movesKey]);
  const color = game?.white.id === session.user?.id ? 'white' : 'black';
  return (
    <>
      <p role="status" data-testid="online-status">
        {connected ? 'Connected' : 'Disconnected — moves are paused'} ·{' '}
        {session.user!.username}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="controls">
        <Button
          onClick={() => {
            if (socket.current?.connected) {
              if (gameId) join(gameId);
              void refresh();
            } else socket.current?.connect();
          }}
        >
          Reconnect / refresh
        </Button>
        <Link href="/account">Account / log out</Link>
      </div>
      {gameId && (
        <section aria-label="Online game">
          <div className="workspace-title">
            <h2>
              {game
                ? `${game.white.username} vs ${game.black.username}`
                : 'Synchronizing game…'}
            </h2>
            <div className="controls">
              <Button
                onClick={() => {
                  selected.current = null;
                  setGameId(null);
                  setGame(null);
                  setSynced(false);
                }}
              >
                Back to friends
              </Button>
              <Button
                disabled={
                  !connected || !synced || sending || game?.status !== 'active'
                }
                onClick={() => command()}
              >
                Resign game
              </Button>
              {game?.status === 'finished' &&
                (game.rematch.gameId ? (
                  <Button
                    icon="play"
                    onClick={() => open(game.rematch.gameId!)}
                  >
                    Open rematch
                  </Button>
                ) : game.rematch.offeredBy ? (
                  game.rematch.offeredBy === session.user!.id ? (
                    <>
                      <span role="status">Rematch offered</span>
                      <Button
                        disabled={busy || !connected}
                        onClick={() =>
                          void action('games/rematch', {
                            gameId: game.id,
                            action: 'decline',
                          })
                        }
                      >
                        Cancel rematch offer
                      </Button>
                    </>
                  ) : (
                    <>
                      <span>
                        {
                          game[
                            game.white.id === game.rematch.offeredBy
                              ? 'white'
                              : 'black'
                          ].username
                        }{' '}
                        offers a rematch
                      </span>
                      <Button
                        disabled={busy || !connected}
                        onClick={() =>
                          void action('games/rematch', {
                            gameId: game.id,
                            action: 'accept',
                          })
                        }
                      >
                        Accept rematch
                      </Button>
                      <Button
                        disabled={busy || !connected}
                        onClick={() =>
                          void action('games/rematch', {
                            gameId: game.id,
                            action: 'decline',
                          })
                        }
                      >
                        Decline rematch
                      </Button>
                    </>
                  )
                ) : (
                  <Button
                    icon="reset"
                    disabled={busy || !connected}
                    onClick={() =>
                      void action('games/rematch', {
                        gameId: game.id,
                        action: 'offer',
                      })
                    }
                  >
                    Offer rematch
                  </Button>
                ))}
            </div>
          </div>
          {game && study && (
            <PlaySurface
              key={game.id}
              study={study}
              color={color}
              allowReview={false}
              helpersAllowed={game.settings.helpers[color]}
              topPlayer={
                <PlayerClock
                  game={game}
                  color={color === 'white' ? 'black' : 'white'}
                  yours={false}
                />
              }
              bottomPlayer={<PlayerClock game={game} color={color} yours />}
              help={<GameRules settings={game.settings} />}
              canMove={
                connected &&
                synced &&
                !sending &&
                game.status === 'active' &&
                (game.moves.length % 2 === 0
                  ? game.white.id
                  : game.black.id) === session.user!.id
              }
              status={
                !connected
                  ? 'Disconnected'
                  : !synced
                    ? 'Synchronizing'
                    : sending
                      ? 'Sending move…'
                      : game.status === 'finished'
                        ? `${game.result} · ${game.reason}`
                        : `${game.moves.length % 2 === 0 ? 'White' : 'Black'} to move`
              }
              onCommit={command}
            />
          )}
        </section>
      )}
      {!gameId && lobby && (
        <div className="lobby-grid">
          <section className="panel">
            <h2>Add a friend</h2>
            <form
              className="controls"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const username = new FormData(form).get('username');
                void action('friends/request', { username });
                form.reset();
              }}
            >
              <label>
                Player username
                <input
                  name="username"
                  required
                  pattern="[A-Za-z0-9_]{3,24}"
                  maxLength={24}
                />
              </label>
              <Button type="submit" disabled={busy}>
                Send friend request
              </Button>
            </form>
            <h3>Incoming requests</h3>
            {!lobby.incoming.length && <p>No incoming requests.</p>}
            {lobby.incoming.map((item) => (
              <div className="social-row" key={item.id}>
                <span>{item.user.username}</span>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action('friends/action', {
                      id: item.id,
                      action: 'accept',
                    })
                  }
                >
                  Accept friend
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action('friends/action', {
                      id: item.id,
                      action: 'decline',
                    })
                  }
                >
                  Decline
                </Button>
              </div>
            ))}
            <h3>Sent requests</h3>
            {lobby.outgoing.map((item) => (
              <div className="social-row" key={item.id}>
                {item.user.username}
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action('friends/action', {
                      id: item.id,
                      action: 'remove',
                    })
                  }
                >
                  Cancel request
                </Button>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Your friends</h2>
            <label>
              My color when inviting
              <select
                value={inviteColor}
                onChange={(event) => {
                  const next = event.target.value as 'white' | 'black';
                  if (next !== inviteColor)
                    setInviteSettings((current) => ({
                      ...current,
                      helpers: {
                        white: current.helpers.black,
                        black: current.helpers.white,
                      },
                    }));
                  setInviteColor(next);
                }}
              >
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
            </label>
            <GameSettingsFields
              settings={inviteSettings}
              color={inviteColor}
              onChange={setInviteSettings}
            />
            {!lobby.friends.length && (
              <p>Add a player and wait for their acceptance.</p>
            )}
            {lobby.friends.map((item) => (
              <div className="social-row" key={item.id}>
                <span>{item.user.username}</span>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action('invitations', {
                      friendId: item.user.id,
                      color: inviteColor,
                      settings: inviteSettings,
                    })
                  }
                >
                  Invite to game
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action('friends/action', {
                      id: item.id,
                      action: 'remove',
                    })
                  }
                >
                  Remove friend
                </Button>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Game invitations</h2>
            {!lobby.invitations.length && <p>No pending invitations.</p>}
            {lobby.invitations.map((item) => (
              <div key={item.id} className="social-row">
                <span>
                  {item.from.username} → {item.to.username} · sender plays{' '}
                  {item.color}
                </span>
                <GameRules settings={item.settings} />
                {item.to.id === session.user!.id ? (
                  <>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void action('invitations/action', {
                          id: item.id,
                          action: 'accept',
                        })
                      }
                    >
                      Accept game
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void action('invitations/action', {
                          id: item.id,
                          action: 'decline',
                        })
                      }
                    >
                      Decline game
                    </Button>
                  </>
                ) : (
                  <span>Awaiting acceptance</span>
                )}
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Your games</h2>
            {!lobby.games.length && <p>No games yet.</p>}
            {lobby.games.map((item) => (
              <div key={item.id} className="social-row">
                <span>
                  {item.white.username} vs {item.black.username} · {item.status}{' '}
                  {item.result}
                </span>
                <GameRules settings={item.settings} />
                <Button onClick={() => open(item.id)}>Open game</Button>
              </div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
