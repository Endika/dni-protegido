import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Download, type Page } from '@playwright/test';
import sharp from 'sharp';
import { addOtherFace, skipReading } from '../support/steps';
import { makeCard } from '../support/synth';

const dir = mkdtempSync(join(tmpdir(), 'dni-check-'));
const SHOTS = process.env['DNI_SHOTS'];

test.setTimeout(240_000);

async function jpegOf(seed: number) {
  const r = makeCard(seed);
  return sharp(Buffer.from(r.data), {
    raw: { width: r.w, height: r.h, channels: 4 },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
}

async function cardPath(seed: number) {
  const path = join(dir, `card-${seed}.jpg`);
  writeFileSync(path, await jpegOf(seed));
  return path;
}

/** Waits for the reading; when it cannot tell the faces apart, confirms them as they are, like a person would. */
async function settleFaces(page: Page) {
  const go = page.getByRole('button', { name: /^Continuar/ });
  const ask = page.getByRole('button', { name: 'Sí, están bien' });
  await expect(async () => {
    expect((await go.isEnabled()) || (await ask.isVisible())).toBe(true);
  }).toPass({ timeout: 120_000 });
  if (await ask.isVisible()) await ask.click();
  await expect(go).toBeEnabled();
}

async function protectOne(page: Page) {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  for (const [i, seed] of [31, 32].entries()) {
    if (i > 0) await addOtherFace(page);
    await page
      .locator('input.file-input:not([capture])')
      .setInputFiles(await cardPath(seed));
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  await page.getByRole('button', { name: 'DNI 4.0' }).click();
  await settleFaces(page);
  await page.getByRole('button', { name: /^Continuar/ }).click();
  await page.getByLabel('Para qué', { exact: true }).fill('Alquiler de piso');
  await page.getByLabel('Para quién', { exact: true }).fill('Inmobiliaria Sol');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En una imagen' }).check();
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  const save = page.getByRole('button', { name: 'Guardar en el móvil' });
  await expect(save).toBeEnabled({ timeout: 120_000 });
  await save.click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(1);
  return readFileSync((await downloads[0]!.path())!);
}

async function openCheck(page: Page) {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Comprobar una copia' }).click();
  await expect(
    page.getByRole('heading', { name: 'Comprobar una copia' }),
  ).toBeVisible();
}

async function checkFile(page: Page, path: string) {
  await page.locator('input.file-input').setInputFiles(path);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const { width, height } = page.viewportSize()!;
  await page.screenshot({
    path: join(SHOTS, `task13-${name}-${width}x${height}.png`),
    fullPage: true,
  });
}

test('check, registry and help', async ({ page }) => {
  await skipReading(page);
  const exported = await protectOne(page);
  const exportedPath = join(dir, 'exported.jpg');
  writeFileSync(exportedPath, exported);
  const editedPath = join(dir, 'edited.jpg');
  writeFileSync(
    editedPath,
    await sharp(exported)
      .composite([
        {
          input: {
            create: {
              width: 500,
              height: 400,
              channels: 3,
              background: '#202020',
            },
          },
          left: 600,
          top: 700,
        },
      ])
      .jpeg({ quality: 90 })
      .toBuffer(),
  );
  const plainPath = await cardPath(33);

  for (const [w, h] of [
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await openCheck(page);
    await shot(page, 'check-empty');

    await checkFile(page, exportedPath);
    await expect(page.getByText(/Comprobando… puede tardar/)).toBeVisible();
    await shot(page, 'check-working');
    await expect(
      page.getByRole('heading', { name: 'Intacta y tuya' }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText(
        /^Esta copia se la diste a Inmobiliaria Sol para Alquiler de piso el \d{2}\/\d{2}\/\d{4}$/,
      ),
    ).toBeVisible();
    await shot(page, 'check-intact');

    await checkFile(page, editedPath);
    await expect(page.getByRole('heading', { name: /alterada/ })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByText(/^Esta copia se la diste a Inmobiliaria Sol/),
    ).toBeVisible();
    await shot(page, 'check-altered');

    await checkFile(page, plainPath);
    await expect(page.getByRole('heading', { name: 'Sin sello' })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText('Esta copia se la diste')).toHaveCount(0);
    await shot(page, 'check-noseal');
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await protectOne(page);
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Mis copias' }).click();
  await expect(page.getByText('2 en el registro')).toBeVisible();
  await expect(page.getByText(/Si borras los datos del navegador/)).toHaveCount(
    1,
  );
  await expect(
    page.getByText('Inmobiliaria Sol · Alquiler de piso').first(),
  ).toBeVisible();
  await expect(page.locator('.copy .code')).toHaveCount(2);
  await shot(page, 'registry-list');
  const del = page
    .getByRole('button', { name: /^Borrar la copia DP-/ })
    .first();
  await del.click();
  await expect(page.getByText(/^¿Borrar DP-.*\?/)).toBeVisible();
  await page.getByRole('button', { name: 'No, volver' }).click();
  await expect(page.locator('.copy')).toHaveCount(2);
  await expect(del).toBeFocused();
  await del.click();
  await page.getByRole('button', { name: 'Sí, borrar', exact: true }).click();
  await expect(page.locator('.copy')).toHaveCount(1);
  await expect(page.getByText('1 en el registro')).toBeVisible();
  await page.getByRole('button', { name: 'Borrar todas' }).click();
  await shot(page, 'registry-confirm');
  await page.getByRole('button', { name: 'No, volver' }).click();
  await expect(page.locator('.copy')).toHaveCount(1);
  await page.getByRole('button', { name: 'Borrar todas' }).click();
  await page.getByRole('button', { name: 'Sí, borrar todas' }).click();
  await expect(
    page.getByText('Aún no has protegido ninguna copia'),
  ).toBeVisible();
  await expect(page.locator('.copy')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 640 });
  await shot(page, 'registry-empty');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'registry-empty');
});

test('help explains each layer, cites sources and opens them in a new tab', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('link', { name: 'Por qué estos pasos' }).click();
  await expect(
    page.getByRole('heading', { name: 'Por qué estos pasos', level: 1 }),
  ).toBeVisible();
  for (const h of ['Sello', 'Código oculto', 'Marca de agua visible']) {
    await expect(page.getByRole('heading', { name: h })).toBeVisible();
  }
  await expect(page.getByText(/17\/06\/2025/).first()).toBeVisible();
  await expect(page.getByText(/modo avión/).first()).toBeVisible();
  await expect(
    page.getByText('Si borras los datos del navegador, no podremos comprobar'),
  ).toBeVisible();
  const links = page.locator('.sources a');
  await expect(links).toHaveCount(5);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  await expect(links.first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.genbeta\.com\//,
  );
  await shot(page, 'help');

  await page.setViewportSize({ width: 320, height: 640 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await shot(page, 'help');

  await page.goto('/dni-protegido/');
  await page.getByRole('link', { name: 'Fuentes' }).click();
  await expect(page.locator('#sources')).toBeInViewport();
});
