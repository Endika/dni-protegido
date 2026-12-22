import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Download, type Page } from '@playwright/test';
import sharp from 'sharp';
import { checkCopy } from '../../src/application/check-copy';
import { formatCode } from '../../src/domain/copy-code/code';
import type { KeyStore } from '../../src/application/ports';
import { createQrCodec } from '../../src/infrastructure/qr/qr-codec';
import { fakeRegistry } from '../support/fakes';
import { addOtherFace, skipReading } from '../support/steps';
import { makeCard } from '../support/synth';

/** 48 px touch targets; layout can land a hair under on sub-pixel boundaries. */
const TARGET = 47.5;

const dir = mkdtempSync(join(tmpdir(), 'dni-protect-'));
const SHOTS = process.env['DNI_SHOTS'];

test.setTimeout(180_000);

async function card(seed: number) {
  const raster = makeCard(seed);
  const path = join(dir, `card-${seed}.jpg`);
  writeFileSync(
    path,
    await sharp(Buffer.from(raster.data), {
      raw: { width: raster.w, height: raster.h, channels: 4 },
    })
      .jpeg({ quality: 85 })
      .toBuffer(),
  );
  return path;
}

async function toReview(
  page: Page,
  {
    seeds = [21, 22],
    reading = false,
  }: { seeds?: [number, number]; reading?: boolean } = {},
) {
  if (!reading) await skipReading(page);
  await page.goto('/dni-protegido/');
  await page.getByRole('button', { name: 'Elegir de la galería' }).click();
  for (const [i, seed] of seeds.entries()) {
    if (i > 0) await addOtherFace(page);
    await page
      .locator('input.file-input:not([capture])')
      .setInputFiles(await card(seed));
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  await page.getByRole('button', { name: 'DNI 4.0' }).click();
  await settleFaces(page);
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

async function fillFields(page: Page, purpose = 'Alquiler de piso') {
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Para qué y para quién' }),
  ).toBeVisible();
  await expect(page.getByText('Paso 3 de 4')).toBeVisible();
  await page.getByLabel('Para qué', { exact: true }).fill(purpose);
  await page.getByLabel('Para quién', { exact: true }).fill('Inmobiliaria Sol');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Comprueba antes de enviar' }),
  ).toBeVisible();
}

async function protect(page: Page, count: number) {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible({ timeout: 120_000 });
  const save = page.getByRole('button', { name: 'Guardar en el móvil' });
  await expect(save).toBeEnabled({ timeout: 60_000 });
  await save.click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(count);
  return Promise.all(
    downloads.map(async (d) => readFileSync((await d.path())!)),
  );
}

async function storedKey(page: Page) {
  return page.evaluate(async () => {
    const open = () =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open('dni-protegido');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    const get = <T>(db: IDBDatabase, store: string, key?: string) =>
      new Promise<T>((resolve, reject) => {
        const s = db.transaction(store).objectStore(store);
        const r = key ? s.get(key) : s.getAll();
        r.onsuccess = () => resolve(r.result as T);
        r.onerror = () => reject(r.error);
      });
    const db = await open();
    const stored = await get<{ alg: string; pair: CryptoKeyPair }>(
      db,
      'keys',
      'pair',
    );
    const raw = await crypto.subtle.exportKey('raw', stored.pair.publicKey);
    const entries = await get<
      {
        code: number;
        purpose: string;
        recipient: string;
        date: string;
        sides: 'front' | 'back' | 'both';
      }[]
    >(db, 'registry');
    return { alg: stored.alg, raw: [...new Uint8Array(raw)], entries };
  });
}

async function verifierFor(page: Page) {
  const { alg, raw, entries } = await storedKey(page);
  const algorithm =
    alg === 'Ed25519'
      ? { name: 'Ed25519' }
      : { name: 'ECDSA', namedCurve: 'P-256' };
  const key = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(raw),
    algorithm,
    true,
    ['verify'],
  );
  const use =
    alg === 'Ed25519' ? algorithm : { name: 'ECDSA', hash: 'SHA-256' };
  const keys: KeyStore = {
    available: async () => true,
    alg: async () => alg as 'Ed25519',
    sign: async () => {
      throw new Error('verify only');
    },
    verify: (data, sig) =>
      crypto.subtle.verify(use, key, sig as BufferSource, data as BufferSource),
  };
  const registry = fakeRegistry();
  for (const e of entries) await registry.add(e);
  return { keys, registry, qr: createQrCodec() };
}

async function decode(jpeg: Buffer) {
  const { data, info } = await sharp(jpeg)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data: new Uint8ClampedArray(data) };
}

function jfifDensity(jpeg: Buffer) {
  expect(jpeg.subarray(0, 2).toString('hex')).toBe('ffd8');
  expect(jpeg.subarray(2, 4).toString('hex')).toBe('ffe0');
  expect(jpeg.subarray(6, 10).toString('latin1')).toBe('JFIF');
  return {
    units: jpeg[13],
    x: jpeg.readUInt16BE(14),
    y: jpeg.readUInt16BE(16),
  };
}

async function imageStorage(page: Page) {
  return page.evaluate(async () => {
    const heavy: string[] = [];
    const inspect = (where: string, v: unknown) => {
      if (v instanceof Blob) heavy.push(`${where}: blob`);
      else if (ArrayBuffer.isView(v) && v.byteLength > 1024)
        heavy.push(`${where}: ${v.byteLength} bytes`);
      else if (v instanceof ArrayBuffer && v.byteLength > 1024)
        heavy.push(`${where}: ${v.byteLength} bytes`);
      else if (typeof v === 'string' && v.length > 1024)
        heavy.push(`${where}: long string`);
      else if (v && typeof v === 'object' && !(v instanceof CryptoKey))
        for (const [k, x] of Object.entries(v)) inspect(`${where}.${k}`, x);
    };
    for (const info of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open(info.name!);
        r.onsuccess = () => resolve(r.result);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const all = await new Promise<unknown[]>((resolve) => {
          const r = db.transaction(store).objectStore(store).getAll();
          r.onsuccess = () => resolve(r.result);
        });
        all.forEach((v, i) => inspect(`${info.name}/${store}/${i}`, v));
      }
      db.close();
    }
    const cached: string[] = [];
    for (const name of await caches.keys()) {
      for (const res of await (await caches.open(name)).matchAll()) {
        cached.push(`${res.url} ${res.headers.get('content-type')}`);
      }
    }
    return {
      heavy,
      cached: cached.sort(),
      local: Object.keys(localStorage).filter((k) => k !== 'lang'),
      session: sessionStorage.length,
    };
  });
}

test('both sides, one image: a JPEG at 508 dpi whose seal is intact and yours', async ({
  page,
  baseURL,
}) => {
  const ORIGIN = new URL(baseURL!).origin;
  const requests: { method: string; url: string }[] = [];
  page.on('request', (r) =>
    requests.push({ method: r.method(), url: r.url() }),
  );
  await toReview(page, { reading: true });
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();

  const signature = page.getByRole('button', { name: 'Firma' });
  const photo = page.getByRole('button', { name: 'Foto' });
  await expect(page.getByRole('button', { name: 'B/N' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Algunos bancos y entidades')).toBeVisible();
  await signature.click();
  await photo.click();
  await page.getByRole('button', { name: 'Color' }).click();
  await expect(page.getByRole('button', { name: 'Color' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(signature).toHaveAttribute('aria-pressed', 'false');
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'B/N' }).click();
  await signature.click();
  await photo.click();

  await fillFields(page);
  await expect(page.getByText('Paso 4 de 4')).toBeVisible();
  await expect(page.locator('.code')).toHaveText(/^DP-[0-9A-HJKMNP-TV-Z]{6}$/);
  await expect(page.getByText('Alquiler de piso')).toBeVisible();
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En una imagen' }).check();

  const shown = await page.locator('.code').innerText();
  const [file] = await protect(page, 1);
  expect(file!.length).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  expect(jfifDensity(file!)).toEqual({ units: 1, x: 508, y: 508 });
  const meta = await sharp(file!).metadata();
  expect([meta.width, meta.height]).toEqual([1712, 2184]);

  const res = await checkCopy(await decode(file!), await verifierFor(page));
  expect(res.verdict).toBe('intact-yours');
  expect(res.entry).toMatchObject({
    purpose: 'Alquiler de piso',
    recipient: 'Inmobiliaria Sol',
    sides: 'both',
  });
  await expect(page.locator('.code')).toHaveText(shown);

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, 'task12-export.jpg'), file!);
  }
  for (const r of requests) {
    const local =
      r.url.startsWith(ORIGIN) || r.url.startsWith(`blob:${ORIGIN}`);
    expect({ method: r.method, local }).toEqual({ method: 'GET', local: true });
  }
});

/** The text engine is cached when the review reads the cards on its own; it holds no image. */
const withoutEngine = (cached: readonly string[]) =>
  cached.filter((entry) => !entry.includes('/ocr/'));

test('two images, then Empezar de nuevo leaves no image bytes anywhere', async ({
  page,
}) => {
  await toReview(page, { seeds: [23, 24], reading: true });
  const before = await imageStorage(page);
  await fillFields(page, 'Banco');
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En dos imágenes' }).check();

  const files = await protect(page, 2);
  for (const f of files) {
    expect(f.length).toBeLessThanOrEqual(800 * 1024);
    expect(jfifDensity(f).x).toBe(508);
    expect((await sharp(f).metadata()).height).toBe(1080);
  }
  const verify = await verifierFor(page);
  for (const f of files) {
    expect((await checkCopy(await decode(f), verify)).verdict).toBe(
      'intact-yours',
    );
  }

  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(
    page.getByRole('heading', { name: /Protege la copia de tu DNI/ }),
  ).toBeVisible();
  const after = await imageStorage(page);
  expect(after.heavy).toEqual([]);
  expect(withoutEngine(after.cached)).toEqual(withoutEngine(before.cached));
  const added = after.cached.filter((entry) => !before.cached.includes(entry));
  expect(added.every((entry) => entry.includes('/ocr/'))).toBe(true);
  expect(
    added.filter((entry) => /image\/|blob:|data:image/.test(entry)),
  ).toEqual([]);
  expect(after.local).toEqual([]);
  expect(after.session).toBe(0);

  await page.goBack();
  await expect(page.getByRole('button', { name: 'Hacer foto' })).toBeVisible();
});

test('one side only gives one image named after that side', async ({
  page,
}) => {
  await toReview(page);
  await fillFields(page);
  await page.getByRole('radio', { name: 'Solo reverso' }).check();
  await expect(page.getByRole('radio', { name: 'En una imagen' })).toBeHidden();
  const [file] = await protect(page, 1);
  expect((await sharp(file!).metadata()).height).toBe(1080);
  expect(
    (await checkCopy(await decode(file!), await verifierFor(page))).verdict,
  ).toBe('intact-yours');
});

test('the Back button walks the steps without losing the photos', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Firma' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Para qué y para quién' }),
  ).toBeVisible();

  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Firma' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  await page.goBack();
  await expect(page.getByText('Paso 2 de 4')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
  await expect(page.locator('.stage-canvas')).toBeVisible();

  await page.goForward();
  await expect(
    page.getByRole('heading', { name: 'Revisa qué vamos a tapar' }),
  ).toBeVisible();
  await expect(page.locator('.preview-canvas')).toBeVisible();
});

test('the seal counter blocks Continue until the text fits', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const next = page.getByRole('button', { name: 'Continuar' });
  await expect(next).toBeDisabled();
  await expect(page.getByText(/^Quedan \d+$/)).toBeVisible();

  const purpose = page.getByLabel('Para qué', { exact: true });
  const recipient = page.getByLabel('Para quién', { exact: true });
  await purpose.fill('ñ'.repeat(40));
  await recipient.fill('ñ'.repeat(40));
  await expect(page.getByText(/^Quedan -\d+$/)).toBeVisible();
  await expect(
    page.getByText('Acorta el texto para que quepa en el sello'),
  ).toBeVisible();
  await expect(next).toBeDisabled();

  await recipient.fill('Inmobiliaria Sol');
  await purpose.fill('Alquiler');
  await expect(next).toBeEnabled();
  await purpose.fill('x'.repeat(41));
  await expect(page.getByText(/40 letras como máximo/)).toBeVisible();
  await expect(next).toBeDisabled();
});

test('the opacity slider redraws the preview and never goes below 0.22', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Para qué', { exact: true }).fill('Alquiler');
  const range = page.getByLabel('Intensidad de la marca');
  await expect(range).toHaveAttribute('min', '0.22');
  await expect(range).toHaveValue('0.35');
  const canvas = page.locator('.preview-canvas');
  await page.waitForTimeout(100);
  const soft = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await range.fill('0.8');
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL()))
    .not.toBe(soft);
});

test('a zone can be added, moved and resized', async ({ page }) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Añadir zona' }).click();
  const edit = page.locator('.box-edit');
  await expect(edit).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zona 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const box = async () => (await edit.boundingBox())!;
  const start = await box();
  await edit.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect((await box()).x).toBeGreaterThan(start.x);

  const grip = page.getByRole('button', {
    name: 'Cambiar el tamaño de la zona',
  });
  const g = (await grip.boundingBox())!;
  expect(g.width).toBeGreaterThanOrEqual(TARGET);
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2 + 30, g.y + g.height / 2 + 10, {
    steps: 4,
  });
  await page.mouse.up();
  expect((await box()).width).toBeGreaterThan(start.width);
});

test('changing the DNI model keeps the zones the person added and switched', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Añadir zona' }).click();
  await page.getByRole('button', { name: 'Firma' }).click();
  await page.locator('.model-details').evaluate((d: HTMLDetailsElement) => {
    d.open = true;
  });
  await page.getByRole('button', { name: 'DNI 3.0' }).click();
  await expect(page.getByRole('button', { name: 'Zona 1' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Firma' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.getByRole('button', { name: 'DNI 3.0' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('every step fits 320 px with no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
  await toReview(page, { reading: true });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Añadir zona' }).click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await fillFields(page, 'Alquiler de piso para el año que viene');
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole('radio', { name: 'Las dos' }).check();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('screenshots', async ({ page }) => {
  test.skip(!SHOTS, 'only when DNI_SHOTS is set');
  mkdirSync(SHOTS!, { recursive: true });
  for (const [w, h] of [
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await toReview(page);
    const shot = (name: string) =>
      page.screenshot({
        path: join(SHOTS!, `task12-${name}-${w}x${h}.png`),
        fullPage: true,
      });
    await page.getByRole('button', { name: 'Añadir zona' }).click();
    await page.waitForTimeout(300);
    await shot('review');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByLabel('Para qué', { exact: true }).fill('Alquiler de piso');
    await page
      .getByLabel('Para quién', { exact: true })
      .fill('Inmobiliaria Sol');
    await page.waitForTimeout(300);
    await shot('fields');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.waitForTimeout(300);
    await shot('summary');
    await page.getByRole('button', { name: 'Proteger y compartir' }).click();
    await expect(
      page.getByRole('button', { name: 'Guardar en el móvil' }),
    ).toBeEnabled({ timeout: 120_000 });
    await shot('done');
  }
});

test('protecting again after Back gives a new code and keeps the first copy valid', async ({
  page,
}) => {
  await toReview(page);
  await fillFields(page);
  const first = await page.locator('.code').innerText();
  const [one] = await protect(page, 1);
  await page.goBack();
  await page.goBack();
  await page.getByLabel('Para quién', { exact: true }).fill('Otro Destino');
  await page.getByRole('button', { name: 'Continuar' }).click();
  const second = await page.locator('.code').innerText();
  expect(second).not.toBe(first);
  await page.getByRole('button', { name: 'Proteger y compartir' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.locator('.code')).toHaveText(second);

  const verify = await verifierFor(page);
  const res = await checkCopy(await decode(one!), verify);
  expect(res.verdict).toBe('intact-yours');
  expect(res.entry?.recipient).toBe('Inmobiliaria Sol');

  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(
    page.getByText('Aún no has guardado ni compartido'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'No, volver' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tu copia está lista' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await page.getByRole('button', { name: 'Sí, empezar de nuevo' }).click();
  await expect(page.getByRole('button', { name: 'Hacer foto' })).toBeVisible();
});

test('the review step has a Volver button back to the framing', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ajusta las esquinas' }),
  ).toBeVisible();
});

test('the fields step previews both sides with the seal where it is put, and the copy checks out', async ({
  page,
}) => {
  await toReview(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Para qué y para quién' }),
  ).toBeVisible();
  const front = page.getByRole('button', { name: 'Anverso' });
  const back = page.getByRole('button', { name: 'Reverso' });
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await back.click();
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('Más opciones del sello').click();
  await expect(page.getByRole('button', { name: 'Con sello' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Abajo derecha' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.locator('.preview-canvas');
  const whiteShare = (corner: 'top' | 'bottom') =>
    canvas.evaluate((c: HTMLCanvasElement, where) => {
      const side = Math.round(c.width * 0.12);
      const y = where === 'top' ? 8 : c.height - side - 8;
      const data = c
        .getContext('2d')!
        .getImageData(c.width - side - 8, y, side, side).data;
      let white = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i]! > 240 && data[i + 1]! > 240) white++;
      return white / (data.length / 4);
    }, corner);
  expect(await whiteShare('bottom')).toBeGreaterThan(0.3);
  await page.getByRole('button', { name: 'Arriba derecha' }).click();
  await expect.poll(() => whiteShare('top')).toBeGreaterThan(0.3);
  expect(await whiteShare('bottom')).toBeLessThan(0.3);

  await page.getByLabel('Para qué', { exact: true }).fill('Banco');
  await page.getByLabel('Para quién', { exact: true }).fill('Caja Norte');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En una imagen' }).check();
  const [file] = await protect(page, 1);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, 'qr-top-right.jpg'), file!);
  }
  const res = await checkCopy(await decode(file!), await verifierFor(page));
  expect(res.verdict).toBe('intact-yours');
});

test('without the seal the copy keeps its code and Comprobar says so', async ({
  page,
}) => {
  await toReview(page, { seeds: [25, 26] });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText('Más opciones del sello').click();
  await page.getByRole('button', { name: 'Sin sello' }).click();
  await expect(
    page.getByText('no podrá decir si la han alterado'),
  ).toBeVisible();
  await expect(page.getByText('Esquina del sello')).toHaveCount(0);
  await page.getByLabel('Para qué', { exact: true }).fill('Banco');
  await page.getByLabel('Para quién', { exact: true }).fill('Caja Norte');
  await page.getByRole('button', { name: 'Continuar' }).click();
  const shown = await page.locator('.code').innerText();
  await page.getByRole('radio', { name: 'Las dos' }).check();
  await page.getByRole('radio', { name: 'En una imagen' }).check();
  const [file] = await protect(page, 1);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, 'qr-off.jpg'), file!);
  }
  const res = await checkCopy(await decode(file!), await verifierFor(page));
  expect(res.verdict).toBe('no-seal');
  expect(formatCode(res.code!)).toBe(shown);
  expect(res.entry).toMatchObject({ purpose: 'Banco' });
});
