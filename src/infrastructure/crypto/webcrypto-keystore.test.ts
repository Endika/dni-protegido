import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createWebCryptoKeyStore, type KeySubtle } from './webcrypto-keystore';

const data = new TextEncoder().encode('seal bytes');
const noEd25519: KeySubtle = {
  generateKey: ((alg: { name: string }, ...rest: unknown[]) => {
    if (alg.name === 'Ed25519') return Promise.reject(new Error('unsupported'));
    return (crypto.subtle.generateKey as (...a: unknown[]) => unknown)(
      alg,
      ...rest,
    );
  }) as SubtleCrypto['generateKey'],
  sign: crypto.subtle.sign.bind(crypto.subtle),
  verify: crypto.subtle.verify.bind(crypto.subtle),
};

describe.each([
  ['Ed25519', crypto.subtle],
  ['P-256', noEd25519],
] as const)('keystore using %s', (alg, subtle) => {
  it('reports the algorithm, signs and verifies', async () => {
    const ks = createWebCryptoKeyStore(new IDBFactory(), subtle);
    expect(await ks.alg()).toBe(alg);
    const sig = await ks.sign(data);
    expect(sig).toHaveLength(64);
    expect(await ks.verify(data, sig)).toBe(true);
    expect(await ks.verify(new Uint8Array([1]), sig)).toBe(false);
  });

  it('persists the same non-extractable key across instances', async () => {
    const factory = new IDBFactory();
    const first = createWebCryptoKeyStore(factory, subtle);
    const sig = await first.sign(data);
    const second = createWebCryptoKeyStore(factory, subtle);
    expect(await second.verify(data, sig)).toBe(true);
    const db = await new Promise<IDBDatabase>((res) => {
      const r = factory.open('dni-protegido');
      r.onsuccess = () => res(r.result);
    });
    const stored = await new Promise<{ pair: CryptoKeyPair }>((res) => {
      const q = db.transaction('keys').objectStore('keys').get('pair');
      q.onsuccess = () => res(q.result);
    });
    expect(stored.pair.privateKey.extractable).toBe(false);
  });
});

describe('keystore concurrency', () => {
  it('lets every instance converge on the first stored key', async () => {
    const factory = new IDBFactory();
    const a = createWebCryptoKeyStore(factory, crypto.subtle);
    const b = createWebCryptoKeyStore(factory, crypto.subtle);
    const [sigA, sigB] = await Promise.all([a.sign(data), b.sign(data)]);
    const c = createWebCryptoKeyStore(factory, crypto.subtle);
    expect(await c.verify(data, sigA)).toBe(true);
    expect(await c.verify(data, sigB)).toBe(true);
  });
});

describe('keystore storage failure', () => {
  const failingAdd = (base: IDBFactory, failures: { left: number }) => {
    const wrapStore = (store: IDBObjectStore) =>
      new Proxy(store, {
        get(target, prop) {
          if (prop !== 'add')
            return (
              Reflect.get(target, prop).bind?.(target) ??
              Reflect.get(target, prop)
            );
          return (value: unknown, key?: IDBValidKey) => {
            if (failures.left-- <= 0) return target.add(value, key);
            const req = {
              error: new DOMException('full', 'QuotaExceededError'),
            } as IDBRequest;
            queueMicrotask(() =>
              req.onerror?.({ preventDefault() {} } as Event),
            );
            return req;
          };
        },
      });
    const wrapTx = (tx: IDBTransaction) =>
      new Proxy(tx, {
        get(target, prop) {
          if (prop === 'objectStore')
            return (n: string) => wrapStore(target.objectStore(n));
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
        set: (target, prop, value) => Reflect.set(target, prop, value),
      });
    const wrapDb = (db: IDBDatabase) =>
      new Proxy(db, {
        get(target, prop) {
          if (prop === 'transaction')
            return (...a: Parameters<IDBDatabase['transaction']>) =>
              wrapTx(target.transaction(...a));
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    return {
      open: (name: string, version?: number) => {
        const req = base.open(name, version);
        return new Proxy(req, {
          get: (t, p) =>
            p === 'result' ? wrapDb(t.result) : Reflect.get(t, p),
          set: (t, p, v) => Reflect.set(t, p, v),
        });
      },
    } as unknown as IDBFactory;
  };

  it('rejects when the key cannot be persisted and retries next time', async () => {
    const ks = createWebCryptoKeyStore(
      failingAdd(new IDBFactory(), { left: 1 }),
      crypto.subtle,
    );
    await expect(ks.sign(data)).rejects.toMatchObject({
      name: 'QuotaExceededError',
    });
    const sig = await ks.sign(data);
    expect(await ks.verify(data, sig)).toBe(true);
  });
});

describe('keystore availability', () => {
  it('is available with indexedDB and subtle', async () => {
    expect(
      await createWebCryptoKeyStore(
        new IDBFactory(),
        crypto.subtle,
      ).available(),
    ).toBe(true);
  });

  it('is unavailable without indexedDB, without subtle, or when open fails', async () => {
    const failing = {
      open: () => {
        throw new Error('private mode');
      },
    } as unknown as IDBFactory;
    expect(
      await createWebCryptoKeyStore(undefined, crypto.subtle).available(),
    ).toBe(false);
    expect(
      await createWebCryptoKeyStore(
        new IDBFactory(),
        null as never,
      ).available(),
    ).toBe(false);
    const erroring = {
      open: () => {
        const req = {} as IDBOpenDBRequest;
        queueMicrotask(() => req.onerror?.(new Event('error')));
        return req;
      },
    } as unknown as IDBFactory;
    expect(
      await createWebCryptoKeyStore(erroring, crypto.subtle).available(),
    ).toBe(false);
    expect(
      await createWebCryptoKeyStore(failing, crypto.subtle).available(),
    ).toBe(false);
  });
});
