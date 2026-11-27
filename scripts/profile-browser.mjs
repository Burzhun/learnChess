import { chromium } from '@playwright/test';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const start = performance.now();
await page.goto(process.env.PROFILE_URL ?? 'http://127.0.0.1:3000/analysis');
await page.getByLabel('Play a move').fill('e2e4');
await page.getByRole('button', { name: 'Play', exact: true }).click();
await page.getByRole('tab', { name: 'Engine', exact: true }).click();
await page.getByTestId('engine-result').waitFor({ timeout: 20000 });
const firstAnalysisMs = Math.round(performance.now() - start);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await cdp.send('HeapProfiler.collectGarbage');
const before = await cdp.send('Performance.getMetrics');
for (let i = 0; i < 20; i++) {
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Forward', exact: true }).click();
}
await page.getByTestId('engine-result').waitFor({ timeout: 20000 });
await cdp.send('HeapProfiler.collectGarbage');
const after = await cdp.send('Performance.getMetrics');
await page.getByRole('tab', { name: 'Coach', exact: true }).click();
await mkdir('.cache/qa', { recursive: true });
await page.screenshot({ path: '.cache/qa/desktop.png', fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: '.cache/qa/mobile.png', fullPage: true });
const select = (metrics) =>
  Object.fromEntries(
    metrics.metrics
      .filter((m) =>
        ['JSHeapUsedSize', 'Nodes', 'Documents', 'TaskDuration'].includes(
          m.name,
        ),
      )
      .map((m) => [m.name, m.value]),
  );
const report = {
  firstAnalysisMs,
  navigationCycles: 20,
  before: select(before),
  after: select(after),
  activeWorkers: page.workers().length,
  errors,
};
await writeFile('.cache/qa/profile.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
await browser.close();
