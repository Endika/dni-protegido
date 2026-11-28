import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { addOtherFace as addOther } from '../support/steps';
import { makeCard } from '../support/synth';

/** 48 px touch targets; layout can land a hair under on sub-pixel boundaries. */
const TARGET = 47.5;

const dir = mkdtempSync(join(tmpdir(), 'dni-capture-'));

async function card(seed: number, w: number, h: number, orientation?: number) {
  const raster = makeCard(seed);
  let image = sharp(Buffer.from(raster.data), {
    raw: { width: raster.w, height: raster.h, channels: 4 },
  })
    .resize(w, h, { fit: 'fill' })
    .jpeg({ quality: 80 });
  if (orientation) image = image.withMetadata({ orientation });
  const path = join(dir, `card-${seed}-${w}x${h}-${orientation ?? 0}.jpg`);
  writeFileSync(path, await image.toBuffer());
  return path;
}

const stageCanvas = (page: Page) => page.locator('.stage-canvas');

async function pick(page: Page, path: string) {
  await page.locator('input.file-input:not([capture])').setInputFiles(path);
}

async function start(page: Page) {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
}

test('one photo goes straight to the review, and the other face is added from there', async ({
  page,
}) => {
  await start(page);
  await expect(page.getByText('Paso 1 de 4')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Foto del DNI' }),
  ).toBeVisible();

  await pick(page, await card(1, 1600, 1000));
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
  await expect(page.getByText('Paso 1 de 4')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Continuar con esta cara' }),
  ).toBeVisible();
  await addOther(page);
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Foto de la otra cara' }),
  ).toBeVisible();
  await pick(page, await card(2, 1600, 1000));
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /^Añadir (el reverso|el anverso|la otra cara)$/,
    }),
  ).toBeHidden();
});

test('Hacer foto opens the rear camera picker straight away', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hacer foto' }).click();
  await chooser;
  await expect(page.locator('input[capture="environment"]')).toHaveCount(1);
});

test('Elegir de la galería opens the gallery picker straight away', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await chooser;
  await expect(page.locator('input[capture]')).toHaveCount(1);
});

test('Continue stays in view at 320x640 for portrait and landscape photos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const [w, h] of [
    [3000, 4000],
    [1600, 1000],
  ] as const) {
    await start(page);
    await pick(page, await card(9, w, h));
    const box = (await page
      .getByRole('button', { name: 'Continuar' })
      .boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
  }
});

test('a corner dragged to any edge never widens the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page);
  await pick(page, await card(10, 1600, 1000));
  const targets: [string, number, number][] = [
    ['Esquina superior izquierda', 0, 0],
    ['Esquina superior derecha', 319, 0],
    ['Esquina inferior derecha', 319, 639],
    ['Esquina inferior izquierda', 0, 639],
  ];
  for (const [name, x, y] of targets) {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.up();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test('a 6000x4000 photo is brought down to a 3000 long side', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(3, 6000, 4000));
  await expect(stageCanvas(page)).toHaveAttribute('data-image-width', '3000');
  await expect(stageCanvas(page)).toHaveAttribute('data-image-height', '2000');
});

test('an EXIF-rotated photo is loaded upright', async ({ page }) => {
  await start(page);
  await pick(page, await card(4, 1600, 1000, 6));
  await expect(stageCanvas(page)).toHaveAttribute('data-image-width', '1000');
  await expect(stageCanvas(page)).toHaveAttribute('data-image-height', '1600');
});

test('an unreadable file shows the recovery message and stays on capture', async ({
  page,
}) => {
  await start(page);
  const path = join(dir, 'photo.heic');
  writeFileSync(
    path,
    Buffer.from(Array.from({ length: 600 }, (_, i) => (i * 37) % 251)),
  );
  const gallery = page.getByRole('button', { name: 'Elegir de la galería' });
  await gallery.focus();
  await pick(page, path);
  await expect(
    page.getByText(
      'No podemos abrir esta imagen. Prueba a hacer una foto o una captura de pantalla.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Foto del DNI' }),
  ).toBeVisible();
  await expect(gallery).toBeEnabled();
  await expect(gallery).toBeFocused();
});

test('crossed corners show the warning and disable Continue', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(5, 1600, 1000));
  const next = page.getByRole('button', { name: 'Continuar' });
  await expect(next).toBeEnabled();

  const topLeft = page.getByRole('button', {
    name: 'Esquina superior izquierda',
  });
  const bottomRight = page.getByRole('button', {
    name: 'Esquina inferior derecha',
  });
  const from = (await topLeft.boundingBox())!;
  const to = (await bottomRight.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2 + 20, to.y + to.height / 2 + 20, {
    steps: 5,
  });
  await expect(page.locator('.loupe')).toBeVisible();
  await page.mouse.up();

  await expect(
    page.getByText('Ajusta las cuatro esquinas al borde del DNI.'),
  ).toBeVisible();
  await expect(next).toBeDisabled();
});

test('handles are 48 px targets and move with the keyboard', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(6, 1600, 1000));
  const handle = page.getByRole('button', {
    name: 'Esquina superior izquierda',
  });
  const box = (await handle.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(TARGET);
  expect(box.height).toBeGreaterThanOrEqual(TARGET);

  const edge = page.locator('.stage-edge');
  const before = await edge.getAttribute('points');
  await handle.focus();
  await page.keyboard.press('Shift+ArrowRight');
  const moved = async (key: string) => {
    const read = async () =>
      (await edge.getAttribute('points'))!
        .split(' ')[0]!
        .split(',')
        .map(Number);
    const [x0] = await read();
    await page.keyboard.press(key);
    const [x1] = await read();
    return x1! - x0!;
  };
  const shown = (await page.locator('.stage').boundingBox())!.width;
  const perCssPx = 1600 / shown;
  expect(await moved('ArrowRight')).toBeCloseTo(perCssPx, 1);
  expect(await moved('Shift+ArrowRight')).toBeCloseTo(10 * perCssPx, 1);
  expect(await edge.getAttribute('points')).not.toBe(before);
});

test('changing language keeps the photo, the corners and the step', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(7, 1600, 1000));
  const handle = page.getByRole('button', {
    name: 'Esquina superior izquierda',
  });
  await handle.focus();
  await page.keyboard.press('Shift+ArrowDown');
  const points = await page.locator('.stage-edge').getAttribute('points');

  await page.getByLabel('Idioma').selectOption('gl');

  await expect(
    page.getByText('Axusta as esquinas', { exact: true }),
  ).toBeVisible();
  await expect(stageCanvas(page)).toHaveAttribute('data-image-width', '1600');
  expect(await page.locator('.stage-edge').getAttribute('points')).toBe(points);
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled();
});

test('nothing is stored for the photo', async ({ page }) => {
  await start(page);
  await pick(page, await card(8, 1600, 1000));
  await expect(stageCanvas(page)).toBeVisible();
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  const dbs = await page.evaluate(
    async () => (await indexedDB.databases()).length,
  );
  expect(dbs).toBe(0);
});

test('after the full flow nothing image-like is in storage or caches', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(11, 1600, 1000));
  await page.getByRole('button', { name: 'Continuar' }).click();
  await addOther(page);
  await pick(page, await card(12, 1600, 1000));
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();

  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) {
        urls.push(req.url);
      }
    }
    return urls;
  });
  for (const url of cached)
    expect(url).not.toMatch(/blob:|card-|\.(jpe?g|heic)/);
});

test('changing language on the back step keeps the front for the review', async ({
  page,
}) => {
  await start(page);
  await pick(page, await card(13, 1600, 1000));
  await page.getByRole('button', { name: 'Continuar' }).click();
  await addOther(page);
  await page.getByLabel('Idioma').selectOption('gl');
  await expect(
    page.getByRole('heading', { name: 'Foto da outra cara' }),
  ).toBeVisible();

  await pick(page, await card(14, 1600, 1000));
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa que imos tapar' }),
  ).toBeVisible();
});
