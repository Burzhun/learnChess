import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const inventory = {};
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path.includes('node_modules/') || entry.dev || entry.link) continue;
  let metadata;
  try {
    metadata = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'));
  } catch {
    continue; /* Platform-specific optional package is not installed. */
  }
  const license = metadata.license ?? entry.license ?? 'UNKNOWN';
  (inventory[license] ??= []).push({
    name: metadata.name,
    versions: [metadata.version],
    license,
    homepage: metadata.homepage,
    paths: [resolve(path)],
  });
}
const sections = [
  'THIRD-PARTY NOTICES\nGenerated from installed production workspace dependency metadata. Dependency license files remain in their packages. Stockfish is separately accompanied by GPLv3 text and corresponding source/network under /engine.\n',
];
const openingBook = JSON.parse(
  await readFile('apps/web/features/opening-book.json', 'utf8'),
);
sections.push(
  `\nOpening reference data: ${openingBook.source}\nRevision: ${openingBook.revision}\nLicense: ${openingBook.license}\nhttps://github.com/lichess-org/chess-openings/tree/${openingBook.revision}\n${await readFile('apps/web/public/openings/CC0-1.0.txt', 'utf8')}\n`,
);
let count = 0;
const missing = [];
for (const entries of Object.values(inventory))
  for (const entry of entries) {
    if (entry.name.startsWith('@chess-coach/')) continue;
    count++;
    sections.push(
      `\n${'='.repeat(72)}\n${entry.name} ${entry.versions.join(', ')}\nLicense: ${entry.license}\n${entry.homepage ?? ''}\n`,
    );
    const directory = entry.paths[0];
    const files = (await readdir(directory)).filter((name) =>
      /^(?:licen[sc]e|copying|notice)(?:[._-].*)?$/i.test(name),
    );
    const fallback = entry.name.startsWith('@next/')
      ? join(dirname(require.resolve('next/package.json')), 'license.md')
      : ['client-only', 'react-compiler-runtime'].includes(entry.name)
        ? join(dirname(require.resolve('react/package.json')), 'LICENSE')
        : ['pg-types', 'pgpass'].includes(entry.name)
          ? join(directory, 'README.md')
          : undefined;
    if (!files.length && fallback) {
      sections.push(
        `\nUpstream project license\n${await readFile(fallback, 'utf8')}\n`,
      );
    } else if (!files.length) {
      missing.push(entry.name);
      sections.push(
        'License declared by package metadata; consult the linked project and package distribution for its terms.\n',
      );
    }
    for (const file of files) {
      try {
        sections.push(
          `\n${file}\n${await readFile(join(directory, file), 'utf8')}\n`,
        );
      } catch {
        /* A license directory is not a text file. */
      }
    }
  }
await writeFile(
  'apps/web/public/THIRD_PARTY_NOTICES.txt',
  sections.join(''),
  'utf8',
);
console.log(
  JSON.stringify({ packages: count, withoutTopLevelLicenseFile: missing }),
);
