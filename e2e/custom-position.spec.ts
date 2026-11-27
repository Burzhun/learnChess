import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Chess, DEFAULT_POSITION } from '@chess-coach/chess-core';

test.use({ actionTimeout: 15000 });
const editor = (page: Page) =>
  page.getByRole('region', { name: 'Custom position', exact: true });
const board = (page: Page) =>
  editor(page).getByRole('group', {
    name: 'Position editor board',
    exact: true,
  });
async function place(page: Page, piece: string, square: string) {
  await editor(page)
    .getByRole('button', { name: `Place ${piece}`, exact: true })
    .click();
  await board(page)
    .getByRole('button', { name: new RegExp(`^${square},`) })
    .click();
}
async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}
async function open(page: Page) {
  await page
    .getByRole('button', { name: 'Custom position', exact: true })
    .click();
  await expect(editor(page)).toBeVisible();
}

test('setup protects kings, validates unsafe positions, adds pieces and starts/restarts a real Stockfish game', async ({
  page,
}) => {
  test.setTimeout(90000);
  let aiCalls = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/ai/')) aiCalls++;
  });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await open(page);
  await place(page, 'White queen', 'a3');
  await expect(editor(page).getByRole('status')).toContainText('32 pieces');
  await editor(page)
    .getByRole('button', { name: 'Clear pieces', exact: true })
    .click();
  await editor(page)
    .getByRole('button', { name: 'Erase piece', exact: true })
    .click();
  await board(page)
    .getByRole('button', { name: 'e1, White king', exact: true })
    .click();
  await expect(editor(page).getByRole('status')).toContainText(
    'Kings must stay',
  );
  await expect(
    board(page).getByRole('button', { name: 'e1, White king', exact: true }),
  ).toBeVisible();
  await place(page, 'Black king', 'e2');
  await expect(
    editor(page).getByRole('button', {
      name: 'Start this position',
      exact: true,
    }),
  ).toBeDisabled();
  await place(page, 'Black king', 'e8');
  await place(page, 'White pawn', 'a8');
  await expect(
    editor(page).getByRole('button', {
      name: 'Start this position',
      exact: true,
    }),
  ).toBeDisabled();
  await editor(page)
    .getByRole('button', { name: 'Erase piece', exact: true })
    .click();
  await board(page)
    .getByRole('button', { name: 'a8, White pawn', exact: true })
    .click();
  await place(page, 'White queen', 'a2');
  await place(page, 'White queen', 'b2');
  await place(page, 'Black knight', 'h7');
  await editor(page)
    .getByRole('button', { name: 'Move pieces', exact: true })
    .click();
  await board(page)
    .getByRole('button', { name: 'h7, Black knight', exact: true })
    .dragTo(
      board(page).getByRole('button', { name: 'd6, empty', exact: true }),
    );
  const knight = board(page).getByRole('button', {
    name: 'd6, Black knight',
    exact: true,
  });
  await expect(knight).toBeVisible();
  await knight.focus();
  await knight.press('ArrowLeft');
  await expect(
    board(page).getByRole('button', { name: 'c6, empty', exact: true }),
  ).toBeFocused();
  await editor(page)
    .getByLabel('Difficulty', { exact: true })
    .selectOption('club');
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: '.cache/qa/custom-position-desktop.png',
    fullPage: true,
  });
  await editor(page)
    .getByRole('button', { name: 'Start this position', exact: true })
    .click();
  const root = '4k3/8/3n4/8/8/8/QQ6/4K3 w - - 0 1';
  await expect(page.getByTestId('fen')).toHaveText(root);
  await expect(
    page.getByRole('combobox', { name: 'Coaching level', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: 'Difficulty', exact: true }),
  ).toHaveValue('club');
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const after = new Chess((await page.getByTestId('fen').textContent())!);
  expect(after.get('a3')).toMatchObject({ type: 'q', color: 'w' });
  expect(after.turn()).toBe('w');
  await page.getByRole('button', { name: 'Revert move', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(root);
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(root);
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(root);
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(1);
  await expect(
    page.getByRole('combobox', { name: 'Difficulty', exact: true }),
  ).toHaveValue('club');
  await page
    .getByRole('button', { name: 'Standard game', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toHaveText(DEFAULT_POSITION);
  expect(aiCalls).toBe(0);
});

test('cancel preserves the live game and a custom White-to-move setup lets Stockfish open for a Black player', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/play');
  await move(page, 'g1f3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const original = (await page.getByTestId('fen').textContent())!;
  await open(page);
  await editor(page)
    .getByRole('button', { name: 'Clear pieces', exact: true })
    .click();
  await editor(page)
    .getByRole('button', { name: 'Cancel setup', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toHaveText(original);
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(3);
  await open(page);
  await editor(page)
    .getByRole('button', { name: 'Clear pieces', exact: true })
    .click();
  await place(page, 'White rook', 'a2');
  await editor(page)
    .getByLabel('Your side', { exact: true })
    .selectOption('black');
  await editor(page)
    .getByLabel('Side to move', { exact: true })
    .selectOption('w');
  await editor(page)
    .getByRole('button', { name: 'Start this position', exact: true })
    .click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const game = new Chess((await page.getByTestId('fen').textContent())!);
  expect(game.turn()).toBe('b');
  expect(game.board().flat().filter(Boolean)).toHaveLength(3);
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(2);
  const legal = game
    .moves({ verbose: true })
    .find((candidate) => !candidate.captured)!;
  await move(page, legal.from + legal.to);
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(4);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(2);
  await expect(
    page.getByRole('combobox', { name: 'Your side', exact: true }),
  ).toHaveValue('black');
  expect(
    new Chess((await page.getByTestId('fen').textContent())!)
      .board()
      .flat()
      .filter(Boolean),
  ).toHaveLength(3);
});

test('starting a custom setup cancels an outstanding old opponent search without applying its move', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/play');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  const held: Route[] = [];
  await page.route('**/engine/*.js', (route) => {
    held.push(route);
  });
  await move(page, 'e2e4');
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await open(page);
  await editor(page)
    .getByRole('button', { name: 'Clear pieces', exact: true })
    .click();
  await place(page, 'White rook', 'a2');
  await editor(page)
    .getByLabel('Side to move', { exact: true })
    .selectOption('w');
  await editor(page)
    .getByRole('button', { name: 'Start this position', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toHaveText(
    '4k3/8/8/8/8/8/R7/4K3 w - - 0 1',
  );
  for (const route of held) await route.abort().catch(() => {});
  await page.unroute('**/engine/*.js');
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const game = new Chess((await page.getByTestId('fen').textContent())!);
  expect(game.get('a3')).toMatchObject({ type: 'r', color: 'w' });
  expect(
    game
      .board()
      .flat()
      .some((piece) => piece?.type === 'p'),
  ).toBe(false);
});

test('mobile setup supports both themes, permanent kings and terminal games without an engine failure', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  await open(page);
  await editor(page)
    .getByRole('button', { name: 'Clear pieces', exact: true })
    .click();
  for (const theme of ['dark', 'light']) {
    await page.getByLabel('Page theme', { exact: true }).selectOption(theme);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
  await place(page, 'White king', 'g1');
  await expect(
    board(page).getByRole('button', { name: 'e1, empty', exact: true }),
  ).toBeVisible();
  await expect(
    board(page).getByRole('button', { name: 'g1, White king', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: '.cache/qa/custom-position-mobile.png',
    fullPage: true,
  });
  await editor(page)
    .getByRole('button', { name: 'Start this position', exact: true })
    .click();
  await expect(page.getByTestId('game-status')).toContainText('Game finished');
  await expect(page.getByLabel('Play a move')).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Retry opponent', exact: true }),
  ).toHaveCount(0);
});
