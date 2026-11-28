import { expect, test } from '@playwright/test';

const CSP =
  "default-src 'self'; connect-src 'self'; img-src 'self' blob: data:; worker-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

test('the shell ships the CSP, the title and the unofficial footer', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');

  await expect(page).toHaveTitle('DNI protegido');
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute('content', CSP);
  await expect(page.locator('footer')).toContainText(
    'Herramienta no oficial. No está vinculada a la Policía Nacional ni a la AEPD.',
  );
  await expect(page.locator('footer a')).toHaveText([
    'Por qué estos pasos',
    'Fuentes',
    'Código abierto',
  ]);
  await expect(
    page.getByRole('link', { name: 'Código abierto' }),
  ).toHaveAttribute('href', 'https://github.com/Endika/dni-protegido');
});

for (const width of [320, 390]) {
  test(`the header mark is visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/dni-protegido/');

    const mark = page.locator('header .brand-mark');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('aria-hidden', 'true');
    await expect(mark.locator('[fill="#d2402a"]')).toHaveCount(1);
    const box = await mark.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(28);
    expect(box?.width).toBeLessThanOrEqual(32);
  });
}

test('the favicon is the chosen icon', async ({ page, request }) => {
  await page.goto('/dni-protegido/');

  const href = await page.locator('link[rel=icon]').getAttribute('href');
  expect(href).toBe('favicon.svg');
  const response = await request.get('/dni-protegido/favicon.svg');
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toContain('#2e3f66');
  expect(body).toContain('#1d2a47');
});
