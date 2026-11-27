import { test, expect } from '@playwright/test';
import { Chess } from '@chess-coach/chess-core';
import AxeBuilder from '@axe-core/playwright';
test('matching levels reuse the coached reply, align the smaller board and save colors', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.getByLabel('Review my move before sending').check();
  const coach = page.getByRole('combobox', {
    name: 'Coaching level',
    exact: true,
  });
  const ai = page.getByRole('combobox', { name: 'Difficulty', exact: true });
  await expect(coach).toHaveCount(0);
  await expect(ai).toHaveValue('beginner');
  await page
    .getByRole('combobox', { name: 'Board colors', exact: true })
    .selectOption('brown');
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const reply = page.getByTestId('coach-reply');
  await expect(reply).toBeVisible({ timeout: 25000 });
  const uci = (await reply.getAttribute('data-uci'))!;
  const candidate = (await page.getByTestId('fen').textContent())!;
  const expected = new Chess(candidate);
  expected.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {}),
  });
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  const animation = page.getByTestId('continuation-board');
  await expect(animation).toBeVisible({ timeout: 20000 });
  const mainBox = (await page.getByTestId('chessboard').boundingBox())!;
  const animationBox = (await animation.boundingBox())!;
  expect(Math.abs(mainBox.y - animationBox.y)).toBeLessThan(3);
  expect(animationBox.x).toBeGreaterThanOrEqual(mainBox.x + mainBox.width);
  expect(animationBox.width).toBeLessThan(mainBox.width);
  const mainLight = page.locator('#study-board-square-a8');
  const animatedLight = animation.locator('[id$="-square-a8"]');
  await expect(mainLight).toHaveCSS('background-color', 'rgb(240, 217, 181)');
  await expect(animatedLight).toHaveCSS(
    'background-color',
    'rgb(240, 217, 181)',
  );
  await page.screenshot({
    path: '.cache/qa/matching-levels-desktop.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(expected.fen(), {
    timeout: 20000,
  });
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Board colors', exact: true }),
  ).toHaveValue('brown');
  await expect(coach).toHaveCount(0);
  await expect(page.locator('#study-board-square-a8')).toHaveCSS(
    'background-color',
    'rgb(240, 217, 181)',
  );
});
test('study animation is raised and board themes remain usable on mobile', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/analysis');
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(page.getByTestId('continuation-board')).toBeVisible({
    timeout: 20000,
  });
  await expect(
    page
      .getByRole('region', { name: 'Variation tree' })
      .locator('.react-flow__node.selected'),
  ).toContainText(/1\. Nf3 [+-]\d/, { timeout: 20000 });
  const main = (await page.getByTestId('chessboard').boundingBox())!;
  const side = (await page.getByTestId('continuation-board').boundingBox())!;
  expect(Math.abs(main.y - side.y)).toBeLessThan(3);
  expect(side.width).toBeLessThan(main.width);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole('combobox', { name: 'Board colors', exact: true })
    .selectOption('blue');
  const coachPanel = await page
    .getByRole('region', { name: 'Engine', exact: true })
    .boundingBox();
  const treePanel = await page
    .getByRole('region', { name: 'Variation tree', exact: true })
    .boundingBox();
  expect(coachPanel!.y).toBeLessThan(treePanel!.y);
  expect(
    (await page.getByTestId('chessboard').boundingBox())!.width,
  ).toBeLessThanOrEqual(390);
  expect(
    (await page.getByTestId('continuation-board').boundingBox())!.width,
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/board-colors-mobile.png',
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'Close animation', exact: true })
    .click();
  await expect(page.getByTestId('continuation-board')).toHaveCount(0);
});
test('all four matched presets play the same first reply shown by coaching', async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto('/play');
  for (const level of ['beginner', 'club', 'strong', 'expert']) {
    await page
      .getByRole('combobox', { name: 'Difficulty', exact: true })
      .selectOption(level);
    await page.getByLabel('Review my move before sending').check();
    await expect(
      page.getByRole('combobox', { name: 'Coaching level', exact: true }),
    ).toHaveCount(0);
    await page.getByLabel('Play a move').fill('d2d4');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    const advice = page.getByTestId('coach-reply');
    await expect(advice).toBeVisible({ timeout: 25000 });
    await expect(advice).toContainText(
      `${level[0]!.toUpperCase()}${level.slice(1)} reply:`,
    );
    const uci = (await advice.getAttribute('data-uci'))!;
    const expected = new Chess((await page.getByTestId('fen').textContent())!);
    expected.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci[4] ? { promotion: uci[4] } : {}),
    });
    await page
      .getByRole('button', { name: 'Confirm move', exact: true })
      .click();
    await expect(page.getByTestId('fen')).toHaveText(expected.fen(), {
      timeout: 20000,
    });
  }
});
