import type { Page } from '@playwright/test';

/** From the review of a single face, to the capture of the other one. */
export async function addOtherFace(page: Page) {
  await page
    .getByRole('button', {
      name: /^Añadir (el reverso|el anverso|la otra cara)$/,
    })
    .click();
}

/** Fails the text engine at once, for the tests that are not about reading: on a synthetic card it takes seconds and finds nothing. */
export async function skipReading(page: Page) {
  await page.context().route('**/ocr/**', (route) => route.abort());
}
