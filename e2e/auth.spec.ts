import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('register validates confirmation, creates a real account, restores the session and logs in again', async ({
  page,
}) => {
  const username = `Player_${Date.now().toString(36)}`;
  const password = 'my long test password';
  let registrations = 0;
  page.on('request', (request) => {
    if (
      request.url().endsWith('/api/community/register') &&
      request.method() === 'POST'
    ) {
      registrations++;
      expect(request.postDataJSON()).toEqual({ username, password });
    }
  });
  await page.goto('/login');
  await page.getByRole('link', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page
    .getByLabel('Confirm password', { exact: true })
    .fill('a different password');
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Passwords do not match',
  );
  await expect(
    page.getByLabel('Confirm password', { exact: true }),
  ).toBeFocused();
  expect(registrations).toBe(0);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page
    .getByRole('button', { name: 'Show password', exact: true })
    .click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
    'type',
    'text',
  );
  await expect(
    page.getByLabel('Confirm password', { exact: true }),
  ).toHaveAttribute('type', 'text');
  await page
    .getByRole('button', { name: 'Hide password', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  // Allow the API's 10-second deadline plus navigation when using remote storage.
  await expect(page).toHaveURL(/\/account$/, { timeout: 12000 });
  await expect(
    page.getByRole('heading', { name: `Signed in as ${username}` }),
  ).toBeVisible();
  expect(registrations).toBe(1);
  expect(
    (await page.context().cookies()).find((c) => c.name === 'cc_account')
      ?.httpOnly,
  ).toBe(true);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: `Signed in as ${username}` }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page
    .getByLabel('Password', { exact: true })
    .fill('wrong long password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Invalid username or password',
  );
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole('heading', { name: `Signed in as ${username}` }),
  ).toBeVisible();
});

test('login and registration are accessible in both themes and fit on mobile', async ({
  page,
}) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/login', '/register']) {
      await page.goto(route);
      await expect(page.getByLabel('Username', { exact: true })).toBeEnabled();
      await expect(
        page
          .getByRole('navigation', { name: 'Main navigation' })
          .getByRole('link', { name: 'Account', exact: true }),
      ).toHaveAttribute('aria-current', 'page');
      for (const theme of ['dark', 'light']) {
        await page
          .getByRole('combobox', { name: 'Page theme', exact: true })
          .selectOption(theme);
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual(
          [],
        );
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement)
            document.activeElement.blur();
          window.scrollTo(0, 0);
        });
        await page.screenshot({
          path: `.cache/qa/auth-${route.slice(1)}-${width}-${theme}.png`,
          fullPage: true,
        });
      }
    }
  }
});

test('failed authentication keeps the form usable and offers local play', async ({
  page,
}) => {
  await page.route('**/api/community/login', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        message: 'Too many attempts. Try again shortly.',
      }),
    }),
  );
  await page.goto('/login');
  await page.getByLabel('Username', { exact: true }).fill('Player_test');
  await page.getByLabel('Password', { exact: true }).fill('some long password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Too many attempts',
  );
  await expect(
    page.getByRole('button', { name: 'Log in', exact: true }),
  ).toBeEnabled();
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue(
    'Player_test',
  );
  await page
    .getByRole('link', { name: 'Local Stockfish play', exact: true })
    .click();
  await expect(page.getByLabel('Play a move')).toBeEnabled();
});
