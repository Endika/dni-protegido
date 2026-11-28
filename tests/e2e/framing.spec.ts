import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { CASES } from '../support/scene-set';
import { renderScene, type Placement } from '../support/scenes';
import { addOtherFace } from '../support/steps';
import {
  cardFace,
  haveSpecimens,
  inkBox,
  loadSpecimen,
} from '../support/specimens';

/** 48 px touch targets; layout can land a hair under on sub-pixel boundaries. */
const TARGET = 47.5;

const dir = mkdtempSync(join(tmpdir(), 'dni-framing-'));

async function photo(name: string, pose: Partial<Placement>, file: string) {
  const face = await cardFace(name);
  const scene = renderScene({
    w: 1600,
    h: 1200,
    background: 'wood',
    seed: 9,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share: 0.42,
        rotation: 0,
        perspective: [0, 0],
        at: [0.5, 0.5],
        ...pose,
        face,
      },
    ],
  });
  const path = join(dir, file);
  writeFileSync(
    path,
    await sharp(Buffer.from(scene.raster.data), {
      raw: { width: 1600, height: 1200, channels: 4 },
    })
      .jpeg({ quality: 85 })
      .toBuffer(),
  );
  return path;
}

async function upload(page: Page, path: string) {
  await page.locator('input.file-input:not([capture])').setInputFiles(path);
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
}

/** Share of the pixels in a card-relative box that the preview paints as a cover. */
async function covered(
  page: Page,
  box: { x: number; y: number; w: number; h: number },
) {
  return page.locator('.preview-canvas').evaluate((node, b) => {
    const canvas = node as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const x = Math.floor(b.x * canvas.width);
    const y = Math.floor(b.y * canvas.height);
    const w = Math.max(1, Math.floor(b.w * canvas.width));
    const h = Math.max(1, Math.floor(b.h * canvas.height));
    const { data } = ctx.getImageData(x, y, w, h);
    let hits = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 2]! - data[i]! >= 20) hits++;
    }
    return hits / (data.length / 4);
  }, box);
}

test.describe('automatic framing on a real-layout specimen', () => {
  test.skip(
    !haveSpecimens(),
    'PRADO specimens are kept outside the repository',
  );

  test('Continue without touching the corners covers the CAN and the MRZ', async ({
    page,
  }) => {
    const front = await loadSpecimen('06001-350756.png');
    const back = await loadSpecimen('06001-350784.png');
    const can = inkBox(front, [0.76, 0.78, 1, 0.915]);
    const mrz = inkBox(back, [0.03, 0.62, 0.97, 0.95]);

    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(
      page,
      await photo(
        '06001-350756.png',
        { rotation: 7, perspective: [6, -4] },
        'front.jpg',
      ),
    );
    await expect(page.getByText('Hemos encontrado el DNI.')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await addOtherFace(page);
    await upload(
      page,
      await photo(
        '06001-350784.png',
        { rotation: -9, perspective: [-5, 5], at: [0.45, 0.55] },
        'back.jpg',
      ),
    );
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    await expect.poll(() => covered(page, can)).toBeGreaterThan(0.85);
    await page.getByRole('button', { name: 'Reverso', exact: true }).click();
    await expect.poll(() => covered(page, mrz)).toBeGreaterThan(0.85);
  });
});

async function sceneFile(name: string, file: string) {
  const scene = CASES.find((c) => c.name.includes(name))!.build();
  const path = join(dir, file);
  writeFileSync(
    path,
    await sharp(Buffer.from(scene.raster.data), {
      raw: { width: scene.raster.w, height: scene.raster.h, channels: 4 },
    })
      .resize({ width: 1200 })
      .jpeg({ quality: 85 })
      .toBuffer(),
  );
  return path;
}

test('two cards on a page: tap one, and the back comes from the same photo', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('A4 scan 4', 'page.jpg'));
  await expect(page.getByText('Hay varios DNI en la foto.')).toBeVisible();
  const second = page.getByRole('button', { name: 'DNI 2 de 2' });
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await addOtherFace(page);
  await page
    .getByRole('button', { name: 'La otra cara está en la misma foto' })
    .click();
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'DNI 1 de 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
});

test('with no card found, Continue warns until a corner moves, and adjusting the corners is the default', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('no card: wood', 'wood.jpg'));
  await expect(
    page.getByText('Coloca las cuatro esquinas sobre el DNI.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  const warning = page.getByRole('alertdialog');
  await expect(warning).toContainText('No hemos encontrado el DNI en la foto.');
  const adjust = page.getByRole('button', {
    name: 'Ajustar las esquinas',
    exact: true,
  });
  await expect(adjust).toHaveClass(/btn-primary/);
  await expect(
    page.getByRole('button', { name: 'Continuar con estas esquinas' }),
  ).toHaveClass(/btn-secondary/);
  await adjust.click();
  await expect(warning).toBeHidden();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(warning).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toHaveCount(0);
  await adjust.click();
  await page
    .getByRole('button', { name: 'Esquina superior izquierda' })
    .focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
});

test('corners nobody placed are flagged next to the review preview, adjusting is the default and leads back to the review', async ({
  page,
}) => {
  test.skip(
    !haveSpecimens(),
    'PRADO specimens are kept outside the repository',
  );
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('no card: wood', 'nocard-front.jpg'));
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page
    .getByRole('button', { name: 'Continuar con estas esquinas' })
    .click();
  await addOtherFace(page);
  await upload(
    page,
    await photo('06001-350784.png', { rotation: -6 }, 'doubt-back.jpg'),
  );
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  const warning = page
    .getByRole('alert')
    .filter({ hasText: 'Puede que las esquinas del anverso' });
  await expect(warning).toBeVisible();
  const preview = await page.locator('.preview-card').boundingBox();
  const box = await warning.boundingBox();
  expect(box!.y).toBeLessThan(preview!.y + preview!.height + 40);
  expect(box!.y + box!.height).toBeLessThan(844);
  await expect(page.getByText('Buscando tus datos…')).toBeHidden({
    timeout: 200_000,
  });
  await expect(page.getByText('Detectado automáticamente')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Continuar', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Continuar con estas esquinas' }),
  ).toHaveClass(/btn-secondary/);
  const adjust = page.getByRole('button', {
    name: 'Ajustar las esquinas del anverso',
  });
  await expect(adjust).toHaveClass(/btn-primary/);
  await adjust.click();
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Esquina superior izquierda' })
    .focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(warning).toHaveCount(0);
});

test('moving a corner is enough to skip the question', async ({ page }) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('no card: wood', 'wood2.jpg'));
  await page
    .getByRole('button', { name: 'Esquina superior izquierda' })
    .focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
});

test('two cards on a page: the other card becomes the back with one tap', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('A4 scan 4', 'page2.jpg'));
  await page
    .getByRole('button', { name: 'Usar también la otra tarjeta' })
    .click();
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'DNI 2 de 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('uploading the same page again for the back picks the other card', async ({
  page,
}) => {
  const file = await sceneFile('A4 scan 4', 'page3.jpg');
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, file);
  const first = page.getByRole('button', { name: 'DNI 1 de 2' });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await addOtherFace(page);
  await upload(page, file);
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'DNI 2 de 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('Girar turns the card a quarter and the straightened preview follows', async ({
  page,
}) => {
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  await upload(page, await sceneFile('photo 7 on wood', 'turn.jpg'));
  const edge = page.locator('.stage-edge');
  const before = await edge.getAttribute('points');
  const thumb = page.locator('.straight-canvas');
  const sum = () =>
    thumb.evaluate((node) => {
      const c = node as HTMLCanvasElement;
      const { data } = c
        .getContext('2d')!
        .getImageData(0, 0, c.width, c.height);
      let acc = 0;
      for (let i = 0; i < data.length; i += 97)
        acc = (acc * 31 + data[i]!) % 1000003;
      return acc;
    });
  const drawn = await sum();
  const turn = page.getByRole('button', {
    name: 'Girar el DNI un cuarto de vuelta',
  });
  expect((await turn.boundingBox())!.height).toBeGreaterThanOrEqual(TARGET);
  await turn.focus();
  await page.keyboard.press('Enter');
  expect(await edge.getAttribute('points')).not.toBe(before);
  expect(await sum()).not.toBe(drawn);
  for (let i = 0; i < 3; i++) await turn.click();
  expect(await edge.getAttribute('points')).toBe(before);
});

for (const [label, rotate] of [
  ['upside down', 180],
  ['sideways', 90],
] as const) {
  test(`a DNI 3.0 page photographed ${label} is stood upright by the reading`, async ({
    page,
  }) => {
    test.skip(
      !haveSpecimens(),
      'PRADO specimens are kept outside the repository',
    );
    test.setTimeout(300_000);
    const front = await cardFace('05001-226226.png');
    const back = await cardFace('05001-226227.png');
    const png = (r: typeof front) =>
      sharp(Buffer.from(r.data), {
        raw: { width: r.w, height: r.h, channels: 4 },
      })
        .resize({ width: 1000 })
        .png()
        .toBuffer();
    const parts = [
      { input: await png(front), left: 150, top: 350 },
      { input: await png(back), left: 1330, top: 350 },
    ];
    const file = join(dir, `page-${label.replace(' ', '-')}.jpg`);
    const flat = await sharp({
      create: { width: 2480, height: 1700, channels: 3, background: '#fff' },
    })
      .composite(parts)
      .png()
      .toBuffer();
    writeFileSync(
      file,
      await sharp(flat)
        .rotate(rotate)
        .resize({ width: 1800, withoutEnlargement: true })
        .jpeg({ quality: 88 })
        .toBuffer(),
    );

    await page.goto('/dni-protegido/');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await upload(page, file);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await addOtherFace(page);
    await page
      .getByRole('button', { name: 'La otra cara está en la misma foto' })
      .click();
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByText('La hemos girado para que quede derecha'),
    ).toBeVisible({
      timeout: 240_000,
    });
    if (rotate === 180) {
      await expect(
        page.getByText('Hemos puesto cada cara en su sitio'),
      ).toBeVisible();
    }
    await page.locator('.model-details').evaluate((d: HTMLDetailsElement) => {
      d.open = true;
    });
    await expect(page.getByRole('button', { name: 'DNI 3.0' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Color', exact: true }).click();
    const can = inkBox(
      await loadSpecimen('05001-226226.png'),
      [0.76, 0.78, 1, 0.95],
    );
    expect(await covered(page, can)).toBeGreaterThan(0.85);
  });
}
