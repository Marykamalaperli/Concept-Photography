# NOHEMI typography and license

Concept Photography uses the original `Nohemi-VF-BF6438cc58ad63d.ttf` from the owner-supplied `Nohemi-Font-Family.zip`. The file identifies the family as Nohemi, version 1.000, by Rajesh Rajput. Its weight axis runs from 100 to 900. It is 89,784 bytes and its SHA-256 is `499da68f55810a2dac6bc55dbdb10d585001f09a6afa2e83b10bfd7cfeef4d6e`.

The font's embedded license grants free personal and commercial use, requires written permission before modifying the font files, and reserves other rights. Its OpenType embedding flag is set to Preview & Print. The workspace serves the unmodified file from its own origin, and browser-generated read-only paper reports use Preview & Print embedding. The material supplied with the font does not explicitly grant public redistribution. Keep the ZIP and installed binary in authorized local storage. The repository and public GitHub Pages build exclude both. The public launcher uses the device's system typeface until public redistribution permission is confirmed. Review the original license for any other distribution. The authentic logo artwork is unchanged.

## Install on a reviewed checkout

Install dependencies and run the command from the repository root before starting either the temporary rehearsal or the approved workspace service.

```powershell
npm.cmd ci
npm.cmd run install:font -- "C:\path\Nohemi-Font-Family.zip"
npm.cmd run install:font -- --check
```

On Linux or macOS use `npm` and pass the local archive path. The installer reads the one expected ZIP entry and verifies its digest before writing it to `public/fonts/nohemi/Nohemi-VF-BF6438cc58ad63d.ttf`. Restart the server after a new install. The server reports a missing or invalid font during startup. Keep the original archive available to reinstall the file when preparing a fresh checkout or disaster recovery environment. [Windows installation](INSTALLATION.md)

## Verify an installed workspace

The earlier verified checkout had no NOHEMI font binary, no NOHEMI face registration and active Inter, Manrope and system font declarations. Browser reloads alone could not change the rendered font. The optional same-origin stylesheet registration now supplies `--font-primary` to the workspace, native form controls, offline screen and reports. The normal fallback chain supplies unsupported characters, including the Indian rupee sign. Assets cached for the offline screen are refreshed by the new service worker when its normal update flow is accepted. Employee queues and unsaved-work protection are preserved.

1. Open Developer Tools on the self-hosted sign-in page. Reload with the Network panel open and find the exact TTF URL. Expect HTTP 200, content type `font/ttf` and no decode or CSP errors.
2. In the console, run `await document.fonts.load('400 16px Nohemi', 'Concept Photography')`. Expect a loaded Nohemi face with weight range `100 900`. In Chrome's Elements panel, inspect **Computed → Rendered Fonts** on a heading, label and table cell. Expect Nohemi for characters in the supplied font.
3. Generate an A4 payslip or attendance report. Check that the logo, dates, currency and table text render legibly. The browser waits for the print face and logo before opening the print dialog.
