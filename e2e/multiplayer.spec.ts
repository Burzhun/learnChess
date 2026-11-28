import {
  test,
  expect as baseExpect,
  type Page,
  type BrowserContext,
  type WebSocketRoute,
} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// Online transitions include a remote PostgreSQL round trip and an 8s socket cap.
const expect = baseExpect.configure({ timeout: 15000 });
test.use({ actionTimeout: 15000 });

async function routeDirectSocketToOtherApi(context: BrowserContext) {
  const routes = new Set<WebSocketRoute>();
  let offline = false;
  const origin = process.env.E2E_SECOND_SOCKET_ORIGIN;
  if (origin) {
    const target = new URL(origin);
    target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:';
    await context.routeWebSocket('**/socket.io**', (route) => {
      if (offline) {
        void route.close();
        return;
      }
      routes.add(route);
      const upstream = new URL(route.url());
      upstream.protocol = target.protocol;
      upstream.host = target.host;
      route.connectToServer(upstream.href);
    });
  }
  return {
    async setOffline(value: boolean) {
      offline = value;
      if (value) {
        await Promise.allSettled([...routes].map((route) => route.close()));
        routes.clear();
      }
    },
  };
}

async function register(page: Page, name: string) {
  await page.goto('/register');
  await expect(page.getByLabel('Username', { exact: true })).toBeEnabled();
  await page.getByLabel('Username', { exact: true }).fill(name);
  await page
    .getByLabel('Password', { exact: true })
    .fill('a long browser password');
  await page
    .getByLabel('Confirm password', { exact: true })
    .fill('a long browser password');
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole('heading', { name: `Signed in as ${name}` }),
  ).toBeVisible();
  await page.goto('/friends');
  await expect(page.getByTestId('online-status')).toContainText('Connected');
}
async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}
async function befriend(host: Page, friend: Page, username: string) {
  await host.getByLabel('Player username', { exact: true }).fill(username);
  await host.getByRole('button', { name: 'Send friend request' }).click();
  await friend
    .getByRole('button', { name: 'Accept friend', exact: true })
    .click();
}
async function openGames(host: Page, friend: Page) {
  await host
    .getByRole('button', { name: 'Invite to game', exact: true })
    .click();
  await friend
    .getByRole('button', { name: 'Accept game', exact: true })
    .click();
  for (const player of [host, friend])
    await player
      .getByRole('button', { name: 'Open game', exact: true })
      .click();
}

test('friend games send moves immediately, synchronize clocks, keep allowed helpers, reconnect and offer rematches', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150000);
  const friendOrigin =
    baseURL === 'http://127.0.0.1:3200' ? 'http://127.0.0.1:3100' : baseURL;
  const second = await browser.newContext({
    baseURL: friendOrigin,
    serviceWorkers: 'block',
  });
  const opponent = await second.newPage();
  const secondSocketRouting = await routeDirectSocketToOtherApi(second);
  const socketUrls: string[] = [];
  let failReconnectTicket = false;
  await opponent.route('**/api/community/socket-ticket', async (route) => {
    if (failReconnectTicket) {
      failReconnectTicket = false;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Temporary authentication outage' }),
      });
    } else await route.continue();
  });
  page.on('websocket', (socket) => socketUrls.push(socket.url()));
  const suffix = Date.now().toString(36);
  const white = `White_${suffix}`,
    black = `Black_${suffix}`;
  let aiCalls = 0;
  for (const player of [page, opponent])
    player.on('request', (request) => {
      if (request.url().includes('/api/ai/explain')) aiCalls++;
    });
  try {
    await register(page, white);
    await register(opponent, black);
    expect(
      (await page.context().cookies()).find(
        (cookie) => cookie.name === 'cc_account',
      )?.httpOnly,
    ).toBe(true);
    await befriend(page, opponent, black);
    await page
      .getByLabel('Time control', { exact: true })
      .selectOption('180:2');
    await openGames(page, opponent);
    if (process.env.E2E_SOCKET_ORIGIN) {
      const expected = new URL(process.env.E2E_SOCKET_ORIGIN);
      expected.protocol = expected.protocol === 'https:' ? 'wss:' : 'ws:';
      await expect.poll(() => socketUrls.length).toBeGreaterThan(0);
      expect(
        socketUrls.every((url) => new URL(url).origin === expected.origin),
      ).toBe(true);
      expect(
        await page.context().cookies(process.env.E2E_SOCKET_ORIGIN),
      ).toEqual([]);
    }
    await expect(page.getByTestId('white-clock')).toBeVisible();
    await expect(opponent.getByTestId('black-clock')).toHaveText('3:00');
    for (const player of [page, opponent]) {
      await expect(
        player.getByLabel('Review my move before sending'),
      ).toHaveCount(0);
      for (const name of [
        'Confirm move',
        'Cancel move',
        'Show AI plans',
        'Revert move',
        'Restart',
      ])
        await expect(
          player.getByRole('button', { name, exact: true }),
        ).toHaveCount(0);
    }
    await move(page, 'e2e4');
    await expect(opponent.getByTestId('fen')).toContainText('4P3');
    await page
      .getByRole('button', { name: 'Show board animation', exact: true })
      .click();
    await expect(page.getByTestId('continuation-board')).toBeVisible({
      timeout: 20000,
    });
    const afterWhite = (await opponent.getByTestId('fen').textContent())!;
    await page
      .getByRole('button', { name: /Show continuation step 2:/ })
      .click();
    await expect(opponent.getByTestId('fen')).toHaveText(afterWhite);
    await move(opponent, 'e7e5');
    await expect(page.getByTestId('fen')).toContainText('4p3');
    const liveFen = (await page.getByTestId('fen').textContent())!;
    await page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .selectOption({ label: 'Start' });
    await expect(page.getByLabel('Play a move')).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Play from here', exact: true }),
    ).toHaveCount(0);
    await expect(opponent.getByTestId('fen')).toHaveText(liveFen);
    await page
      .getByRole('button', { name: 'Return to live position', exact: true })
      .click();
    await expect(page.getByTestId('fen')).toHaveText(liveFen);
    for (const player of [page, opponent]) {
      await player.getByRole('tab', { name: 'Engine', exact: true }).click();
      await expect(player.getByTestId('engine-result')).toBeVisible({
        timeout: 25000,
      });
      await expect(player.getByTestId('engine-result')).toHaveAttribute(
        'data-fen',
        (await player.getByTestId('fen').textContent())!,
      );
    }
    const whiteTime = Number(
      await page.getByTestId('white-clock').getAttribute('data-remaining-ms'),
    );
    const otherWhiteTime = Number(
      await opponent
        .getByTestId('white-clock')
        .getAttribute('data-remaining-ms'),
    );
    expect(Math.abs(whiteTime - otherWhiteTime)).toBeLessThan(2000);
    await second.setOffline(true);
    await secondSocketRouting.setOffline(true);
    await expect(opponent.getByTestId('online-status')).toContainText(
      'Disconnected',
    );
    await move(page, 'g1f3');
    await expect(page.getByTestId('fen')).toContainText('5N2');
    await secondSocketRouting.setOffline(false);
    failReconnectTicket = true;
    await second.setOffline(false);
    await expect(opponent.getByTestId('online-status')).toContainText(
      'Connected',
      { timeout: 20000 },
    );
    await expect(opponent.getByTestId('fen')).toHaveText(
      (await page.getByTestId('fen').textContent())!,
    );
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: '.cache/qa/friend-clocks-desktop.png',
      fullPage: true,
    });
    await opponent
      .getByRole('button', { name: 'Resign game', exact: true })
      .click();
    await expect(page.getByTestId('game-status')).toContainText('1-0');
    await page
      .getByRole('button', { name: 'Offer rematch', exact: true })
      .click();
    await opponent
      .getByRole('button', { name: 'Decline rematch', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Offer rematch', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Offer rematch', exact: true })
      .click();
    await opponent
      .getByRole('button', { name: 'Accept rematch', exact: true })
      .click();
    for (const player of [page, opponent]) {
      await player
        .getByRole('button', { name: 'Open rematch', exact: true })
        .click();
      await expect(player.getByTestId('fen')).toContainText(' w KQkq - 0 1');
      await expect(player.getByTestId('black-clock')).toHaveText('3:00');
    }
    await expect(
      page
        .locator('.player-clock')
        .filter({ has: page.getByTestId('white-clock') }),
    ).toContainText(black);
    const logout = await page.context().newPage();
    await logout.goto('/account');
    await logout.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(logout).toHaveURL(/\/login$/);
    await expect(page.getByTestId('online-status')).toContainText(
      'Disconnected',
    );
    await logout.getByLabel('Username', { exact: true }).fill(white);
    await logout
      .getByLabel('Password', { exact: true })
      .fill('a long browser password');
    await logout.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
      logout.getByRole('heading', { name: `Signed in as ${white}` }),
    ).toBeVisible();
    await logout.close();
    expect(aiCalls).toBe(0);
  } finally {
    await second.close();
  }
});

test('host chooses independent helpers and custom clocks; disabled player loads no engine and still plays immediately', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const otherContext = await browser.newContext({
    baseURL:
      baseURL === 'http://127.0.0.1:3200' ? 'http://127.0.0.1:3100' : baseURL,
    serviceWorkers: 'block',
  });
  const other = await otherContext.newPage();
  await routeDirectSocketToOtherApi(otherContext);
  const suffix = Date.now().toString(36);
  let helperRequests = 0;
  page.on('request', (request) => {
    if (
      request.url().includes('/engine/') ||
      request.url().includes('/api/ai/')
    )
      helperRequests++;
  });
  try {
    await register(page, `Host_${suffix}`);
    await register(other, `Guest_${suffix}`);
    await befriend(page, other, `Guest_${suffix}`);
    await page.getByLabel('My color when inviting').selectOption('black');
    await page
      .getByLabel('Time control', { exact: true })
      .selectOption('custom');
    await page
      .getByRole('slider', { name: 'Minutes per player', exact: true })
      .press('Home');
    const increment = page.getByRole('slider', {
      name: 'Increment in seconds',
      exact: true,
    });
    await increment.press('Home');
    await increment.press('ArrowRight');
    await increment.press('ArrowRight');
    await page.getByLabel('Your AI helpers', { exact: true }).uncheck();
    await page
      .getByRole('button', { name: 'Invite to game', exact: true })
      .click();
    const invitations = other
      .getByRole('heading', { name: 'Game invitations', exact: true })
      .locator('..');
    await expect(invitations).toContainText('1 + 2');
    await expect(invitations).toContainText('White helpers: on');
    await expect(invitations).toContainText('Black helpers: off');
    await other
      .getByRole('button', { name: 'Accept game', exact: true })
      .click();
    for (const player of [page, other])
      await player
        .getByRole('button', { name: 'Open game', exact: true })
        .click();
    await expect(
      page.getByRole('region', { name: 'Game assistance', exact: true }),
    ).toContainText('Helpers off');
    await expect(
      page.getByRole('tab', { name: 'Engine', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByLabel('Coaching level', { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Show position weaknesses' }),
    ).toHaveCount(0);
    await other.getByRole('tab', { name: 'Engine', exact: true }).click();
    await expect(other.getByTestId('engine-result')).toBeVisible({
      timeout: 25000,
    });
    await move(other, 'e2e4');
    await expect(page.getByLabel('Play a move')).toBeEnabled();
    await move(page, 'e7e5');
    await expect(other.getByTestId('fen')).toContainText('4p3');
    await expect(
      page.getByRole('button', { name: 'Show board animation', exact: true }),
    ).toHaveCount(0);
    expect(helperRequests).toBe(0);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['dark', 'light']) {
      await page.getByLabel('Page theme', { exact: true }).selectOption(theme);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
    }
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: '.cache/qa/friend-clocks-mobile.png',
      fullPage: true,
    });
    await page
      .getByRole('button', { name: 'Resign game', exact: true })
      .click();
    await expect(other.getByTestId('game-status')).toContainText('1-0');
    const stopped = await page
      .getByTestId('white-clock')
      .getAttribute('data-remaining-ms');
    await page.waitForTimeout(350);
    await expect(page.getByTestId('white-clock')).toHaveAttribute(
      'data-remaining-ms',
      stopped!,
    );
    await page
      .getByRole('button', { name: 'Offer rematch', exact: true })
      .click();
    await other
      .getByRole('button', { name: 'Accept rematch', exact: true })
      .click();
    for (const player of [page, other])
      await player
        .getByRole('button', { name: 'Open rematch', exact: true })
        .click();
    await expect(
      page.getByRole('region', { name: 'Game assistance', exact: true }),
    ).toContainText('Helpers off');
    await expect(
      page
        .locator('.player-clock')
        .filter({ has: page.getByTestId('white-clock') }),
    ).toContainText(`Host_${suffix}`);
    expect(helperRequests).toBe(0);
  } finally {
    await otherContext.close();
  }
});
