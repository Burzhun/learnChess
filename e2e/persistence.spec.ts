import { expect, test } from '@playwright/test';
test('restores a study on reload and rejects corrupted imports without losing data', async ({
  page,
}) => {
  await page.goto('/analysis');
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const fen = await page.getByTestId('fen').textContent();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('chess-coach');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const count = await new Promise<number>((resolve) => {
          const request = db
            .transaction('studies')
            .objectStore('studies')
            .count();
          request.onsuccess = () => resolve(request.result);
        });
        db.close();
        return count;
      }),
    )
    .toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByTestId('fen')).toHaveText(fen!);
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import format').selectOption('pgn');
  await page
    .getByLabel('Import text')
    .fill('1. e4 (1. d4 d5 (1... Nf6 2. c4)) e5 *');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await expect(page.getByText('Study imported successfully.')).toBeVisible();
  const imported = await page.getByTestId('fen').textContent();
  await page.getByLabel('Import text').fill('1. e4 e5 2. nonsense *');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await expect(
    page.getByText(/Import rejected. Your study is unchanged/),
  ).toBeVisible();
  await expect(page.getByTestId('fen')).toHaveText(imported!);
});
test('custom terminal FEN prevents moves and allows a fresh study', async ({
  page,
}) => {
  await page.goto('/analysis');
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import text').fill('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await expect(
    page.getByRole('status').filter({ hasText: 'stalemate' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New study', exact: true }).click();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
});
