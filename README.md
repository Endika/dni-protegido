# DNI protegido

Protege la foto de tu DNI o pasaporte antes de enviarla. Todo ocurre en tu móvil.

Offline PWA that covers the sensitive fields of a Spanish ID card (DNI 4.0, 3.0, 2.0) or passport, and lets you check a copy later to see if it is still the one you made. Unofficial tool: not affiliated with the Policía Nacional or the AEPD.

**Try it:** https://endika.github.io/dni-protegido/ (UI in es, gl, eu, ca)

![A synthetic card photographed on a table, and the copy the app exports: black and white, opaque boxes over the fields, a watermark with purpose, recipient and date, the copy code and the QR seal](.github/readme/antes-y-despues.jpg)

## What it does

- Finds the card in the photo, frames its corners and reads the text to place opaque boxes over the fields (not pixelation).
- One face or both, detected automatically. Black and white by default, colour on request.
- Visible watermark with purpose, recipient and date, plus a per-copy code `DP-XXXXXX`.
- A hidden code, the same as the visible one, spread over the whole image.
- Optional signed QR seal in any corner. «Comprobar una copia» verifies it.
- «Mis copias» keeps the registry of whom you gave each copy to, on this device only.

## Privacy, verifiable

- The CSP allows only the site's own origin (`connect-src 'self'`): see `index.html`, asserted in `tests/e2e/shell.spec.ts`.
- OCR (Tesseract) is self-hosted in `public/ocr`; nothing is fetched from a CDN.
- Images live in memory only. `tests/e2e/protect-flow.spec.ts` checks that, after «Empezar de nuevo», no image bytes remain in any storage.
- Airplane test: load the page once, switch to airplane mode, reload. `tests/e2e/offline.spec.ts` does it with the service worker.
- Stored on the device: the language, the registry and a non-extractable signing key.

## What each layer does not do

- **Watermark:** an AI can remove it, with more effort than a plain one.
- **Copy code:** names the copy in your registry; anyone can read it on the image and it proves nothing by itself.
- **Hidden code:** survives recompression and small crops; often not rotation or AI regeneration.
- **Seal:** only your phone can verify it; clearing browser data loses the key; heavy downscaling makes it unreadable.

## How the seal is checked

- The payload is signed with a key generated on the device (Ed25519, P-256 as fallback) that never leaves it.
- «Comprobar» reads the QR, verifies the signature and compares the image against the sealed one.
- Verdicts: intact and yours, yours but altered, invalid signature, no seal.

## Sources

The recommendations applied, with their dates, are listed in the app under «Fuentes».

## Development

```sh
npm ci
npm run dev        # copies the OCR assets, then Vite
npm run test:run   # unit tests
npm run e2e        # builds, previews and runs Playwright (E2E_PORT to change the port)
```

- Stack: Vite, TypeScript, vite-plugin-pwa, Vitest, Playwright.
- Icons and social image: `node scripts/generate-icons.mjs`.

## Licence

MIT.
