import { expect, it } from 'vitest';
import { apiRewrites, socketClientOrigin } from './api-origin';

it('uses the public API origin for Vercel sockets and supports an explicit public override', () => {
  expect(socketClientOrigin({ API_ORIGIN: 'http://api:3001' })).toBe('');
  expect(
    socketClientOrigin({
      VERCEL: '1',
      API_ORIGIN: ' https://api.example.com/ ',
    }),
  ).toBe('https://api.example.com');
  expect(
    socketClientOrigin({
      NEXT_PUBLIC_SOCKET_ORIGIN: 'https://socket.example.com/',
      VERCEL: '1',
      API_ORIGIN: 'http://api:3001',
    }),
  ).toBe('https://socket.example.com');
  expect(() =>
    socketClientOrigin({
      NEXT_PUBLIC_SOCKET_ORIGIN: 'https://user:secret@socket.example.com',
    }),
  ).toThrow('API_ORIGIN must be');
});

it('normalizes pasted trailing slashes for community, AI and Socket.IO proxy paths', () => {
  const expected = [
    {
      source: '/api/community/:path*',
      destination: 'https://api.example.com/api/community/:path*',
    },
    {
      source: '/socket.io/:path*',
      destination: 'https://api.example.com/socket.io/:path*',
    },
    {
      source: '/api/ai/:path*',
      destination: 'https://api.example.com/api/ai/:path*',
    },
  ];
  for (const value of [
    'https://api.example.com',
    'https://api.example.com/',
    ' https://api.example.com///\n',
  ]) {
    expect(apiRewrites(value)).toEqual(expected);
  }
});
it('keeps account-free local startup usable without a configured API', () => {
  for (const value of [undefined, '', ' \n']) {
    expect(apiRewrites(value)[0]?.destination).toBe(
      'http://127.0.0.1:3001/api/community/:path*',
    );
  }
  expect(apiRewrites('http://api:3001/')[1]?.destination).toBe(
    'http://api:3001/socket.io/:path*',
  );
});
it('rejects malformed or credential-bearing origins without including the supplied value in errors', () => {
  for (const value of [
    'api.example.com',
    'ftp://api.example.com',
    'https://api.example.com/api',
    'https://api.example.com?key=secret',
    'https://api.example.com/#fragment',
    'https://user:secret@api.example.com',
  ]) {
    expect(() => apiRewrites(value)).toThrow(
      'API_ORIGIN must be an HTTP(S) origin without credentials, a path, query or fragment.',
    );
    try {
      apiRewrites(value);
    } catch (error) {
      expect(String(error)).not.toContain('secret');
    }
  }
});
