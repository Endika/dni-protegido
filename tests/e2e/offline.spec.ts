import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { makeCard } from '../support/synth';

const BASE = '/dni-protegido/';
const ICONS = [
  'pwa-192.png',
  'pwa-512.png',
  'pwa-maskable-512.png',
  'icon.svg',
];

test.setTimeout(180_000);

test('the manifest lists the icons, the maskable one and both screenshots', async ({
  request,
}) => {
  const res = await request.get(`${BASE}manifest.webmanifest`);
  const manifest = await res.json();

  expect(manifest.lang).toBe('es');
  expect(manifest.icons.map((i: { src: string }) => i.src)).toEqual(ICONS);
  expect(
    manifest.icons.filter((i: { purpose: string }) => i.purpose === 'maskable'),
  ).toHaveLength(1);
  expect(
    manifest.screenshots.map((s: { form_factor: string }) => s.form_factor),
  ).toEqual(['narrow', 'wide']);

  for (const src of [
    ...ICONS,
    'favicon.ico',
    'apple-touch-icon.png',
    'og.png',
    ...manifest.screenshots.map((s: { src: string }) => s.src),
  ]) {
    expect((await request.get(`${BASE}${src}`)).status(), src).toBe(200);
  }
});

test('after one visit the app reloads offline and the OCR assets stay cached', async ({
  page,
  context,
}) => {
  await page.goto(BASE);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);

  const raster = makeCard(21);
  const path = join(mkdtempSync(join(tmpdir(), 'dni-offline-')), 'card.jpg');
  writeFileSync(
    path,
    await sharp(Buffer.from(raster.data), {
      raw: { width: raster.w, height: raster.h, channels: 4 },
    })
      .jpeg({ quality: 85 })
      .toBuffer(),
  );
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await page.locator('input.file-input:not([capture])').setInputFiles(path);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect
    .poll(
      () =>
        page.evaluate(async () =>
          (await caches.keys()).includes('ocr') ? 1 : 0,
        ),
      { timeout: 120_000 },
    )
    .toBe(1);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const cache = await caches.open('ocr');
          return (await cache.keys()).length;
        }),
      { timeout: 120_000 },
    )
    .toBeGreaterThanOrEqual(3);

  await context.setOffline(true);
  await page.goto(BASE);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Protege la copia de tu DNI antes de enviarla',
  );

  const cached = await page.evaluate(async () => {
    const cache = await caches.open('ocr');
    return Promise.all(
      (await cache.keys()).map(async (req) => ({
        url: req.url,
        ok: (await fetch(req.url, { cache: 'reload' })).ok,
      })),
    );
  });
  expect(cached.length).toBeGreaterThanOrEqual(3);
  expect(cached.filter((c) => !c.ok)).toEqual([]);
});
