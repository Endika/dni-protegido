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
import {
  DEFAULT_QR,
  type QrOptions,
} from '../../src/application/export-layout';
import type { Raster } from '../../src/domain/image/pixels';
import {
  MODELS,
  exportProblems,
  sideProblems,
  withBirthDateCovered,
  type ModelZones,
} from '../support/export-check';
import { renderScene, type BackgroundKind } from '../support/scenes';
import { addOtherFace } from '../support/steps';
import { cardFace, haveSpecimens } from '../support/specimens';

const dir = mkdtempSync(join(tmpdir(), 'dni-export-'));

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

async function page2(front: Raster, back: Raster, turn: number, file: string) {
  const png = (r: Raster) =>
    sharp(Buffer.from(r.data), {
      raw: { width: r.w, height: r.h, channels: 4 },
    })
      .resize({ width: 1000 })
      .png()
      .toBuffer();
  const flat = await sharp({
    create: { width: 2480, height: 3508, channels: 3, background: '#fbfbf9' },
  })
    .composite([
      { input: await png(front), left: 200, top: 350 },
      { input: await png(back), left: 1280, top: 350 },
    ])
    .png()
    .toBuffer();
  const path = join(dir, file);
  writeFileSync(
    path,
    await sharp(flat).rotate(turn).jpeg({ quality: 90 }).toBuffer(),
  );
  return path;
}

function onTable(
  face: Raster,
  rotation: number,
  file: string,
  table: {
    background?: BackgroundKind;
    perspective?: readonly [number, number];
    share?: number;
    width?: number;
  } = {},
) {
  const scene = renderScene({
    w: 1800,
    h: 1350,
    background: table.background ?? 'wood',
    seed: 12,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share: table.share ?? 0.45,
        rotation,
        perspective: table.perspective ?? [5, -3],
        at: [0.5, 0.5],
        face,
      },
    ],
  });
  return asJpeg(scene.raster, table.width ?? 1800, file);
}

/** A small, blurred photo: the reading cannot tell which face it shows. */
async function blurred(face: Raster, file: string, strength = 1) {
  const sharpPath = await onTable(face, 2, `${file}.src.jpg`, {
    background: 'paper',
  });
  const path = join(dir, file);
  writeFileSync(
    path,
    await sharp(sharpPath)
      .resize({ width: Math.round(700 / strength) })
      .blur(1.6 * strength)
      .jpeg({ quality: 70 })
      .toBuffer(),
  );
  return path;
}

async function upload(page: Page, file: string) {
  await page.locator('input.file-input:not([capture])').setInputFiles(file);
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
}

/** Continue, or «Continuar con estas esquinas» when the review doubts a side and the test means to go on. */
const CONTINUE = /^Continuar( con (estas esquinas|esta cara))?$/;

async function next(page: Page) {
  await page.getByRole('button', { name: CONTINUE }).click();
}

/** Waits for the reading; when it cannot say which DNI it is, chooses as the person would. */
async function settleModel(page: Page, button: string) {
  const choose = page.getByText('Elige el tipo de DNI');
  const ask = page.getByRole('button', { name: 'Sí, están bien' });
  const go = page.getByRole('button', { name: CONTINUE });
  await expect(async () => {
    expect(
      (await go.isEnabled()) ||
        (await choose.isVisible()) ||
        (await ask.isVisible()),
    ).toBe(true);
  }).toPass({ timeout: 240_000 });
  const auto = await go.isEnabled();
  if (await choose.isVisible())
    await page.getByRole('button', { name: button, exact: true }).click();
  if (await ask.isVisible()) await ask.click();
  await expect(go).toBeEnabled();
  return auto;
}

const CORNER_BUTTON = {
  tl: 'Arriba izquierda',
  tr: 'Arriba derecha',
  bl: 'Abajo izquierda',
  br: 'Abajo derecha',
} as const;

async function exportBoth(
  page: Page,
  qr: QrOptions = DEFAULT_QR,
): Promise<Buffer> {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByLabel('Para qué', { exact: true }).fill('Alquiler');
  await page.getByLabel('Para quién', { exact: true }).fill('Inmobiliaria Sol');
  await page.getByText('Más opciones del sello').click();
  await page.getByRole('button', { name: CORNER_BUTTON[qr.corner] }).click();
  await next(page);
  await expect(
    page.getByRole('heading', { name: 'Comprueba antes de enviar' }),
  ).toBeVisible();
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En una imagen' }).check();
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible({
    timeout: 120_000,
  });
  const save = page.getByRole('button', { name: 'Guardar en el móvil' });
  await expect(save).toBeEnabled({ timeout: 60_000 });
  await save.click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(1);
  return readFileSync((await downloads[0]!.path())!);
}

async function check(
  model: ModelZones,
  jpeg: Buffer,
  label: string,
  qr: QrOptions = DEFAULT_QR,
) {
  const dump = process.env['EXPORT_DUMP'];
  if (dump)
    writeFileSync(
      join(dump, `${model.button.replace(/\W/g, '')}-${label}.jpg`),
      jpeg,
    );
  const { data, info } = await sharp(jpeg)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([1712, 2184]);
  const faces = {
    front: await cardFace(model.front),
    back: await cardFace(model.back),
  };
  const bad = exportProblems(
    model,
    faces,
    data,
    { w: info.width, h: info.height },
    qr,
  );
  expect(bad, bad.join('; ')).toEqual([]);
}

async function toReview(page: Page) {
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
}

for (const model of MODELS) {
  test.describe(`exported copy of a ${model.name}`, () => {
    test.skip(
      !haveSpecimens(),
      'PRADO specimens are kept outside the repository',
    );
    test.setTimeout(420_000);

    for (const [label, turn] of [
      ['two cards on an A4 page', 0],
      ['an A4 page upside down', 180],
    ] as const) {
      test(label, async ({ page }) => {
        const front = await cardFace(model.front);
        const back = await cardFace(model.back);
        await page.goto('/dni-protegido/');
        await page
          .getByRole('button', { name: 'Elegir de la galería' })
          .click();
        await upload(page, await page2(front, back, turn, `page-${turn}.jpg`));
        await next(page);
        await addOtherFace(page);
        await page
          .getByRole('button', { name: 'La otra cara está en la misma foto' })
          .click();
        await next(page);
        await toReview(page);
        await page.getByRole('button', { name: 'Color', exact: true }).click();
        await settleModel(page, model.button);
        await next(page);
        await check(model, await exportBoth(page), label.replace(/\W+/g, '-'));
      });
    }

    test('two photos on a wooden table', async ({ page }) => {
      const front = await cardFace(model.front);
      const back = await cardFace(model.back);
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(page, await onTable(front, -9, 'wood-front.jpg'));
      await next(page);
      await addOtherFace(page);
      await upload(page, await onTable(back, 7, 'wood-back.jpg'));
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await settleModel(page, model.button);
      await next(page);
      await check(model, await exportBoth(page), 'wood');
    });

    test('the birth date shows by default and is covered once the person taps it', async ({
      page,
    }) => {
      const front = await cardFace(model.front);
      const back = await cardFace(model.back);
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(page, await asJpeg(front, 1500, 'birth-front.jpg'));
      await next(page);
      await addOtherFace(page);
      await upload(page, await asJpeg(back, 1500, 'birth-back.jpg'));
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await settleModel(page, model.button);
      const chip = page.getByRole('button', {
        name: 'Fecha de nacimiento',
        exact: true,
      });
      await expect(chip).toHaveAttribute('aria-pressed', 'false');
      await chip.click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await next(page);
      await check(
        withBirthDateCovered(model),
        await exportBoth(page),
        'birth-date-covered',
      );
    });

    test('the seal in the top-left corner: coverage is measured under that square', async ({
      page,
    }) => {
      const front = await cardFace(model.front);
      const back = await cardFace(model.back);
      const qr: QrOptions = { enabled: true, corner: 'tl' };
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(page, await asJpeg(front, 1500, 'tl-front.jpg'));
      await next(page);
      await addOtherFace(page);
      await upload(page, await asJpeg(back, 1500, 'tl-back.jpg'));
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await settleModel(page, model.button);
      await next(page);
      await check(model, await exportBoth(page, qr), 'seal-tl', qr);
    });

    test('two photos already cropped to the card', async ({ page }) => {
      const front = await cardFace(model.front);
      const back = await cardFace(model.back);
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(page, await asJpeg(front, 1500, 'crop-front.jpg'));
      await next(page);
      await addOtherFace(page);
      await upload(page, await asJpeg(back, 1500, 'crop-back.jpg'));
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await settleModel(page, model.button);
      await next(page);
      await check(model, await exportBoth(page), 'cropped');
    });
  });
}

const byName = (name: string) => MODELS.find((m) => m.name === name)!;

/** On the review: tapping the model while the card is still being read changes nothing until the reading ends. */
async function chooseWhileReading(page: Page, button: string) {
  const go = page.getByRole('button', { name: 'Continuar', exact: true });
  await expect(page.getByText('Buscando tus datos…')).toBeVisible();
  await page.locator('.model-details').evaluate((d: HTMLDetailsElement) => {
    d.open = true;
  });
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText('Buscando tus datos…')).toBeVisible();
  await expect(go).toBeDisabled();
  await expect(go).toBeEnabled({ timeout: 240_000 });
}

test.describe('exported copy after an awkward start', () => {
  test.skip(
    !haveSpecimens(),
    'PRADO specimens are kept outside the repository',
  );
  test.setTimeout(420_000);

  test('photos in the wrong order, model chosen while the card is read', async ({
    page,
  }) => {
    const model = byName('DNI 3.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.back), -4, 'order-back.jpg'),
    );
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await onTable(await cardFace(model.front), 6, 'order-front.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await chooseWhileReading(page, model.button);
    await expect(
      page.getByRole('button', { name: model.button, exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await next(page);
    await check(model, await exportBoth(page), 'wrong-order-early-pick');
  });

  test('photos in the wrong order, and the front cannot be read', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.back), -2, 'unread-back.jpg', {
        background: 'paper',
      }),
    );
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await blurred(await cardFace(model.front), 'unread-front.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleModel(page, model.button);
    await next(page);
    await check(model, await exportBoth(page), 'wrong-order-unread');
  });

  test('a phone photo at a steep angle on a dark table', async ({ page }) => {
    const model = byName('DNI 4.0');
    const steep = {
      background: 'darkwood',
      perspective: [0, 35],
      share: 0.3,
    } as const;
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.front), 8, 'steep-front.jpg', steep),
    );
    await expect(page.getByText('Hemos encontrado el DNI.')).toBeVisible();
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await onTable(await cardFace(model.back), -18, 'steep-back.jpg', steep),
    );
    await expect(page.getByText('Hemos encontrado el DNI.')).toBeVisible();
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleModel(page, model.button);
    await next(page);
    await check(model, await exportBoth(page), 'steep-dark-table');
  });

  test('turning a side reads it again on its own, even a full turn back to where it was: no helper button, Continue waits, the copy is still right', async ({
    page,
  }) => {
    const model = byName('DNI 3.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await asJpeg(await cardFace(model.front), 1500, 'turn-front.jpg'),
    );
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await asJpeg(await cardFace(model.back), 1500, 'turn-back.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Ayúdame a encontrar los datos' }),
    ).toHaveCount(0);
    await settleModel(page, model.button);
    const go = page.getByRole('button', { name: CONTINUE });
    const turn = page.getByRole('button', {
      name: 'Girar el DNI un cuarto de vuelta',
    });
    for (let quarter = 0; quarter < 4; quarter++) await turn.click();
    await expect(page.getByText('Buscando tus datos…')).toBeVisible();
    await expect(go).toBeDisabled();
    await settleModel(page, model.button);
    await expect(page.getByText('Buscando tus datos…')).toHaveCount(0);
    await next(page);
    await check(model, await exportBoth(page), 'turned-and-read-again');
  });

  test('moving a corner reads the card again before Continue is allowed, and the copy is still right', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await asJpeg(await cardFace(model.front), 1500, 'move-front.jpg'),
    );
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await asJpeg(await cardFace(model.back), 1500, 'move-back.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleModel(page, model.button);
    await page.getByRole('button', { name: 'Volver', exact: true }).click();
    await page
      .getByRole('button', { name: 'Esquina superior izquierda' })
      .focus();
    await page.keyboard.press('ArrowRight');
    await next(page);
    await toReview(page);
    await expect(page.getByText('Buscando tus datos…')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Continuar', exact: true }),
    ).toBeDisabled();
    await settleModel(page, model.button);
    await next(page);
    await check(model, await exportBoth(page), 'corner-moved-and-read-again');
  });

  test('moving a corner keeps what the person chose: the birth date on and the zone they added', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await asJpeg(await cardFace(model.front), 1500, 'keep-front.jpg'),
    );
    await next(page);
    await addOtherFace(page);
    await upload(
      page,
      await asJpeg(await cardFace(model.back), 1500, 'keep-back.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleModel(page, model.button);
    const birth = page.getByRole('button', {
      name: 'Fecha de nacimiento',
      exact: true,
    });
    await birth.click();
    await page.getByRole('button', { name: 'Añadir zona' }).click();
    await page.getByRole('button', { name: 'Volver', exact: true }).click();
    await page
      .getByRole('button', { name: 'Esquina superior izquierda' })
      .focus();
    await page.keyboard.press('ArrowRight');
    await next(page);
    await toReview(page);
    await settleModel(page, model.button);
    await expect(birth).toHaveAttribute('aria-pressed', 'true');
    const added = page.getByRole('button', { name: 'Zona 1', exact: true });
    await expect(added).toHaveAttribute('aria-pressed', 'true');
    await added.click();
    await next(page);
    await check(
      withBirthDateCovered(model),
      await exportBoth(page),
      'corner-moved-choices-kept',
    );
  });

  test.describe('Continue waiting for a reading', () => {
    test.use({ serviceWorkers: 'block' });

    test('a turn while Continue waits cancels the go-ahead: the review stays until the new reading settles', async ({
      page,
    }) => {
      const model = byName('DNI 3.0');
      const held: Route[] = [];
      let released = false;
      await page.route('**/ocr/**', (route) =>
        released ? route.continue() : void held.push(route),
      );
      await page.clock.install();
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(
        page,
        await asJpeg(await cardFace(model.front), 1500, 'wait-front.jpg'),
      );
      await next(page);
      await addOtherFace(page);
      await upload(
        page,
        await asJpeg(await cardFace(model.back), 1500, 'wait-back.jpg'),
      );
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await page.clock.fastForward(91_000);
      await page
        .getByRole('button', { name: model.button, exact: true })
        .click();
      await page.getByRole('button', { name: 'Sí, están bien' }).click();
      const go = page.getByRole('button', { name: CONTINUE });
      await expect(go).toBeEnabled();
      await go.click();
      await expect(
        page.getByRole('button', { name: 'Comprobando las caras…' }),
      ).toBeDisabled();
      await page
        .getByRole('button', { name: 'Girar el DNI un cuarto de vuelta' })
        .click();
      released = true;
      for (const route of held.splice(0)) await route.continue();
      await page.clock.fastForward(1_000);
      await expect(page.getByText('Buscando tus datos…')).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
      ).toBeVisible();
      await expect(page.getByLabel('Para qué', { exact: true })).toHaveCount(0);
      await expect(
        page.getByRole('button', {
          name: /^(Continuar|Comprobando las caras…)/,
        }),
      ).toBeDisabled();
    });
  });

  test.describe('when the reading never finishes', () => {
    test.use({ serviceWorkers: 'block' });

    test('photos in the wrong order: after the patience runs out, one tap on «Intercambiar caras» puts each face in its place', async ({
      page,
    }) => {
      const model = byName('DNI 3.0');
      await page.route('**/ocr/**', () => {});
      await page.clock.install();
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(
        page,
        await onTable(await cardFace(model.back), -4, 'stuck-back.jpg'),
      );
      await next(page);
      await addOtherFace(page);
      await upload(
        page,
        await onTable(await cardFace(model.front), 6, 'stuck-front.jpg'),
      );
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      const go = page.getByRole('button', { name: 'Continuar', exact: true });
      await expect(page.getByText('Buscando tus datos…')).toBeVisible();
      await expect(go).toBeDisabled();
      await page.clock.fastForward(91_000);
      await expect(
        page.getByText('No hemos podido comprobar qué foto es cada cara'),
      ).toBeVisible();
      await expect(page.getByText('Buscando tus datos…')).toHaveCount(0);
      await expect(go).toBeDisabled();
      await page
        .getByRole('button', { name: model.button, exact: true })
        .click();
      await expect(go).toBeDisabled();
      await expect(
        page.getByRole('button', { name: 'Sí, están bien' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Intercambiar caras' }).click();
      await expect(page.getByText('Caras comprobadas.')).toBeVisible();
      await expect(go).toBeEnabled();
      await next(page);
      await check(model, await exportBoth(page), 'stuck-reading-swapped');
    });

    test('a zone added before the person swaps the faces goes with its photo', async ({
      page,
    }) => {
      const model = byName('DNI 3.0');
      await page.route('**/ocr/**', () => {});
      await page.clock.install();
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(
        page,
        await onTable(await cardFace(model.back), -4, 'carry-back.jpg'),
      );
      await next(page);
      await addOtherFace(page);
      await upload(
        page,
        await onTable(await cardFace(model.front), 6, 'carry-front.jpg'),
      );
      await next(page);
      await toReview(page);
      await page.clock.fastForward(91_000);
      await page
        .getByRole('button', { name: model.button, exact: true })
        .click();
      await page.getByRole('button', { name: 'Añadir zona' }).click();
      await page.getByRole('button', { name: 'Intercambiar caras' }).click();
      await page.getByRole('button', { name: 'Reverso', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Zona 1', exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Anverso', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Zona 1', exact: true }),
      ).toHaveCount(0);
    });

    test('photos in the wrong order confirmed as they are: Continue waits for the late reading and asks again', async ({
      page,
    }) => {
      const model = byName('DNI 3.0');
      const held: Route[] = [];
      let released = false;
      await page.route('**/ocr/**', (route) =>
        released ? route.continue() : void held.push(route),
      );
      await page.clock.install();
      await page.goto('/dni-protegido/');
      await page.getByRole('button', { name: 'Elegir de la galería' }).click();
      await upload(
        page,
        await onTable(await cardFace(model.back), -4, 'late-back.jpg'),
      );
      await next(page);
      await addOtherFace(page);
      await upload(
        page,
        await onTable(await cardFace(model.front), 6, 'late-front.jpg'),
      );
      await next(page);
      await toReview(page);
      await page.getByRole('button', { name: 'Color', exact: true }).click();
      await page.clock.fastForward(91_000);
      await page
        .getByRole('button', { name: model.button, exact: true })
        .click();
      await page.getByRole('button', { name: 'Sí, están bien' }).click();
      const go = page.getByRole('button', { name: CONTINUE });
      await expect(go).toBeEnabled();
      await go.click();
      const waiting = page.getByRole('button', {
        name: 'Comprobando las caras…',
      });
      await expect(waiting).toBeDisabled();
      released = true;
      for (const route of held.splice(0)) await route.continue();
      await expect(
        page.getByText('Parece que las caras están al revés'),
      ).toBeVisible({ timeout: 120_000 });
      await expect(
        page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
      ).toBeVisible();
      await expect(go).toBeDisabled();
      await page.getByRole('button', { name: 'Sí, están bien' }).click();
      await next(page);
      await check(model, await exportBoth(page), 'late-reading-reversed');
    });
  });
});

/** The one face a single photo exports: 1712 x 1080, sealed, with every default zone of that face covered. */
async function checkSingle(
  model: ModelZones,
  side: 'front' | 'back',
  jpeg: Buffer,
  label: string,
) {
  const dump = process.env['EXPORT_DUMP'];
  if (dump)
    writeFileSync(
      join(dump, `${model.button.replace(/\W/g, '')}-${label}.jpg`),
      jpeg,
    );
  const { data, info } = await sharp(jpeg)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([1712, 1080]);
  const bad = sideProblems(
    model,
    side,
    await cardFace(model[side]),
    data,
    { w: info.width, h: info.height },
    0,
  );
  expect(bad, bad.join('; ')).toEqual([]);
}

async function exportOne(page: Page): Promise<Buffer> {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByLabel('Para qué', { exact: true }).fill('Alquiler');
  await page.getByLabel('Para quién', { exact: true }).fill('Inmobiliaria Sol');
  await next(page);
  await expect(
    page.getByRole('heading', { name: 'Comprueba antes de enviar' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Las dos' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible({ timeout: 120_000 });
  const save = page.getByRole('button', { name: 'Guardar en el móvil' });
  await expect(save).toBeEnabled({ timeout: 60_000 });
  await save.click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(1);
  return readFileSync((await downloads[0]!.path())!);
}

/**
 * Waits for the reading of a lone photo. When it cannot say which face the photo
 * shows, answers as a person looking at it would; when it cannot say which DNI
 * it is, chooses the model. Returns whether the reading told the face by itself.
 */
async function settleOne(page: Page, button: string, face: string) {
  const choose = page.getByText('Elige el tipo de DNI');
  const ask = page.getByRole('button', { name: face, exact: true });
  const go = page.getByRole('button', { name: CONTINUE });
  await expect(async () => {
    expect(
      (await go.isEnabled()) ||
        (await choose.isVisible()) ||
        (await ask.isVisible()),
    ).toBe(true);
  }).toPass({ timeout: 240_000 });
  const asked = await ask.isVisible();
  if (asked) await ask.click();
  if (await choose.isVisible())
    await page.getByRole('button', { name: button, exact: true }).click();
  await expect(go).toBeEnabled();
  return !asked;
}

test.describe('one face or both, detected instead of asked', () => {
  test.skip(
    !haveSpecimens(),
    'PRADO specimens are kept outside the repository',
  );
  test.setTimeout(420_000);

  test('a front on its own: detected as the front, no question, one sealed image', async ({
    page,
  }) => {
    const model = byName('DNI 3.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.front), -5, 'only-front.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    expect(await settleOne(page, model.button, 'Es el anverso')).toBe(true);
    await expect(
      page.getByText('Es el anverso del DNI, con la foto.'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Añadir el reverso' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Continuar con esta cara' }),
    ).toBeEnabled();
    await expect(page.getByText('Paso 2 de 4')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Anverso', exact: true }),
    ).toHaveCount(0);
    await next(page);
    await checkSingle(model, 'front', await exportOne(page), 'only-front');
  });

  test('a back on its own is detected as the back and gets the back boxes', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.back), 4, 'only-back.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    expect(await settleOne(page, model.button, 'Es el reverso')).toBe(true);
    await expect(page.getByText('Es el reverso del DNI.')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Añadir el anverso' }),
    ).toBeVisible();
    await next(page);
    await checkSingle(model, 'back', await exportOne(page), 'only-back');
  });

  test('a back added after a front: both faces, in one image', async ({
    page,
  }) => {
    const model = byName('DNI 3.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.front), 6, 'added-front.jpg'),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleOne(page, model.button, 'Es el anverso');
    await page.getByRole('button', { name: 'Añadir el reverso' }).click();
    await upload(
      page,
      await onTable(await cardFace(model.back), -3, 'added-back.jpg'),
    );
    await next(page);
    await toReview(page);
    await settleModel(page, model.button);
    await expect(
      page.getByRole('button', { name: 'Anverso', exact: true }),
    ).toBeVisible();
    await next(page);
    await check(model, await exportBoth(page), 'back-added-after-front');
  });

  test('a front added after a back, from the same two-card scan', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await page2(
        await cardFace(model.back),
        await cardFace(model.front),
        0,
        'scan-reversed.jpg',
      ),
    );
    await next(page);
    await addOtherFace(page);
    await page
      .getByRole('button', { name: 'La otra cara está en la misma foto' })
      .click();
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await settleModel(page, model.button);
    await next(page);
    await check(model, await exportBoth(page), 'scan-faces-in-reverse-order');
  });

  test('a single photo whose face cannot be read: the face check asks, and the answer decides the boxes', async ({
    page,
  }) => {
    const model = byName('DNI 4.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await blurred(await cardFace(model.back), 'unread-single-back.jpg', 2.5),
    );
    await next(page);
    await toReview(page);
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    expect(await settleOne(page, model.button, 'Es el reverso')).toBe(false);
    await expect(page.getByText('Cara comprobada.')).toBeVisible();
    await expect(page.getByText('Es el reverso del DNI.')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Añadir el anverso' }),
    ).toBeVisible();
    await next(page);
    // The source is a 280 px blur: the ink correlation that tells a card's way up is too weak to judge; every zone still has to be covered.
    await checkSingle(
      { ...model, upright: { ...model.upright, back: 0 } },
      'back',
      await exportOne(page),
      'unread-single-back',
    );
  });

  test('two cards in the wrong order on one scan: the reading puts each face in its place and says so', async ({
    page,
  }) => {
    const model = byName('DNI 3.0');
    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await page2(
        await cardFace(model.back),
        await cardFace(model.front),
        0,
        'scan-wrong-order.jpg',
      ),
    );
    await page
      .getByRole('button', { name: 'Usar también la otra tarjeta' })
      .click();
    await next(page);
    await toReview(page);
    await expect(
      page.getByText('Hemos puesto cada cara en su sitio'),
    ).toBeVisible({ timeout: 240_000 });
    await expect(page.getByRole('button', { name: CONTINUE })).toBeEnabled({
      timeout: 240_000,
    });
  });
});
