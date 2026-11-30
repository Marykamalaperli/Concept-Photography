# RC.2 user experience verification

The candidate is pinned by the published `v1.0.0-rc.2` tag. Code was developed and checked on the feature branches, then integrated into `self-hosted-workspace-migration`. The checks used temporary SQLite databases and synthetic staff, assignments and payments. [Exact tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.2) · [Feature and integration records](BRANCH_TRACKER.md)

## Browser and document checks

- Chromium exercised both roles at 320, 375, 390, 768, 1024, 1440 and 1920 px in Light and Dark. The sweep included login, documents, delegated access, calendar, finance, notification, loading and error views, and offline recovery.
- Targeted keyboard checks verified drawer entry, Tab and Shift+Tab wrapping, Escape and overlay dismissal, focus return after closing My profile, and visible focus in forced colors. At a 640 px effective viewport, the attendance heading grew from 27 to 54 CSS pixels while the page remained within the viewport. The lunch action measured at least 44 px high on the phone layout.
- Appearance checks verified reload, a live system-theme change, and dark offline rendering. The guide retained progress and account isolation through completion, skipping and resuming. Opening the guide triggered zero geolocation calls.
- In Chromium, the phone flow exposed a simulated install prompt and a real waiting service worker. A modified form blocked reload. The offline cache held four public assets, and reconnecting returned to the signed-in workspace.
- Generated 11 synthetic A4 PDFs and sampled the finance and worksheet pages. The samples verified the logo, date and IST timestamp, page numbering, selected reporting periods and Indian currency. The employee project report excluded administrator payment details. The browser saves PDFs through its print dialog. Editable exports for finances and worksheets are Excel-compatible CSV.

## Performance and launcher

The local mobile and desktop Lighthouse audits each scored 100 for Performance, Accessibility, Best Practices and SEO. Largest Contentful Paint measured 0.9 s on mobile and 0.2 s on desktop. Both profiles cleared the cache lifetime, image delivery, network dependency tree and render-blocking checks.

The signed-in benchmark begins at form submission and ends when the primary dashboard panel becomes available. It alternates five runs per role and version in fresh Chromium contexts using copies of the same synthetic SQLite seed with 80 employees and 480 shoots. The design evidence includes both sets of raw samples, median startup, state and worksheet timings, and refreshed route timings. Office Wi-Fi and mobile-data timings are recorded during acceptance.

## Operations

The Node.js suite, dependency audit, Pages build and synthetic migration and restoration ran through `npm run verify:release`. The migration check matched two accounts and 60 minutes of attendance and reconciled 120,500 paise booked, 55,501 received and 1,999 spent. The restored copy reconciled to the same records.

The local browser and PDFs provide rehearsal evidence. Complete the Windows, trusted HTTPS, phone installation, real GPS and reminders, physical backup and restoration, VoiceOver or TalkBack, and approved financial reconciliation checks during office acceptance. [Office acceptance](PRODUCTION_ACCEPTANCE.md) · [Owner-approved cutover](PRODUCTION_CUTOVER.md)
