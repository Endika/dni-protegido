import { expect, test } from '@playwright/test';

/** 48 px touch targets; layout can land a hair under on sub-pixel boundaries. */
const TARGET = 47.5;

test('home shows the promise, two actions, the airplane line and the footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/dni-protegido/');

  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Protege la copia de tu DNI antes de enviarla',
  );
  await expect(page.getByRole('button', { name: 'Hacer foto' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Elegir de la galería' }),
  ).toBeVisible();
  await expect(
    page.getByText('Tu foto no sale del móvil — compruébalo en modo avión'),
  ).toBeVisible();
  await expect(page.locator('footer')).toContainText(
    'Herramienta no oficial. No está vinculada a la Policía Nacional ni a la AEPD.',
  );

  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  const gallery = await page
    .getByRole('button', { name: 'Elegir de la galería' })
    .boundingBox();
  expect(gallery!.y + gallery!.height).toBeLessThanOrEqual(640);

  const heights = await page
    .locator('button, select, footer a')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(TARGET);
});

test('home fits a 390x844 viewport without vertical scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dni-protegido/');
  const scroll = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(scroll).toBeLessThanOrEqual(0);
});

test('the language picker switches the copy and persists only lang', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByLabel('Idioma').selectOption('gl');

  await expect(page.locator('html')).toHaveAttribute('lang', 'gl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Protexe a copia do teu DNI antes de enviala',
  );
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toEqual(['lang']);
});

test('the actions lead to the capture step', async ({ page }) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Hacer foto' }).click();
  await expect(page.getByText('Paso 1 de 4')).toBeVisible();
});
