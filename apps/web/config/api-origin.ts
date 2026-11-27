export function apiRewrites(value: string | undefined) {
  const configured = value?.trim() || 'http://127.0.0.1:3001';
  let origin: string;
  try {
    const url = new URL(configured);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/+$/u.test(url.pathname)
    )
      throw new Error();
    origin = url.origin;
  } catch {
    // Do not echo a malformed value: it could contain pasted credentials.
    throw new Error(
      'API_ORIGIN must be an HTTP(S) origin without credentials, a path, query or fragment.',
    );
  }
  return ['/api/community/:path*', '/socket.io/:path*', '/api/ai/:path*'].map(
    (source) => ({
      source,
      destination: `${origin}${source}`,
    }),
  );
}
