import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}
test('Stockfish practice previews, cancels, confirms, shows weaknesses and plays at different levels', async ({
  page,
}) => {
  test.setTimeout(90000);
  let aiCalls = 0;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('/api/ai/explain')) aiCalls++;
  });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await expect(
    page.getByLabel('Review my move before sending'),
  ).not.toBeChecked();
  await page.getByLabel('Review my move before sending').check();
  const start = (await page.getByTestId('fen').textContent())!;
  await move(page, 'e2e4');
  await expect(
    page.getByRole('region', { name: 'Move preview' }),
  ).toBeVisible();
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel move', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(start);
  await move(page, 'g1f3');
  await expect(
    page.getByRole('button', { name: 'Confirm move', exact: true }),
  ).toBeEnabled({ timeout: 25000 });
  await expect(page.getByTestId('local-coach')).toContainText('knight');
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText(' w KQkq ');
  await expect(page.getByTestId('fen')).not.toHaveText(start);
  await page.getByRole('button', { name: 'Show position weaknesses' }).click();
  await expect(
    page.getByRole('region', { name: 'Position weaknesses' }),
  ).toContainText('White position');
  await page
    .getByRole('combobox', { name: 'Difficulty', exact: true })
    .selectOption('club');
  await expect(page.getByTestId('fen')).toHaveText(start);
  await page
    .getByRole('combobox', { name: 'Your side', exact: true })
    .selectOption('black');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText(' b KQkq ');
  expect(aiCalls).toBe(0);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/stockfish-play-desktop.png',
    fullPage: true,
  });
});
test('opponent failure offers retry and new play pages are accessible on mobile', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/engine/*.js', (route) => route.abort());
  await page.goto('/play');
  await page
    .getByRole('combobox', { name: 'Your side', exact: true })
    .selectOption('black');
  await expect(
    page.getByRole('alert').filter({ hasText: 'preserved' }),
  ).toBeVisible({ timeout: 20000 });
  await page.unroute('**/engine/*.js');
  await page.getByRole('button', { name: 'Retry opponent' }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 20000,
  });
  expect(
    (await page.getByTestId('chessboard').boundingBox())?.width,
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto('/account');
  await expect(
    page.getByRole('link', { name: 'Create account', exact: true }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/account-mobile.png',
    fullPage: true,
  });
});

test('account service failure is supported and local practice stays available', async ({
  page,
}) => {
  await page.route('**/api/community/**', (route) => route.abort());
  await page.goto('/account');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Local play still works' }),
  ).toBeVisible();
  await page
    .getByRole('link', { name: 'Local Stockfish play', exact: true })
    .click();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
});
