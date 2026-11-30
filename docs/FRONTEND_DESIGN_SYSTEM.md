# Concept Photography frontend design system

## Creative direction

Concept Photography uses the signature black and yellow of its original logo. Light mode pairs white records with an off-white canvas and black navigation. Dark mode uses a deep black canvas and charcoal surfaces. Both modes use yellow for primary actions and selected navigation. Thin rules, aligned numbers and date groups keep schedules and records readable. The original studio photograph and small company logo anchor sign-in.

## Skills and resources

| Resource | How it informed the work |
| --- | --- |
| Cloud Environment Desktop | Read the skill guidance. Used actual rendered pages for visual inspection and Playwright for repeatable captures, viewport sweeps and flows. Captures contain synthetic accounts and records. |
| Cloud Environment Runtime | Read the skill and its repository reference. Verified the repository, branch and baseline checkout, used isolated local servers, avoided reserved ports and delivered evidence via workspace files. |
| Playwright, Chromium and axe-core | Reused the available local tools for viewport, keyboard, performance and accessibility checks. These tools are outside the workspace's runtime dependency tree. |
| Repository fixtures and prior verification | Used `scripts/demo.js`, the existing workflow rehearsal, the production acceptance checklist and the prior performance report as the baseline. |
| Existing assets and local dependencies | Reused the original company artwork, sign-in photograph and local Lucide icons, and installed the owner-supplied NOHEMI variable font. |

The cloud skill catalog and executor skills were checked, along with repository and parent instructions. The available cloud catalog listed runtime, desktop and environment onboarding. The last one covers environment setup. The executor had no skills and the checkout had no applicable AGENTS.md. The specifically named frontend design, UI/UX, design system, impeccable, Playwright and accessibility skill packages were unavailable. Playwright and axe-core tooling was available and used directly. The design uses the supplied font and existing artwork and dependencies.

## Color and typography

| Role | Token or value | Use |
| --- | --- | --- |
| Signature | `--brand-black: #000000`, `--brand-yellow: #fcd901` | Black sampled from opaque wordmark pixels in `concept-logo.png`. Yellow sampled from opaque mark pixels in that logo and `brand-mark.png`. |
| Light surfaces | `--paper: #f5f5f5`, `--white: #ffffff`, `--stroke: #dadada`, `--ink: #141414` | Canvas, panels, dividers and text. |
| Dark surfaces | `--paper: #101010`, `--white: #1c1c1c`, `--surface-tint: #242424`, `--ink: #f4f4f4` | Canvas, panels, secondary panels and text. |
| Actions | `--action` and `--nav-selected` | Signature yellow with black labels. Light buttons have a defined border. Dark links and focus can use yellow against charcoal. |
| Semantic states | Green, amber, red and neutral | Text labels accompany status color. |
| Charts | Black and yellow on light. Yellow and light gray on dark. | The second series has a dashed outline. Legends and value tables identify both series. |

NOHEMI is the primary family, from the main headings to form controls, charts and paper reports. The variable face provides weights 100–900 through one request. Body copy uses 400, navigation 500, actions 600, and headings and statistics use 700–800. The fallback chain covers unsupported glyphs such as the Indian rupee sign. The public launcher uses the device's native fonts within the supplied license's redistribution limits. [Font and license details](FONT_LICENSES.md)

The spacing scale uses 4, 8, 12, 16, 24 and 32 px. Most surfaces use a 6 px corner radius and thin dividers. Use grouped rows and open space. Dialog elevation marks the active interaction layer.

## Component and layout patterns

- The login and launcher share a two-panel composition. The existing photograph receives a large crop on wide screens and a short header on mobile. The sign-in action and labelled inputs remain directly visible.
- The desktop sidebar groups authorized routes by purpose. Breadcrumbs show the section. On mobile, a bottom dock exposes the three most common role actions and a drawer provides the full workspace. The dock accounts for device safe areas. Escape closes the drawer and returns focus.
- The administrator dashboard uses a single ruled summary strip, a dated shoot agenda, a separate review inbox, a duty register, and month-to-date cash. On smaller screens the inbox comes first.
- The employee dashboard anchors on the live clock, verified site, progress toward the day’s work target, and work priorities. Flexible assignments are identified explicitly. Footage responsibilities appear when relevant to the signed-in account.
- Day-to-day and weekly planning use date-grouped rows. Unscheduled and postponed work have explicit labels. On desktop the month grid limits crowded cells to two events and a link to all bookings on that date. At 720 px and below, the grouped agenda is the default surface.
- Finance, revenue and worksheets use a shared comparison chart for paired values or meaningful short lists. It keeps a zero baseline, shows scale ticks and a legend, exposes exact values in a keyboard-accessible table and keeps net cash signed. Full finance and worksheet exports retain their existing formats.
- Employee and client directories, project files, attendance, payroll and audit history use registers or data tables. Tables may scroll within a labelled region. The surrounding page fits the viewport.
- Task details, profile, attachments, approval decisions and settings use a consistent dialog and action treatment. Settings and permission forms use explicit labels. Pending, unsuccessful, offline and empty states provide a next action when one is available.

## Accessibility and responsive review

Use native controls, focus indicators, semantic headings and named table regions. Pair color with text. Make touch actions at least 44 px high for primary clock and dock controls. Dialogs use bounded heights and return focus after Escape. The design uses no decorative motion and respects reduced-motion preferences. Charts offer labelled values directly without hover.

Checked viewport widths are 320, 375, 390, 768, 1024, 1440 and 1920 px. Those checks use Chromium and synthetic records. Operating-system screen readers, live camera and GPS behavior on staff phones, and office network latency remain part of controlled office acceptance. [Office acceptance](PRODUCTION_ACCEPTANCE.md)

## Visual review

The original Studio Ledger design evidence opens with `DESIGN_REVIEW.html` and contains the `before`, `iteration-1` and `after` folders, browser and Lighthouse reports, and a matched sign-in benchmark. The baseline is commit `ada6b2f` and the records are synthetic. The demo was expanded to include bookings on the current studio day so the final agenda also exercises populated rows. Matched dashboard captures use identical fixture data for both versions.

| View | Before | After |
| --- | --- | --- |
| Sign-in and launcher | Small logo over an equal split, rounded shell and key tile above the action | More room for the photograph, a small corner logo, and a quieter form |
| Admin dashboard | Separate metric cards and an ungrouped list of links | A ruled summary, today's bookings, a review inbox, and grouped navigation |
| Employee phone view | Work controls within scrolled content and a one-row cluster of break actions | Thumb navigation, hourly progress, and a two-column break control layout |
| Shoot calendar | Seven compressed columns on phones | Native chronological agenda on narrow screens and a capped month grid on desktop |
| Finance, worksheet and revenue | Repetitive rows for trends and large detail blocks | Scaled comparisons, exact-value tables and independent reporting sections |

The intermediate captures showed cramped break controls and a large full-width location panel. The next visual pass spaced the break buttons, grouped GPS feedback, reduced the location panel to a concise horizontal section, and separated the notification inbox from device settings. [Development and verification report](FINAL_DEVELOPMENT_REPORT.md)

## Appearance, guidance and paper reports

- Light and Dark share the signature action colors and black navigation. System default follows the device setting until the user selects a fixed appearance. The self-hosted sign-in, workspace and offline screen share appearance preferences.
- Optional setup uses the same panels and action spacing as employee views. Help keeps onboarding and phone installation guidance available from the sidebar. Write instructions for the step the employee can take and disclose location interruptions where they apply.
- The notification feed uses stable operational categories, text labels for state and contextual actions. It uses the same alert and action colors as the rest of the workspace.
- The mobile navigation drawer contains keyboard focus until it closes. Active links retain their visible label and state. Narrow clock and guide actions have touch targets of at least 44 px. Focus indicators retain visibility in forced-colors mode.
- Branded reports print on white A4 paper with black NOHEMI text, a thin yellow rule, the Concept mark, reporting period, IST generation time, repeated table headings and page numbering in supported browsers. Finance numbers use aligned Indian currency and worksheet columns split over companion tables.

[Theme and mobile verification](UX_RELEASE_VERIFICATION.md)
