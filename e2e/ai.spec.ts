import { expect, test } from '@playwright/test';
test('AI is explicit-click only and successful text is safely rendered', async ({
  page,
}) => {
  let requests = 0;
  await page.route('**/api/ai/explain-move', async (route) => {
    requests++;
    await route.fulfill({
      json: {
        source: 'llm',
        cached: requests > 1,
        explanation: {
          summary: '<script>untrusted text</script>',
          why: 'Development is general coaching.',
          opponentPlan: '',
          betterMoveExplanation: '',
          referencedLineUci: ['g1f3'],
          caveat: 'AI-generated.',
        },
      },
    });
  });
  await page.goto('/analysis');
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('local-coach')).toBeVisible();
  expect(requests).toBe(0);
  await page
    .getByRole('button', { name: 'Explain in more detail', exact: true })
    .click();
  await expect(page.getByTestId('ai-result')).toContainText(
    '<script>untrusted text</script>',
  );
  expect(requests).toBe(1);
  await expect(page.locator('.ai-explanation script')).toHaveCount(0);
});
test('AI 429 and 503 leave deterministic coaching available', async ({
  page,
}) => {
  let status = 429;
  await page.route('**/api/ai/explain-move', (route) =>
    route.fulfill({ status, json: { message: 'unavailable' } }),
  );
  await page.goto('/analysis');
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page
    .getByRole('button', { name: 'Explain in more detail', exact: true })
    .click();
  await expect(
    page.getByText(
      'AI rate limit or daily allowance reached. Local coaching is still available.',
    ),
  ).toBeVisible();
  status = 503;
  await page
    .getByRole('button', { name: 'Explain in more detail', exact: true })
    .click();
  await expect(
    page.getByText(
      'AI unavailable or budget exhausted. Local coaching is still available.',
    ),
  ).toBeVisible();
  await expect(page.getByTestId('local-coach')).toContainText('knight leaves');
});
