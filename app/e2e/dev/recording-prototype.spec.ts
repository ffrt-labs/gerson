import { expect, test, type Page } from '@playwright/test';

// /dev/recording (#127), a throwaway page. The self-test records the click
// itself, 25 ms late, so the whole chain has a known right answer.

// Chromium's fake input beeps on its own, unrelated to the click.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

/** The cell under `column` in the given results row. */
async function cell(page: Page, row: number, column: string): Promise<string> {
  const table = page.getByTestId('results');
  const headers = await table.locator('th').allTextContents();
  return (await table.locator('tbody tr').nth(row).locator('td').allTextContents())[headers.indexOf(column)];
}

async function record(page: Page, runs: number) {
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByTestId('results').locator('tbody tr')).toHaveCount(runs, { timeout: 25_000 });
}

test('the self-test measures its known 25 ms delay at both Tempos', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/dev/recording');
  await page.getByRole('button', { name: /self-test/ }).click();
  await expect(page.getByTestId('input')).toContainText('Self-test');
  await page.getByLabel('Clicks').selectOption('8');

  await record(page, 1);
  await page.getByLabel('Tempo').selectOption('0.5');
  await record(page, 2);
  await page.getByLabel('Click plays').selectOption('stretcher');
  await record(page, 3);

  for (const row of [0, 1, 2]) {
    expect(await cell(page, row, 'Hits')).toBe('8/8');
    // The stretcher softens the click, so its attack is less exact.
    const tolerance = row === 2 ? 4 : 1;
    expect(Math.abs(Number(await cell(page, row, 'Left over')) - 25)).toBeLessThan(tolerance);
  }
});

test('records an input with voice processing off and plays it back', async ({ page }) => {
  await page.goto('/dev/recording');
  await page.getByRole('button', { name: 'Allow input' }).click();
  await expect(page.getByLabel('Input:')).toBeVisible();
  await expect(page.getByLabel('Input:').locator('option')).not.toHaveCount(1);

  const settings = JSON.parse((await page.getByTestId('settings').textContent()) ?? '{}');
  expect(settings).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });

  await page.getByLabel('Clicks').selectOption('8');
  await record(page, 1);
  await page.getByRole('button', { name: '2x', exact: true }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
