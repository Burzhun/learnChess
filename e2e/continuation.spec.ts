import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('a separate board animates a tactical continuation with pause, replay and steps while the study stays fixed', async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  let aiCalls = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('/api/ai/explain')) aiCalls++;
  });
  await page.goto('/analysis');
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import text').fill('3r3k/8/8/8/8/8/3Q4/K7 w - - 0 1');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await page.getByLabel('Play a move').fill('d2d4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const primary = (await page.getByTestId('fen').textContent())!;
  const player = page.getByRole('region', { name: 'Stockfish continuation' });
  const board = page.getByTestId('continuation-board');
  await expect(board).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(board).toBeVisible({ timeout: 20000 });
  await player
    .getByRole('button', { name: 'Pause continuation', exact: true })
    .click();
  const paused = await board.getAttribute('data-step');
  await page.waitForTimeout(1400);
  await expect(board).toHaveAttribute('data-step', paused!);
  await player
    .getByRole('button', { name: /Show continuation step 2:/ })
    .click();
  await expect(page.getByTestId('continuation-caption')).toContainText(
    'Black captures a queen',
  );
  await expect(board).not.toHaveAttribute('data-fen', primary);
  await expect(page.getByTestId('fen')).toHaveText(primary);
  await expect(
    page
      .getByRole('listbox', { name: 'Selected move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(2);
  await player
    .getByRole('button', { name: 'Previous reply', exact: true })
    .click();
  await expect(board).toHaveAttribute('data-step', '1');
  await player.getByRole('button', { name: 'Next reply', exact: true }).click();
  await expect(board).toHaveAttribute('data-step', '2');
  await player
    .getByLabel('Playback speed', { exact: true })
    .selectOption('650');
  await player
    .getByRole('button', { name: 'Replay continuation', exact: true })
    .click();
  await expect
    .poll(async () => Number(await board.getAttribute('data-step')))
    .toBeGreaterThan(0);
  await player
    .getByRole('button', { name: 'Pause continuation', exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await board.boundingBox())?.width).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/continuation-mobile.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(board).toHaveCount(0);
  expect(aiCalls).toBe(0);
  expect(errors).toEqual([]);
});

test('move-preview playback respects reduced motion and cancel removes the separate line without committing', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/play');
  await page.getByLabel('Review my move before sending').check();
  const start = (await page.getByTestId('fen').textContent())!;
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const board = page.getByTestId('continuation-board');
  await expect(board).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(board).toBeVisible({ timeout: 20000 });
  const player = page.getByRole('region', { name: 'Stockfish continuation' });
  await expect(
    player.getByRole('button', { name: 'Play continuation', exact: true }),
  ).toBeVisible();
  await expect(board).toHaveAttribute('data-step', '0');
  await page.waitForTimeout(1400);
  await expect(board).toHaveAttribute('data-step', '0');
  await player.getByRole('button', { name: 'Next reply', exact: true }).click();
  await expect(board).toHaveAttribute(
    'data-fen',
    (await page.getByTestId('fen').textContent())!,
  );
  await player.getByRole('button', { name: 'Next reply', exact: true }).click();
  await expect(board).toHaveAttribute('data-step', '2');
  await expect(page.getByTestId('game-status')).toContainText('Your turn');
  await page.getByRole('button', { name: 'Cancel move', exact: true }).click();
  await expect(board).toHaveCount(0);
  await expect(page.getByTestId('fen')).toHaveText(start);
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(board).toBeVisible({ timeout: 20000 });
  await expect(board).toHaveAttribute('data-step', '0');
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 20000,
  });
  await expect(page.getByTestId('fen')).toContainText(' w KQkq ');
});
