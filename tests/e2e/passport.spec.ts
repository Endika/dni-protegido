import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  expect,
  test,
  type Download,
  type Page,
  type Route,
} from '@playwright/test';
import sharp from 'sharp';
import type { Raster } from '../../src/domain/image/pixels';
import { passportProblems } from '../support/export-check';
import {
  PASSPORT_ZONES,
  PASSPORT_ZONES_BIRTH_COVERED,
  makePassportPage,
} from '../support/passport';
import { a4TwoPassports, onDarkTable } from '../support/passport-sheet';
import { renderScene, type BackgroundKind } from '../support/scenes';

const dir = mkdtempSync(join(tmpdir(), 'dni-passport-'));
const WIDTH = 1712;
const HEIGHT = 1205;

async function asJpeg(r: Raster, width: number, file: string) {
  const path = join(dir, file);
  writeFileSync(
    path,
    await sharp(Buffer.from(r.data), {
      raw: { width: r.w, height: r.h, channels: 4 },
    })
      .resize({ width })
      .jpeg({ quality: 88 })
      .toBuffer(),
  );
  return path;
}

async function photo(
  face: Raster,
  background: BackgroundKind,
  rotation: number,
  file: string,
  perspective: readonly [number, number] = [4, -3],
) {
  const scene = renderScene({
    w: 1800,
    h: 1350,
    background,
    seed: 12,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share: 0.45,
        rotation,
        perspective,
        at: [0.5, 0.5],
        face,
        radius: 14,
      },
    ],
  });
  return asJpeg(scene.raster, 1800, file);
}

async function openPassport(page: Page, file: string) {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Pasaporte', exact: true }).click();
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await page.locator('input.file-input:not([capture])').setInputFiles(file);
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible({ timeout: 60_000 });
}

/** The plain button: on a clean input a needless warning would turn it into the override and fail the test. */
const go = (page: Page) =>
  page.getByRole('button', { name: 'Continuar', exact: true });

async function toReview(page: Page) {
  await go(page).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
}

/** Continue when the corners are in doubt: the question appears, and the person goes on with the explicit override. */
async function toReviewOverriding(page: Page) {
  await go(page).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Continuar con estas esquinas' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
}

/** Continue when the page may be a rough frame: if the question appears, the person adjusts a corner and goes on. */
async function toReviewChecking(page: Page) {
  await go(page).click();
  const ask = page.getByRole('alertdialog');
  if (await ask.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await ask.getByRole('button', { name: 'Ajustar las esquinas' }).click();
    const corner = page.getByRole('button', {
      name: 'Esquina superior izquierda',
    });
    await corner.focus();
    await corner.press('ArrowRight');
    await corner.press('ArrowLeft');
    await go(page).click();
  }
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
}

/** The review waits for the reading like a DNI does: Continue stays off until it has finished. */
async function readingDone(page: Page) {
  await expect(go(page)).toBeEnabled({ timeout: 240_000 });
}

async function exportPage(page: Page): Promise<Buffer> {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await go(page).click();
  await page.getByLabel('Para qué', { exact: true }).fill('Alquiler');
  await page.getByLabel('Para quién', { exact: true }).fill('Inmobiliaria Sol');
  await go(page).click();
  await expect(
    page.getByRole('heading', { name: 'Comprueba antes de enviar' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible({ timeout: 120_000 });
  const save = page.getByRole('button', { name: 'Guardar en el móvil' });
  await expect(save).toBeEnabled({ timeout: 60_000 });
  await save.click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(1);
  expect(downloads[0]!.suggestedFilename()).toMatch(
    /^dni-protegido-DP-.*\.jpg$/,
  );
  return readFileSync((await downloads[0]!.path())!);
}

async function check(
  jpeg: Buffer,
  label: string,
  face: Raster,
  zones:
    | typeof PASSPORT_ZONES
    | typeof PASSPORT_ZONES_BIRTH_COVERED = PASSPORT_ZONES,
) {
  const dump = process.env['EXPORT_DUMP'];
  if (dump) writeFileSync(join(dump, `passport-${label}.jpg`), jpeg);
  const { data, info } = await sharp(jpeg)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([WIDTH, HEIGHT]);
  const bad = passportProblems(zones, face, data, {
    w: info.width,
    h: info.height,
  });
  expect(bad, bad.join('; ')).toEqual([]);
}

const face = await makePassportPage();

test.describe('exported copy of a passport data page', () => {
  test.setTimeout(420_000);

  const cases: readonly [string, () => Promise<string>][] = [
    [
      'flat on a white page',
      () => photo(face, 'paper', 3, 'paper.jpg', [0, 0]),
    ],
    ['on a wooden table', () => photo(face, 'wood', -8, 'wood.jpg')],
    ['already cropped to the page', () => asJpeg(face, 1500, 'cropped.jpg')],
    ['photographed upside down', () => photo(face, 'wood', 180, 'turned.jpg')],
  ];
  for (const [label, make] of cases) {
    test(label, async ({ page }) => {
      await openPassport(page, await make());
      await toReview(page);
      await readingDone(page);
      await expect(page.getByText('Pasaporte: página de datos')).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Intercambiar caras' }),
      ).toHaveCount(0);
      const jpeg = await exportPage(page);
      await check(jpeg, label.replace(/\W+/g, '-'), face);
    });
  }

  test('the birth date shows by default and is covered once the person taps it', async ({
    page,
  }) => {
    await openPassport(page, await photo(face, 'wood', -8, 'birth.jpg'));
    await toReview(page);
    await readingDone(page);
    const chip = page.getByRole('button', {
      name: 'Fecha de nacimiento',
      exact: true,
    });
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await check(
      await exportPage(page),
      'birth-date-covered',
      face,
      PASSPORT_ZONES_BIRTH_COVERED,
    );
  });

  test('turning the page reads it again on its own: Continue waits, and the copy is still covered', async ({
    page,
  }) => {
    await openPassport(page, await photo(face, 'wood', -8, 'turn.jpg'));
    await toReview(page);
    await readingDone(page);
    const turn = page.getByRole('button', {
      name: 'Girar la página de datos un cuarto de vuelta',
    });
    for (let quarter = 0; quarter < 4; quarter++) await turn.click();
    await expect(page.getByText('Buscando tus datos…')).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: /^Continuar( con estas esquinas)?$/,
      }),
    ).toBeDisabled();
    await readingDone(page);
    await expect(page.getByText('Buscando tus datos…')).toHaveCount(0);
    await check(await exportPage(page), 'turned-and-read-again', face);
  });

  test('a zone the person uncovers is caught by the check', async ({
    page,
  }) => {
    await openPassport(page, await photo(face, 'wood', -8, 'wood-off.jpg'));
    await toReview(page);
    await readingDone(page);
    await page.getByRole('button', { name: 'Firma', exact: true }).click();
    const jpeg = await exportPage(page);
    const { data, info } = await sharp(jpeg)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bad = passportProblems(PASSPORT_ZONES, face, data, {
      w: info.width,
      h: info.height,
    });
    expect(bad).toHaveLength(1);
    expect(bad[0]).toMatch(/^signature covered/);
  });
});

test.describe('the passport review guards, like the DNI', () => {
  test.setTimeout(240_000);

  test.describe('reading that cannot run', () => {
    test.use({ serviceWorkers: 'block' });

    test('the template alone covers every default zone', async ({ page }) => {
      await page.route('**/ocr/**', (route) => route.abort());
      await openPassport(page, await photo(face, 'wood', -8, 'no-ocr.jpg'));
      await toReview(page);
      await expect(go(page)).toBeEnabled({ timeout: 200_000 });
      await check(await exportPage(page), 'no-reading', face);
    });
  });

  test.describe('reading held back', () => {
    test.use({ serviceWorkers: 'block' });

    test('Continue stays off while the page is being read, and the page is then covered as usual', async ({
      page,
    }) => {
      const held: Route[] = [];
      let released = false;
      await page.route('**/ocr/**', (route) =>
        released ? route.continue() : void held.push(route),
      );
      await openPassport(page, await photo(face, 'wood', -8, 'held.jpg'));
      await toReview(page);
      await expect(page.getByText('Buscando tus datos…')).toBeVisible();
      await expect(go(page)).toBeDisabled();
      released = true;
      for (const route of held.splice(0)) await route.continue();
      await expect(go(page)).toBeEnabled({ timeout: 200_000 });
      await check(await exportPage(page), 'reading-held', face);
    });
  });

  test('with no page found, the same corners question and guard as a DNI, in passport words', async ({
    page,
  }) => {
    const wood = renderScene({
      w: 1800,
      h: 1350,
      background: 'wood',
      seed: 12,
      cards: [],
    });
    await openPassport(page, await asJpeg(wood.raster, 1800, 'wood-only.jpg'));
    await expect(
      page.getByText('Coloca las cuatro esquinas sobre la página de datos.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText(
      'No hemos encontrado la página de datos en la foto.',
    );
    await page
      .getByRole('button', { name: 'Continuar con estas esquinas' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
    ).toBeVisible();
    const warning = page
      .getByRole('alert')
      .filter({ hasText: 'Puede que las esquinas no estén sobre la página' });
    await expect(warning).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Continuar con estas esquinas' }),
    ).toHaveClass(/btn-secondary/);
    await expect(
      page.getByRole('button', { name: 'Ajustar las esquinas de la página' }),
    ).toHaveClass(/btn-primary/);
  });

  test('an A4 sheet carrying a page without MRZ lines is not taken for the data page: the guard blocks it', async ({
    page,
  }) => {
    const sheet = await a4Sheet(withoutMrz(face));
    await openPassport(
      page,
      await photo(sheet, 'darkwood', 3, 'a4-sheet.jpg', [3, -2]),
    );
    await toReviewOverriding(page);
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Puede que las esquinas no estén sobre la página' }),
    ).toBeVisible({ timeout: 200_000 });
    await expect(
      page.getByRole('button', { name: 'Continuar con estas esquinas' }),
    ).toHaveClass(/btn-secondary/);
    await expect(
      page.getByRole('button', { name: 'Ajustar las esquinas de la página' }),
    ).toHaveClass(/btn-primary/);
    await expect(
      page.getByRole('button', { name: 'Continuar', exact: true }),
    ).toHaveCount(0);
  });

  test('an A4 sheet stays blocked whatever the corners do: four turns bring the page back and the guard is still there', async ({
    page,
  }) => {
    const sheet = await a4Sheet(withoutMrz(face));
    await openPassport(
      page,
      await photo(sheet, 'darkwood', 3, 'a4-sheet-turns.jpg', [3, -2]),
    );
    await toReviewOverriding(page);
    const doubt = page
      .getByRole('alert')
      .filter({ hasText: 'Puede que las esquinas no estén sobre la página' });
    await expect(doubt).toBeVisible({ timeout: 200_000 });
    for (let turn = 0; turn < 4; turn++) {
      await page
        .getByRole('button', {
          name: 'Girar la página de datos un cuarto de vuelta',
        })
        .click();
      await expect(doubt).toBeVisible();
      await expect(go(page)).toHaveCount(0);
    }
    await expect(
      page.getByRole('button', { name: 'Continuar con estas esquinas' }),
    ).toHaveClass(/btn-secondary/);
  });

  test.describe('A4 sheet with the reading running past its patience', () => {
    test.use({ serviceWorkers: 'block' });

    test('the MRZ guard applies once the patience runs out', async ({
      page,
    }) => {
      await page.route('**/ocr/**', () => {});
      await page.clock.install();
      const sheet = await a4Sheet(withoutMrz(face));
      await openPassport(
        page,
        await photo(sheet, 'darkwood', 3, 'a4-sheet-slow.jpg', [3, -2]),
      );
      await toReviewOverriding(page);
      await expect(page.getByText('Buscando tus datos…')).toBeVisible();
      await page.clock.fastForward(95_000);
      await expect(
        page.getByText('comprueba tú que las esquinas están sobre la página'),
      ).toBeVisible();
      await expect(
        page.getByRole('alert').filter({
          hasText: 'Puede que las esquinas no estén sobre la página',
        }),
      ).toBeVisible();
      await expect(go(page)).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Ajustar las esquinas de la página' }),
      ).toHaveClass(/btn-primary/);
    });
  });

  test('a photo with a facing page offers only the data page, never the facing one', async ({
    page,
  }) => {
    const spread = await booklet(face);
    await openPassport(page, await asJpeg(spread, 2000, 'booklet.jpg'));
    await expect(
      page.getByText(
        'Hay varias páginas en la foto. Toca la de tu foto y tus datos.',
      ),
    ).toHaveCount(0);
    await toReview(page);
    await readingDone(page);
    await check(await exportPage(page), 'open-booklet', face);
  });

  const twoPassports: readonly [string, boolean, boolean][] = [
    ['flatbed scan, data pages on the right', false, false],
    ['flatbed scan, data pages on the left', true, false],
    [
      'photo of the printed scan on a dark table, data pages on the right',
      false,
      true,
    ],
    [
      'photo of the printed scan on a dark table, data pages on the left',
      true,
      true,
    ],
  ];
  for (const [label, dataLeft, onTable] of twoPassports) {
    test(`two passports lying on their sides on one A4 sheet (${label}): both data pages are offered, and each export is upright and covered`, async ({
      page,
    }) => {
      test.setTimeout(420_000);
      const flat = await a4TwoPassports([
        { dataLeft, skew: 1.1, at: [1250, 880] },
        { dataLeft, skew: -0.8, at: [1226, 2620] },
      ]);
      const sheet = onTable ? onDarkTable(flat).raster : flat.raster;
      const file = await asJpeg(
        sheet,
        sheet.w,
        `a4-two-${dataLeft}-${onTable}.jpg`,
      );
      const tag = `a4-two-${dataLeft ? 'left' : 'right'}${onTable ? '-table' : ''}`;
      for (const n of [1, 2]) {
        await openPassport(page, file);
        await expect(
          page.getByText(
            'Hay varias páginas en la foto. Toca la de tu foto y tus datos.',
          ),
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: /^Página \d de \d$/ }),
        ).toHaveCount(2);
        await page.getByRole('button', { name: `Página ${n} de 2` }).click();
        await expect(
          page.getByRole('button', { name: `Página ${n} de 2` }),
        ).toHaveAttribute('aria-pressed', 'true');
        await toReviewChecking(page);
        await readingDone(page);
        await check(await exportPage(page), `${tag}-${n}`, face);
      }
    });
  }

  test('a passport picked on the dark-table sheet is checked: it goes on only by the explicit override, and the review keeps the doubt', async ({
    page,
  }) => {
    const flat = await a4TwoPassports();
    const file = await asJpeg(
      onDarkTable(flat).raster,
      3080,
      'a4-two-override.jpg',
    );
    await openPassport(page, file);
    await page.getByRole('button', { name: 'Página 2 de 2' }).click();
    await go(page).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText('No estamos seguros de que las esquinas');
    await ask
      .getByRole('button', { name: 'Continuar con estas esquinas' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({
        hasText: 'Puede que las esquinas no estén sobre la página',
      }),
    ).toBeVisible({ timeout: 200_000 });
    await expect(
      page.getByRole('button', { name: 'Ajustar las esquinas de la página' }),
    ).toHaveClass(/btn-primary/);
    await expect(
      page.getByRole('button', { name: 'Continuar con estas esquinas' }),
    ).toHaveClass(/btn-secondary/);
  });

  test('a lone passport found by looking again inside a photographed sheet asks for its corners to be checked: adjusting is the main action', async ({
    page,
  }) => {
    const flat = await a4TwoPassports([
      { dataLeft: true, skew: 1.1, at: [1250, 1700] },
    ]);
    const file = await asJpeg(
      onDarkTable(flat).raster,
      3080,
      'a4-one-table.jpg',
    );
    await openPassport(page, file);
    await go(page).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText('No estamos seguros de que las esquinas');
    await expect(
      ask.getByRole('button', { name: 'Ajustar las esquinas' }),
    ).toHaveClass(/btn-primary/);
    await expect(
      ask.getByRole('button', { name: 'Continuar con estas esquinas' }),
    ).toHaveClass(/btn-secondary/);
    await ask
      .getByRole('button', { name: 'Continuar con estas esquinas' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({
        hasText: 'Puede que las esquinas no estén sobre la página',
      }),
    ).toBeVisible({ timeout: 200_000 });
    await expect(
      page.getByRole('button', { name: 'Ajustar las esquinas de la página' }),
    ).toHaveClass(/btn-primary/);
  });

  test('an A4 sheet that carries a real data page: the page is found inside it, never the sheet, and the export is covered', async ({
    page,
  }) => {
    const sheet = await a4Sheet(face);
    await openPassport(
      page,
      await photo(sheet, 'darkwood', 3, 'a4-real-page.jpg', [3, -2]),
    );
    await expect(page.getByText('Hay varias páginas en la foto')).toHaveCount(
      0,
    );
    await toReview(page);
    await readingDone(page);
    await expect(
      page.getByRole('alert').filter({
        hasText: 'Puede que las esquinas no estén sobre la página',
      }),
    ).toHaveCount(0);
    await check(await exportPage(page), 'a4-real-page', face);
  });

  test.describe('A4 sheet with a real data page and the reading running past its patience', () => {
    test.use({ serviceWorkers: 'block' });

    test('the data page is still the one framed: no corners doubt, and Continue is there', async ({
      page,
    }) => {
      await page.route('**/ocr/**', () => {});
      await page.clock.install();
      const sheet = await a4Sheet(face);
      await openPassport(
        page,
        await photo(sheet, 'darkwood', 3, 'a4-real-slow.jpg', [3, -2]),
      );
      await toReview(page);
      await expect(page.getByText('Buscando tus datos…')).toBeVisible();
      await page.clock.fastForward(95_000);
      await expect(
        page.getByText('comprueba tú que las esquinas están sobre la página'),
      ).toBeVisible();
      await expect(
        page.getByRole('alert').filter({
          hasText: 'Puede que las esquinas no estén sobre la página',
        }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: /^Continuar/ }),
      ).toBeVisible();
    });
  });
});

/** An open booklet on wood: a pale facing page on the left, the data page on the right. */
async function booklet(data: Raster): Promise<Raster> {
  const facing = renderScene({
    w: data.w,
    h: data.h,
    background: 'paper',
    seed: 3,
    cards: [],
  }).raster;
  const crease = 18;
  const w = facing.w + data.w;
  const out = new Uint8ClampedArray(w * data.h * 4);
  for (let y = 0; y < data.h; y++) {
    out.set(
      facing.data.subarray(y * facing.w * 4, (y + 1) * facing.w * 4),
      y * w * 4,
    );
    out.set(
      data.data.subarray(y * data.w * 4, (y + 1) * data.w * 4),
      (y * w + facing.w) * 4,
    );
    for (let g = 0; g < crease; g++) {
      const shade = 1 - 0.45 * (1 - g / crease) ** 2;
      const o = (y * w + facing.w - crease + g) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = out[o + k]! * shade;
    }
  }
  const scene = renderScene({
    w: 2600,
    h: 1700,
    background: 'wood',
    seed: 9,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share: 0.6,
        rotation: -6,
        perspective: [4, -3],
        at: [0.5, 0.5],
        face: { w, h: data.h, data: out },
        radius: 6,
      },
    ],
  });
  return scene.raster;
}

/** The page with its two machine-readable lines wiped, so nothing in a photo of it says it is a data page. */
function withoutMrz(page: Raster): Raster {
  const data = new Uint8ClampedArray(page.data);
  const from = Math.floor(0.77 * page.h);
  for (let y = from; y < page.h; y++)
    data.copyWithin(y * page.w * 4, (from - 1) * page.w * 4, from * page.w * 4);
  return { ...page, data };
}

/** An A4 page with a page printed on its upper part, as a scan or a printout would carry it; its data page, when it has the MRZ lines, is found inside it. */
async function a4Sheet(data: Raster): Promise<Raster> {
  const png = await sharp(Buffer.from(data.data), {
    raw: { width: data.w, height: data.h, channels: 4 },
  })
    .resize({ width: 1500 })
    .png()
    .toBuffer();
  const { data: raw, info } = await sharp({
    create: { width: 2480, height: 3508, channels: 4, background: '#fbfbf9' },
  })
    .composite([{ input: png, left: 490, top: 500 }])
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    w: info.width,
    h: info.height,
    data: new Uint8ClampedArray(raw),
  };
}
