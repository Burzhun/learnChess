import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}
test('opening names and gambit notes work offline from the selected branch with animation hidden', async ({
  page,
  context,
}) => {
  let aiCalls = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/ai')) aiCalls++;
  });
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Coach', exact: true }).click();
  const guide = page.getByRole('region', { name: 'Opening guide' });
  await expect(guide).toContainText('Play the first moves');
  await context.setOffline(true);
  await move(page, 'e2e4');
  await move(page, 'e7e5');
  await move(page, 'f2f4');
  await expect(
    guide.getByRole('heading', { name: "King's Gambit", exact: true }),
  ).toBeVisible();
  await expect(guide).toContainText('C30');
  await expect(guide).toContainText('offers the f4 pawn');
  await expect(guide).toContainText('1. e4 e5 2. f4');
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    guide.getByRole('heading', { name: "King's Pawn Game", exact: true }),
  ).toBeVisible();
  await move(page, 'g1f3');
  await expect(
    guide.getByRole('heading', { name: "King's Knight Opening", exact: true }),
  ).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(
    guide.getByRole('heading', { name: "King's Knight Opening", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
  expect(aiCalls).toBe(0);
});
test('practice starts with an opening guide, and animation can be opened, hidden and resets for a new game', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/play');
  await expect(page.getByTestId('opening-guide')).toContainText(
    'Play the first moves',
  );
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
  await page.getByLabel('Review my move before sending').check();
  await move(page, 'e2e4');
  await expect(page.getByTestId('opening-guide')).toContainText(
    "King's Pawn Game",
  );
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
  const fen = (await page.getByTestId('fen').textContent())!;
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(page.getByTestId('continuation-board')).toBeVisible({
    timeout: 20000,
  });
  await page
    .getByRole('button', { name: 'Hide board animation', exact: true })
    .click();
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
  await expect(page.getByTestId('fen')).toHaveText(fen);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/opening-guide-mobile.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(page.getByTestId('opening-guide')).toContainText(
    'Play the first moves',
  );
  await move(page, 'g1f3');
  await expect(
    page.getByRole('button', { name: 'Show board animation', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
});
