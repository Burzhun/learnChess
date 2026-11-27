import js from '@eslint/js';
import ts from 'typescript-eslint';
import next from 'eslint-config-next/core-web-vitals';

const config = [
  {
    files: ['apps/web/public/sw.js'],
    languageOptions: {
      globals: { self: 'readonly', caches: 'readonly', Response: 'readonly' },
    },
  },
  { ignores: ['apps/web/public/engine/**'] },
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/out/**',
      '.tools/**',
      '.cache/**',
      '.pnpm-store/**',
      '**/next-env.d.ts',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended.map((entry) => ({
    ...entry,
    ignores: ['apps/web/**'],
  })),
  ...next.map((entry) =>
    entry.ignores
      ? entry
      : { ...entry, files: ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'] },
  ),
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    rules: { 'no-undef': 'off', ...ts.configs.recommended.at(-1).rules },
  },
  {
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        AbortController: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        structuredClone: 'readonly',
      },
    },
    settings: { next: { rootDir: 'apps/web/' } },
  },
];
export default config;
