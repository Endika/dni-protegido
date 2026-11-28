import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { CodeTakenError, type RegistryEntry } from '../../application/ports';
import { createIdbRegistry } from './idb-registry';

const entry = (code: number): RegistryEntry => ({
  code,
  purpose: 'alquiler',
  recipient: 'Inmobiliaria Sol',
  date: '26/11/2026',
  sides: 'both',
});

describe('idb registry', () => {
  it('adds, finds, lists, removes and clears', async () => {
    const reg = createIdbRegistry(new IDBFactory());
    expect(await reg.find(1)).toBeNull();
    await reg.add(entry(1));
    await reg.add(entry(2));
    expect(await reg.find(1)).toEqual(entry(1));
    expect(await reg.list()).toEqual([entry(1), entry(2)]);
    await reg.remove(1);
    expect(await reg.list()).toEqual([entry(2)]);
    await reg.clear();
    expect(await reg.list()).toEqual([]);
  });

  it('rejects a second entry with the same code and keeps the first', async () => {
    const reg = createIdbRegistry(new IDBFactory());
    await reg.add(entry(1));
    const taken = await reg
      .add({ ...entry(1), sides: 'front' })
      .catch((e: unknown) => e);
    expect(taken).toBeInstanceOf(CodeTakenError);
    expect(taken).toMatchObject({
      name: 'CodeTakenError',
      message: 'code already registered',
    });
    expect(await reg.list()).toEqual([entry(1)]);
  });

  it('stores exactly the metadata fields and no binary data', async () => {
    const factory = new IDBFactory();
    const reg = createIdbRegistry(factory);
    const polluted = {
      ...entry(7),
      pixels: new Uint8ClampedArray(4),
      blob: new ArrayBuffer(8),
    } as RegistryEntry;
    await reg.add(polluted);
    const db = await new Promise<IDBDatabase>((res) => {
      const r = factory.open('dni-protegido');
      r.onsuccess = () => res(r.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((res) => {
      const q = db.transaction('registry').objectStore('registry').getAll();
      q.onsuccess = () => res(q.result);
    });
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual([
      'code',
      'date',
      'purpose',
      'recipient',
      'sides',
    ]);
    for (const v of Object.values(rows[0]!)) {
      expect(
        ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Blob,
      ).toBe(false);
    }
  });
});
