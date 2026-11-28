import {
  CodeTakenError,
  type KeyStore,
  type QrCodec,
  type Registry,
  type RegistryEntry,
} from '../../src/application/ports';
import type { Raster } from '../../src/domain/image/pixels';
import type { TextRasterizer } from '../../src/domain/watermark/layout';
import { createQrCodec } from '../../src/infrastructure/qr/qr-codec';

export function fakeKeyStore(): KeyStore {
  let pair: Promise<CryptoKeyPair> | undefined;
  const get = () =>
    (pair ??= crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
      'sign',
      'verify',
    ]) as Promise<CryptoKeyPair>);
  return {
    available: async () => true,
    alg: async () => 'Ed25519',
    async sign(data) {
      const { privateKey } = await get();
      return new Uint8Array(
        await crypto.subtle.sign('Ed25519', privateKey, data as BufferSource),
      );
    },
    async verify(data, sig) {
      const { publicKey } = await get();
      return crypto.subtle.verify(
        'Ed25519',
        publicKey,
        sig as BufferSource,
        data as BufferSource,
      );
    },
  };
}

export function fakeRegistry(): Registry {
  const entries = new Map<number, RegistryEntry>();
  return {
    add: async (e) => {
      if (entries.has(e.code)) throw new CodeTakenError();
      entries.set(e.code, e);
    },
    find: async (code) => {
      if (code === undefined || Number.isNaN(code))
        throw new TypeError('invalid key');
      return entries.get(code) ?? null;
    },
    list: async () => [...entries.values()],
    remove: async (code) => void entries.delete(code),
    clear: async () => entries.clear(),
  };
}

export const fakeQrCodec = (): QrCodec => createQrCodec();

export const fakeTextRasterizer: TextRasterizer = (r, runs, opacity) => {
  const data = new Uint8ClampedArray(r.data);
  for (const run of runs) {
    const w = run.text.length * 11 * run.scale;
    const h = 22 * run.scale;
    const x0 = Math.max(0, Math.floor(run.x));
    const y0 = Math.max(0, Math.floor(run.y));
    const x1 = Math.min(r.w, Math.ceil(run.x + w));
    const y1 = Math.min(r.h, Math.ceil(run.y + h));
    const keep = 1 - opacity * (1 - run.opacityJitter);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * r.w + x) * 4;
        data[i] = data[i]! * keep;
        data[i + 1] = data[i + 1]! * keep;
        data[i + 2] = data[i + 2]! * keep;
      }
    }
  }
  return { w: r.w, h: r.h, data } satisfies Raster;
};
