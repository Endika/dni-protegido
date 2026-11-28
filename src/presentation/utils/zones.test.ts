import { describe, expect, it } from 'vitest';
import { templateFor } from '../../domain/masking/templates';
import { addCustomBox, setCovered } from '../../domain/masking/boxes';
import { coveredZones, zoneGroups } from './zones';

const front = templateFor('dni4', 'front');

describe('zoneGroups', () => {
  it('groups both dates and the ghost date under one tag', () => {
    const dates = zoneGroups(front).find((g) => g.key === 'dates')!;
    expect(dates.ids).toEqual(['issueDate', 'expiryDate', 'issueDate-ghost']);
    expect(dates.covered).toBe(true);
  });

  it('shows the photo as not covered by default', () => {
    expect(zoneGroups(front).find((g) => g.key === 'photo')!.covered).toBe(
      false,
    );
  });

  it('shows the birth date as its own tag, not covered by default', () => {
    const birth = zoneGroups(front).find((g) => g.key === 'birthDate')!;
    expect(birth.ids).toEqual(['birthDate']);
    expect(birth.covered).toBe(false);
  });

  it('keeps each added box as its own numbered tag', () => {
    const rect = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
    const boxes = addCustomBox(addCustomBox(front, rect), rect);
    const custom = zoneGroups(boxes).filter((g) => g.key === 'custom');
    expect(custom.map((g) => g.n)).toEqual([1, 2]);
    expect(custom.map((g) => g.ids)).toEqual([['custom-1'], ['custom-2']]);
  });

  it('is not fully covered when only part of a group is on', () => {
    const half = setCovered(front, ['issueDate'], false);
    expect(zoneGroups(half).find((g) => g.key === 'dates')!.covered).toBe(
      false,
    );
  });
});

describe('coveredZones', () => {
  it('lists each covered zone once, in order', () => {
    expect(coveredZones(front)).toEqual(['signature', 'dates', 'can', 'idesp']);
  });
});
