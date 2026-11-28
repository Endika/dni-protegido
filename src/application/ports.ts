import type { Raster } from '../domain/image/pixels';
import type { PayloadAlg } from '../domain/seal/alg';

export interface KeyStore {
  available(): Promise<boolean>;
  alg(): Promise<PayloadAlg>;
  sign(data: Uint8Array): Promise<Uint8Array>;
  verify(data: Uint8Array, sig: Uint8Array): Promise<boolean>;
}

export type RegistrySides = 'front' | 'back' | 'both';

export interface RegistryEntry {
  readonly code: number;
  readonly purpose: string;
  readonly recipient: string;
  readonly date: string;
  readonly sides: RegistrySides;
  /** Absent in copies made before passports existed: those are DNIs. */
  readonly document?: 'dni' | 'passport';
}

/** Thrown by Registry.add when the code already belongs to another copy. */
export class CodeTakenError extends Error {
  constructor() {
    super('code already registered');
    this.name = 'CodeTakenError';
  }
}

export interface Registry {
  add(e: RegistryEntry): Promise<void>;
  find(code: number): Promise<RegistryEntry | null>;
  list(): Promise<readonly RegistryEntry[]>;
  remove(code: number): Promise<void>;
  clear(): Promise<void>;
}

export interface PixelBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface QrCodec {
  draw(payload: Uint8Array, side: number): Raster;
  /** The payload and the square, in pixels of `r`, where the code was found. */
  read(r: Raster): { bytes: Uint8Array; box: PixelBox } | null;
}
