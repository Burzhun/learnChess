import { expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { CommunityGateway } from './gateway';
import { CommunityService } from './service';

it('ignores commands without a valid acknowledgement callback before accessing sessions or storage', async () => {
  const service = new CommunityService(null);
  const identity = vi.spyOn(service, 'identity');
  const identityByHash = vi.spyOn(service, 'identityByHash');
  const limit = vi.spyOn(service, 'limit');
  const command = vi.spyOn(service, 'command');
  const gateway = new CommunityGateway(service);
  const socket = {} as Socket;
  for (const ack of [undefined, null, 'callback', {}]) {
    await gateway.joinGame(socket, { gameId: 'untrusted' }, ack);
    await gateway.makeMove(socket, { uci: 'e2e4' }, ack);
    await gateway.resignGame(socket, {}, ack);
  }
  expect(identity).not.toHaveBeenCalled();
  expect(identityByHash).not.toHaveBeenCalled();
  expect(limit).not.toHaveBeenCalled();
  expect(command).not.toHaveBeenCalled();
});
