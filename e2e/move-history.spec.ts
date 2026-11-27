import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}

test('compact history scrolls, supports keyboard review and explicitly branches without losing the original line', async ({
  page,
}) => {
  test.setTimeout(60000);
  let aiCalls = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/ai/explain')) aiCalls++;
  });
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import format').selectOption('pgn');
  await page
    .getByLabel('Import text')
    .fill(
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 *',
    );
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await expect(page.getByText('Study imported successfully.')).toBeVisible();
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  const list = page.getByRole('listbox', {
    name: 'Selected move history',
    exact: true,
  });
  await expect(list.getByRole('option')).toHaveCount(21);
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  await expect(list.locator('..')).toHaveCSS('display', 'grid');
  expect((await list.boundingBox())!.height).toBeGreaterThanOrEqual(150);
  expect((await list.boundingBox())!.height).toBeLessThanOrEqual(170);
  const original = (await page.getByTestId('fen').textContent())!;
  await page.screenshot({
    path: '.cache/qa/move-history-desktop.png',
    fullPage: true,
  });
  await list.focus();
  await list.press('Home');
  await list.press('ArrowDown');
  await expect(list.locator('option:checked')).toHaveText('1. e4');
  await expect(page.getByTestId('fen')).toContainText('4P3');
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await expect(list.getByRole('option')).toHaveCount(21);
  await list.selectOption({ label: '10... Nbd7' });
  await expect(page.getByTestId('fen')).toHaveText(original);
  await list.selectOption({ label: '1. e4' });
  await page
    .getByRole('button', { name: 'Play from here', exact: true })
    .click();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await move(page, 'c7c5');
  await expect(list.getByRole('option')).toHaveCount(3);
  await expect(list.locator('option:checked')).toHaveText('1... c5');
  await page
    .getByText('All variations (keyboard navigation)', { exact: true })
    .click();
  const tree = page.getByRole('region', { name: 'Variation tree' });
  await expect(
    tree.getByRole('button', { name: '10... Nbd7', exact: true }),
  ).toBeVisible();
  await tree.getByRole('button', { name: '1... e5', exact: true }).click();
  await expect(page.getByTestId('fen')).toContainText('4p3');
  await page.getByRole('tab', { name: 'Moves', exact: true }).click();
  const details = page.getByRole('tabpanel', { name: 'Moves', exact: true });
  await details.getByRole('listbox').selectOption({ label: 'Start' });
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await details
    .getByRole('button', { name: 'Play from here', exact: true })
    .click();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  expect(aiCalls).toBe(0);
});

test('Stockfish history selection is private review until Play from here resumes the selected position', async ({
  page,
}) => {
  test.setTimeout(60000);
  const hydrationErrors: string[] = [];
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /hydration|hydrated/i.test(message.text())
    )
      hydrationErrors.push(message.text());
  });
  await page.goto('/play');
  await expect(
    page.getByRole('combobox', { name: 'Coaching level', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('Review my move before sending').uncheck();
  const start = (await page.getByTestId('fen').textContent())!;
  const list = page.getByRole('listbox', {
    name: 'Game move history',
    exact: true,
  });
  await move(page, 'e2e4');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const live = (await page.getByTestId('fen').textContent())!;
  await list.selectOption({ label: 'Start' });
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await expect(list.getByRole('option')).toHaveCount(3);
  await page
    .getByRole('button', { name: 'Return to live position', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toHaveText(live);
  await list.selectOption({ label: 'Start' });
  await page
    .getByRole('button', { name: 'Play from here', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toHaveText(start);
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await move(page, 'd2d4');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText('3P4');
  // Resuming after the player's move lets the AI take its own turn.
  await list.selectOption({ label: '1. d4' });
  await page
    .getByRole('button', { name: 'Play from here', exact: true })
    .click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(list.getByRole('option')).toHaveCount(3);
  await expect(page.getByTestId('fen')).toContainText(' w ');
  expect(hydrationErrors).toEqual([]);
});

test('resuming history cancels an outstanding Stockfish reply', async ({
  page,
}) => {
  await page.goto('/play');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.getByLabel('Review my move before sending').uncheck();
  const held: Route[] = [];
  await page.route('**/engine/*.js', (route) => {
    held.push(route);
  });
  await move(page, 'b1c3');
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page
    .getByRole('listbox', { name: 'Game move history', exact: true })
    .selectOption({ label: 'Start' });
  await page
    .getByRole('button', { name: 'Play from here', exact: true })
    .click();
  for (const route of held) await route.abort().catch(() => {});
  await page.unroute('**/engine/*.js');
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText('P7/1PPPPPPP');
  await expect(page.getByTestId('fen')).not.toContainText('2N5');
});

test('small move list remains accessible in light theme on mobile and cannot resume a terminal position', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analysis');
  await page
    .getByRole('combobox', { name: 'Page theme', exact: true })
    .selectOption('light');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import format').selectOption('pgn');
  await page.getByLabel('Import text').fill('1. f3 e5 2. g4 Qh4# 0-1');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  const list = page.getByRole('listbox', {
    name: 'Selected move history',
    exact: true,
  });
  await list.selectOption({ label: '2... Qh4#' });
  await expect(
    page.getByRole('button', { name: 'Play from here', exact: true }),
  ).toBeDisabled();
  await list.selectOption({ label: '1... e5' });
  await expect(
    page.getByRole('button', { name: 'Play from here', exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/move-history-mobile.png',
    fullPage: true,
  });
});
