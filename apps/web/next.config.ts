import type { NextConfig } from 'next';
import { resolve } from 'node:path';
import { apiRewrites, socketClientOrigin } from './config/api-origin';
const config: NextConfig = {
  poweredByHeader: false,
  output: 'standalone',
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  allowedDevOrigins: ['127.0.0.1'],
  env: { NEXT_PUBLIC_SOCKET_ORIGIN: socketClientOrigin(process.env) },
  async rewrites() {
    return apiRewrites(process.env.API_ORIGIN);
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
    ];
  },
};
export default config;
