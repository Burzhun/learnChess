'use client';
import { useState } from 'react';
import {
  createStudy,
  exportPgn,
  importPgn,
  importStudyJson,
  validateStudy,
  type Study,
} from '@chess-coach/study-tree';
import { localDB } from '../features/engine-cache';
import { Button } from './ui/button';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function StudyTools({
  study,
  replace,
}: {
  study: Study;
  replace: (study: Study) => void;
}) {
  const [format, setFormat] = useState<'fen' | 'pgn' | 'json'>('fen');
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState<Study[]>([]);
  function load() {
    try {
      const next =
        format === 'fen'
          ? createStudy(text.trim())
          : format === 'pgn'
            ? importPgn(text)
            : importStudyJson(text);
      replace(next);
      setMessage('Study imported successfully.');
    } catch (error) {
      setMessage(
        `Import rejected. Your study is unchanged. ${error instanceof Error ? error.message : 'Invalid input'}`,
      );
    }
  }
  return (
    <details className="study-tools panel">
      <summary>Import, export and saved studies</summary>
      <div className="controls">
        <Button
          onClick={() =>
            download(
              'chess-study.pgn',
              exportPgn(study),
              'application/x-chess-pgn',
            )
          }
        >
          Export PGN
        </Button>
        <Button
          onClick={() =>
            download(
              'chess-study.json',
              JSON.stringify(study, null, 2),
              'application/json',
            )
          }
        >
          Export study JSON
        </Button>
        <Button
          onClick={() =>
            download(
              'position.fen',
              study.nodes[study.selectedNodeId]!.fen,
              'text/plain',
            )
          }
        >
          Export FEN
        </Button>
        <Button
          onClick={() => {
            void localDB()
              .then(async (db) => {
                const all: unknown[] = await db.getAll('studies');
                setSaved(all.map(validateStudy));
                setMessage('Saved studies loaded.');
              })
              .catch(() =>
                setMessage('Saved studies unavailable. Export a backup.'),
              );
          }}
        >
          List saved studies
        </Button>
      </div>
      {saved.map((item) => (
        <Button key={item.id} onClick={() => replace(item)}>
          {item.title} · {Object.keys(item.nodes).length} positions
        </Button>
      ))}
      <label>
        Study title
        <input
          value={study.title}
          maxLength={150}
          onChange={(event) =>
            replace({
              ...study,
              title: event.target.value,
              updatedAt: new Date().toISOString(),
            })
          }
        />
      </label>
      <label>
        Import format
        <select
          value={format}
          onChange={(event) => setFormat(event.target.value as typeof format)}
        >
          <option value="fen">FEN position</option>
          <option value="pgn">PGN with variations</option>
          <option value="json">Study JSON</option>
        </select>
      </label>
      <label>
        Import text
        <textarea
          rows={4}
          value={text}
          maxLength={1500000}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label>
        Choose import file
        <input
          type="file"
          accept=".fen,.pgn,.json,.txt"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size > 1500000) {
              setMessage('Import file is too large.');
              return;
            }
            void file
              .text()
              .then((contents) => {
                setText(contents);
                if (file.name.endsWith('.pgn')) setFormat('pgn');
                else if (file.name.endsWith('.json')) setFormat('json');
                else setFormat('fen');
              })
              .catch(() => setMessage('File could not be read.'));
          }}
        />
      </label>
      <Button onClick={load}>Import study</Button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
