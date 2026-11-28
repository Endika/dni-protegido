import {
  CodeTakenError,
  type Registry,
  type RegistryEntry,
} from '../../application/ports';
import { done, openDb, REGISTRY_STORE, request } from './idb';

const pick = (e: RegistryEntry): RegistryEntry => ({
  code: e.code,
  purpose: e.purpose,
  recipient: e.recipient,
  date: e.date,
  sides: e.sides,
  ...(e.document && { document: e.document }),
});

export function createIdbRegistry(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Registry {
  let db: Promise<IDBDatabase> | undefined;
  const store = async (mode: IDBTransactionMode) => {
    db ??= factory
      ? openDb(factory)
      : Promise.reject(new Error('indexedDB unavailable'));
    const tx = (await db).transaction(REGISTRY_STORE, mode);
    return { tx, store: tx.objectStore(REGISTRY_STORE) };
  };

  return {
    async add(e) {
      const { tx, store: s } = await store('readwrite');
      try {
        await request(s.add(pick(e)));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'ConstraintError') {
          throw new CodeTakenError();
        }
        throw err;
      }
      await done(tx);
    },
    async find(code) {
      const { store: s } = await store('readonly');
      const found = (await request(s.get(code))) as RegistryEntry | undefined;
      return found ?? null;
    },
    async list() {
      const { store: s } = await store('readonly');
      return (await request(s.getAll())) as RegistryEntry[];
    },
    async remove(code) {
      const { tx, store: s } = await store('readwrite');
      s.delete(code);
      await done(tx);
    },
    async clear() {
      const { tx, store: s } = await store('readwrite');
      s.clear();
      await done(tx);
    },
  };
}
