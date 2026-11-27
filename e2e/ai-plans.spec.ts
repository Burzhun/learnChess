import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Chess, playUci, type Color } from '@chess-coach/chess-core';

const markers = (page: Page) =>
  page
    .getByTestId('chessboard')
    .locator('marker[id^="study-board-arrowhead-"]');
async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}
async function verifyPlans(page: Page, aiColor: Color) {
  const panel = page.getByRole('region', { name: 'AI plans', exact: true });
  const rows = panel.getByRole('listitem');
  await expect.poll(() => rows.count(), { timeout: 25000 }).toBeGreaterThan(0);
  const count = await rows.count();
  expect(count).toBeLessThanOrEqual(3);
  await expect(markers(page)).toHaveCount(count);
  const fen = (await page.getByTestId('fen').textContent())!;
  for (const row of await rows.all()) {
    const game = new Chess(fen);
    const human = playUci(game, (await row.getAttribute('data-player-uci'))!);
    const ai = playUci(game, (await row.getAttribute('data-ai-uci'))!);
    expect(ai.color).toBe(aiColor);
    expect(human.color).not.toBe(aiColor);
    expect(new Chess(fen).get(ai.from)?.color).toBe(aiColor);
    await expect(row).toContainText('If you play ' + human.san);
    await expect(row).toContainText('AI may play ' + ai.san);
    await expect(
      page
        .getByTestId('chessboard')
        .locator('marker[id$="-' + ai.from + '-' + ai.to + '"]'),
    ).toHaveCount(1);
  }
  return rows;
}

test('optional main-board arrows show legal future AI replies and clear on preview, history, revert and reset', async ({
  page,
}) => {
  test.setTimeout(90000);
  let aiCalls = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/ai/explain')) aiCalls++;
  });
  await page.addInitScript(() => {
    const state = window as typeof window & { aiPlanWorkers: number };
    state.aiPlanWorkers = 0;
    window.Worker = new Proxy(window.Worker, {
      construct(target, args) {
        state.aiPlanWorkers++;
        return Reflect.construct(target, args);
      },
    });
  });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'Show AI plans', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(markers(page)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Show AI plans', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'AI plans', exact: true }),
  ).toContainText('Plans appear after Stockfish moves');
  await page.getByLabel('Review my move before sending').uncheck();
  await move(page, 'e2e4');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const rows = await verifyPlans(page, 'b');
  const firstMove = (await rows.first().getAttribute('data-player-uci'))!;
  const fen = (await page.getByTestId('fen').textContent())!;
  const workers = await page.evaluate(
    () => (window as typeof window & { aiPlanWorkers: number }).aiPlanWorkers,
  );
  await page
    .getByRole('button', { name: 'Hide AI plans', exact: true })
    .click();
  await expect(markers(page)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Show AI plans', exact: true })
    .click();
  await verifyPlans(page, 'b');
  expect(
    await page.evaluate(
      () => (window as typeof window & { aiPlanWorkers: number }).aiPlanWorkers,
    ),
  ).toBe(workers);
  await expect(page.getByTestId('fen')).toHaveText(fen);
  await page
    .getByRole('listbox', { name: 'Game move history', exact: true })
    .selectOption({ label: 'Start' });
  await expect(markers(page)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Return to live position', exact: true })
    .click();
  await verifyPlans(page, 'b');
  await page.getByLabel('Review my move before sending').check();
  await move(page, firstMove);
  await expect(markers(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel move', exact: true }).click();
  await verifyPlans(page, 'b');
  await page.getByRole('button', { name: 'Revert move', exact: true }).click();
  await expect(markers(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(markers(page)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Hide AI plans', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Hide AI plans', exact: true }),
  ).toBeVisible();
  expect(aiCalls).toBe(0);
  await page.goto('/analysis');
  await expect(
    page.getByRole('button', { name: 'Hide AI plans', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Show AI plans', exact: true }),
  ).toHaveCount(0);
});

test('White AI arrows work on a Black-oriented mobile board and support analysis-off/unavailable states', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page
    .getByRole('button', { name: 'Show AI plans', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'Your side', exact: true })
    .selectOption('black');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await verifyPlans(page, 'w');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  for (const theme of ['dark', 'light']) {
    await page
      .getByRole('combobox', { name: 'Page theme', exact: true })
      .selectOption(theme);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: '.cache/qa/ai-plans-mobile.png',
    fullPage: true,
  });
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await expect(markers(page)).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'AI plans', exact: true }),
  ).toContainText('Analysis is off');
  await page
    .getByRole('button', { name: 'Enable analysis', exact: true })
    .click();
  await verifyPlans(page, 'w');
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.route('**/engine/*.js', (route) => route.abort());
  await page
    .getByRole('combobox', { name: 'Search mode', exact: true })
    .selectOption('depth');
  await page
    .getByRole('button', { name: 'Turn engine on', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'AI plans', exact: true }),
  ).toContainText('AI plans are unavailable', { timeout: 25000 });
  await expect(markers(page)).toHaveCount(0);
  await expect(page.getByLabel('Play a move')).toBeEnabled();
});

test('AI arrows are discoverable above the board and appear after a guided confirmed move', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 768 });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  const toggle = page.getByRole('button', {
    name: 'Show AI plans',
    exact: true,
  });
  await expect(toggle).toBeInViewport();
  const box = (await toggle.boundingBox())!;
  const board = (await page.getByTestId('chessboard').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(board.y);
  await expect(
    page.getByRole('status', { name: 'AI arrow status' }),
  ).toHaveText('AI move arrows are off');
  await page.getByLabel('Review my move before sending').check();
  await move(page, 'e2e4');
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  // Enabling after the AI has already moved must show that live position's arrows.
  await toggle.click();
  const rows = await verifyPlans(page, 'b');
  await expect(
    page.getByRole('status', { name: 'AI arrow status' }),
  ).toContainText(`${await rows.count()} possible AI`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: '.cache/qa/ai-plans-visible-desktop.png',
    fullPage: true,
  });
});
