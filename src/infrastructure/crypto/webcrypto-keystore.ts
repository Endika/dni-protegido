import type { KeyStore } from '../../application/ports';
import type { PayloadAlg } from '../../domain/seal/alg';
import { done, KEYS_STORE, openDb, request } from '../storage/idb';

export type KeySubtle = Pick<SubtleCrypto, 'generateKey' | 'sign' | 'verify'>;

interface StoredPair {
  readonly alg: PayloadAlg;
  readonly pair: CryptoKeyPair;
}

const PAIR_KEY = 'pair';

const ALGORITHMS = {
  Ed25519: { gen: { name: 'Ed25519' }, use: { name: 'Ed25519' } },
  'P-256': {
    gen: { name: 'ECDSA', namedCurve: 'P-256' },
    use: { name: 'ECDSA', hash: 'SHA-256' },
  },
} as const;

async function generate(subtle: KeySubtle): Promise<StoredPair> {
  for (const alg of ['Ed25519', 'P-256'] as const) {
    try {
      const pair = (await subtle.generateKey(ALGORITHMS[alg].gen, false, [
        'sign',
        'verify',
      ])) as CryptoKeyPair;
      return { alg, pair };
    } catch (e) {
      if (alg === 'P-256') throw e;
    }
  }
  throw new Error('unreachable');
}

export function createWebCryptoKeyStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
  subtle: KeySubtle | null = globalThis.crypto?.subtle ?? null,
): KeyStore {
  let loaded: Promise<StoredPair> | undefined;

  const load = (): Promise<StoredPair> => {
    loaded ??= (async () => {
      const db = await openDb(factory!);
      const read = db.transaction(KEYS_STORE, 'readonly');
      const existing = (await request(
        read.objectStore(KEYS_STORE).get(PAIR_KEY),
      )) as StoredPair | undefined;
      if (existing) return existing;
      const fresh = await generate(subtle!);
      const write = db.transaction(KEYS_STORE, 'readwrite');
      const adding = write.objectStore(KEYS_STORE).add(fresh, PAIR_KEY);
      const lost = new Promise<boolean>((resolve, reject) => {
        adding.onerror = (ev) => {
          if (adding.error?.name !== 'ConstraintError') {
            reject(adding.error);
            return;
          }
          ev.preventDefault();
          resolve(true);
        };
        adding.onsuccess = () => resolve(false);
      });
      if (!(await lost)) {
        await done(write);
        return fresh;
      }
      const winner = db.transaction(KEYS_STORE, 'readonly');
      return (await request(
        winner.objectStore(KEYS_STORE).get(PAIR_KEY),
      )) as StoredPair;
    })();
    loaded.catch(() => (loaded = undefined));
    return loaded;
  };

  return {
    async available() {
      if (!factory || !subtle) return false;
      try {
        (await openDb(factory)).close();
        return true;
      } catch {
        return false;
      }
    },
    async alg() {
      return (await load()).alg;
    },
    async sign(data) {
      const { alg, pair } = await load();
      const sig = await subtle!.sign(
        ALGORITHMS[alg].use,
        pair.privateKey,
        data as BufferSource,
      );
      return new Uint8Array(sig);
    },
    async verify(data, sig) {
      const { alg, pair } = await load();
      return subtle!.verify(
        ALGORITHMS[alg].use,
        pair.publicKey,
        sig as BufferSource,
        data as BufferSource,
      );
    },
  };
}
