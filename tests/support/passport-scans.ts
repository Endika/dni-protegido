import { detectCards } from '../../src/domain/geometry/detect-card';
import {
  a4TwoPassports,
  onDarkTable,
  type PassportSheet,
  type SpreadSpec,
} from './passport-sheet';

/** Drawing an A4 sheet and finding its pages takes seconds, so the tests that look at the same one share it. */
const memo = <T>(make: (specs?: readonly SpreadSpec[]) => Promise<T>) => {
  const made = new Map<string, Promise<T>>();
  return (specs?: readonly SpreadSpec[]) => {
    const key = JSON.stringify(specs ?? 'default');
    const result = made.get(key) ?? make(specs);
    made.set(key, result);
    return result;
  };
};
const withPages = (sheet: PassportSheet) => ({
  sheet,
  found: detectCards(sheet.raster, 'passport'),
});
const drawn = memo(a4TwoPassports);
export const flatbed = memo(async (specs) => withPages(await drawn(specs)));
export const darkTable = memo(async (specs) =>
  withPages(onDarkTable(await drawn(specs))),
);
