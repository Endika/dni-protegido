import type { Page } from '@playwright/test';

/** From the review of a single face, to the capture of the other one. */
export async function addOtherFace(page: Page) {
  await page
    .getByRole('button', {
      name: /^Añadir (el reverso|el anverso|la otra cara)$/,
    })
    .click();
}
