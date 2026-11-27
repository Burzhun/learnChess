import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'allow' });
test('production service worker restores local chess after offline reload', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'production-chromium',
    'Production service worker only',
  );
  await page.goto('/analysis');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole('tab', { name: 'Coach', exact: true }).click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('local-coach')).toContainText('knight leaves');
  await expect(page.getByTestId('storage-status')).toContainText('Offline');
});

test('production Stockfish opponent plays after an offline reload with no API', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'production-chromium',
    'Production service worker only',
  );
  await page.goto('/play');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({
    timeout: 20000,
  });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page
    .getByRole('checkbox', { name: 'Review my move before sending' })
    .uncheck();
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 20000,
  });
  await expect(page.getByTestId('fen')).toContainText(' w KQkq ');
  await expect(page.getByTestId('fen')).not.toContainText(
    'rnbqkbnr/pppppppp/8/8/8/8',
  );
});
