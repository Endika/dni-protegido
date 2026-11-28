import type { Box } from '../../domain/masking/boxes';

export type ZoneKey =
  | 'dates'
  | 'can'
  | 'signature'
  | 'birthDate'
  | 'photo'
  | 'idesp'
  | 'personalNumber'
  | 'authority'
  | 'mrz'
  | 'parents'
  | 'birthplace'
  | 'address'
  | 'custom';

export interface ZoneGroup {
  readonly key: ZoneKey;
  readonly ids: readonly string[];
  readonly covered: boolean;
  /** Position among the zones the user added, from 1. */
  readonly n: number | undefined;
}

export function zoneKeyOf(box: Box): ZoneKey {
  return box.zone === 'issueDate' || box.zone === 'expiryDate'
    ? 'dates'
    : box.zone;
}

/** One tag per zone; the dates share a tag and every added box has its own. */
export function zoneGroups(boxes: readonly Box[]): readonly ZoneGroup[] {
  const groups = new Map<string, { key: ZoneKey; boxes: Box[]; n?: number }>();
  let added = 0;
  for (const box of boxes) {
    const key = zoneKeyOf(box);
    const id = key === 'custom' ? box.id : key;
    const group = groups.get(id) ?? {
      key,
      boxes: [],
      ...(key === 'custom' ? { n: ++added } : {}),
    };
    group.boxes.push(box);
    groups.set(id, group);
  }
  return [...groups.values()].map((g) => ({
    key: g.key,
    ids: g.boxes.map((b) => b.id),
    covered: g.boxes.every((b) => b.on),
    n: g.n,
  }));
}

/** Zones that end up covered, in order of appearance. */
export function coveredZones(boxes: readonly Box[]): readonly ZoneKey[] {
  const keys = boxes.filter((b) => b.on).map(zoneKeyOf);
  return [...new Set(keys)];
}
