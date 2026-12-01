# Concept Photography branch tracker

`main` holds approved production releases. `self-hosted-workspace-migration` combines verified work for office rehearsal. The verified starting point for this sequence is `358459aa07b535896e71332a8d6837c42ddbd6c9`. Each phase starts at the last integration commit once its Linux and Windows checks pass.

| Phase and branch | Objective | Starting commit | Latest commit | Status | Evidence and outstanding work |
| --- | --- | --- | --- | --- | --- |
| 1 · `feature/final-code-review` | Review core workflows, correct defects and enable feature CI | `358459a` | `f27873bea8fa861e8eca54dd0b4343604f9c963c` | Integration Verified | Date-scoped work periods and worksheet filters that survive an asynchronous refresh. [Feature diff](https://github.com/Marykamalaperli/Concept-Photography/compare/358459a...f27873b) |
| 2 · `feature/windows-setup-wizard` | Guided installation, startup and beginner instructions | `f0bd6fdb36859e145ec43fd3bd5f4bc03ee1574f` | `0ff3ca1e2e7712ca52584f6496dcf0b84a02e986` | Integration Verified | Guided setup and isolated Windows configuration test. Device checks remain part of office acceptance. [Windows quick start](../START_HERE.md) |
| 3 · `feature/security-hardening` | Authorization, employee privacy and negative tests | `0fa1735d2c575ff22fb3299a0ed4d31d756f7664` | `1d87b7aa0e4dad0dd7e64529664df742d003eb9f` | Integration Verified | Location disclosure and cross-account verification. [Operations and security](OPERATIONS.md) |
| 4 · `feature/server-reliability` | Recovery, maintenance, logs and safe updates | `a57629b8c0b13e1fdce6dc6e0ae7b2f8d4a196b2` | `4d61adac849c507f7c3e26dc0abe180ea386b0de` | Integration Verified | Controlled shutdown and rollback after failed dependency installation. [Recovery procedures](OPERATIONS.md#backup-and-recovery) |
| 5 · `feature/migration-rehearsal` | Synthetic legacy export, reconciliation and recovery exercise | `38356f5e2a149c7c673ffba3bb01ae68fba7d8f5` | `97e826b6c5def57833062b3fa27df30ab75d4901` | Integration Verified | Dry run, import, reconciliation and restore produced matching aggregate evidence. [Migration guide](MIGRATION.md) |
| 6 · `feature/release-candidate` | Final verification, release notes and office acceptance | `8c24fab8a82ddf53ebb91afffbd5bb362f25dcce` | [Feature head](https://github.com/Marykamalaperli/Concept-Photography/commits/feature/release-candidate/) | Integration Verified when the candidate is tagged | [Release notes](RELEASE_NOTES.md) · [Office acceptance](PRODUCTION_ACCEPTANCE.md) |

## Integration record

| Feature | Test status | Pull request | Merge status | Integration commit and evidence |
| --- | --- | --- | --- | --- |
| Final code review | 37 tests passed and 51 axe views had zero violations. [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46144819933) | GitHub API blocked creation | Normal merge after confirming applicable rules | `f0bd6fdb36859e145ec43fd3bd5f4bc03ee1574f` · 37 tests and browser workflow passed. [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46144964518) |
| Windows setup wizard | 37 Linux tests and 38 Windows tests, including the wizard. [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46145872904) | GitHub API blocked creation | Normal merge after confirming applicable rules | `0fa1735d2c575ff22fb3299a0ed4d31d756f7664` · Regression and browser workflow passed. [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46146034163) |
| Security hardening | 38 Linux and 39 Windows tests. Authorization and GPS disclosure assertions passed. [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46146319773) | GitHub API blocked creation | Normal merge after confirming applicable rules | `a57629b8c0b13e1fdce6dc6e0ae7b2f8d4a196b2` · Regression and browser workflow passed. [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46146442283) |
| Server reliability | 38 Linux and 40 Windows tests. Verified POSIX restart and simulated Windows rollback. [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46146773137) | GitHub API blocked creation | Normal merge after confirming applicable rules | `38356f5e2a149c7c673ffba3bb01ae68fba7d8f5` · Regression and browser workflow passed. [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46146892420) |
| Migration rehearsal | 39 Linux and 41 Windows tests. Synthetic proof matched before and after integration. [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46147151180) | GitHub API blocked creation | Normal merge after confirming applicable rules | `8c24fab8a82ddf53ebb91afffbd5bb362f25dcce` · Regression, browser workflow, and synthetic reconciliation passed. [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46147264012) |
| Release candidate | Exact feature and integration checks. [Feature Actions](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Afeature%2Frelease-candidate) · [Integration Actions](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration) | [Compare](https://github.com/Marykamalaperli/Concept-Photography/compare/self-hosted-workspace-migration...feature/release-candidate?expand=1) | Candidate tag records the reviewed merge | [Exact integration commit](https://github.com/Marykamalaperli/Concept-Photography/commit/v1.0.0-rc.1) |

## Review and integration

1. Fetch the remote, confirm a clean checkout and fast-forward the local integration branch. Start or resume only the phase’s dedicated feature branch.
2. Run the relevant local tests, push the branch, and confirm the Linux and Windows jobs at its exact head. Use synthetic data to test migration, access, attendance and finance. Check the browser when a workflow or rendering can change.
3. Open a pull request into `self-hosted-workspace-migration`. Record the objective, changes, affected paths, data and security impact, test results, remaining checks, and rollback in the review. If pull request access is unavailable, record the comparison and follow the repository’s review requirements before integration.
4. After integration, confirm the merge SHA, repeat the full regression and applicable browser checks, and verify both Actions jobs for the integrated commit before creating the next branch.
5. Keep feature branches through release acceptance. Production release requires the studio owner’s explicit approval and checked office acceptance results.

## Recommended GitHub protections

Configure these only with repository-owner approval. Require a pull request and an appropriate reviewer on both long-lived branches. Require `checks (ubuntu-latest)` and `checks (windows-latest)` and require the branch to be current before merging. The Ubuntu job includes the dependency audit. Restrict force-push and deletion. Keep Pages publication as a manual approval on `main` following the approved HTTPS and data cutover. [Current GitHub rulesets](https://github.com/Marykamalaperli/Concept-Photography/rules)

## Production handover documentation

`docs/production-cutover-handover` starts at the tagged integration `595603b1a656d8ffd5262d26b2269bdd581d118a`. It documents the physical rehearsal, deployment transition, production cutover and rollback. `v1.0.0-rc.1` remains the code reference for the office rehearsal. [Handover](PRODUCTION_HANDOVER.md) · [Documentation branch](https://github.com/Marykamalaperli/Concept-Photography/tree/docs/production-cutover-handover) · [Branch checks](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Adocs%2Fproduction-cutover-handover)

## Optional workspace improvements for v1.0.0-rc.2

Feature branches started from the latest integrated release work. This workspace’s GitHub GraphQL access prevented pull request creation. The comparisons document the review, and applicable integration-branch rules were checked before each normal merge. CI runs used Ubuntu and Windows.

| Feature branch | Feature comparison | Two-platform feature CI | Integration and evidence |
| --- | --- | --- | --- |
| `feature/workspace-theme-system` | [Diff](https://github.com/Marykamalaperli/Concept-Photography/compare/27b0d729ba89b1785bfcd0020ed380fac12cce9b...d563fc0857dc3bf326f1806587cb236acdf3e97a) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46363050916) | `991c30671eac49b0af154b6b4ea63b3c9c07ce0d` · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46363282121) |
| `feature/employee-onboarding` | [Diff](https://github.com/Marykamalaperli/Concept-Photography/compare/991c30671eac49b0af154b6b4ea63b3c9c07ce0d...0ef23a70dfd30b5f835d0f2ec24c9c4cab3fd188) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46364085146) | `40b70417e571ae1c1fcd0f3e69e174290873df29` · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46364323265) |
| `feature/pwa-experience` | [Diff](https://github.com/Marykamalaperli/Concept-Photography/compare/40b70417e571ae1c1fcd0f3e69e174290873df29...ac87bcd18078f3dcfc3047e12ded316eb4e19924) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46364642623) | `4840782800841694e2c1639b89b3ecf2e3568ab7` · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46364845988) |
| `feature/branded-report-design` | [Diff](https://github.com/Marykamalaperli/Concept-Photography/compare/4840782800841694e2c1639b89b3ecf2e3568ab7...ba36f961376576768847151740c921f2613870ef) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46365221084) | `964222dcf6d1f986e97155dfd796e3bee15f7c19` · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46365516417) |
| `feature/notification-experience` | [Diff](https://github.com/Marykamalaperli/Concept-Photography/compare/964222dcf6d1f986e97155dfd796e3bee15f7c19...f70591e19f9253213d43c1c1ced1079515965e94) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46366003602) | `623466cc889b400b5e997075076a930342574774` · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46366266113) |
| `feature/final-ux-accessibility` | [Feature comparison](https://github.com/Marykamalaperli/Concept-Photography/compare/623466cc889b400b5e997075076a930342574774...feature/final-ux-accessibility) | [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Afeature%2Ffinal-ux-accessibility) | [Exact tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.2) · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration) |

The release evidence includes both appearance modes, mobile navigation and reports, the public launcher audit and signed-in timing. [UX verification](UX_RELEASE_VERIFICATION.md)

## Confidential analytics for RC.3

| Branch | Starting point | Review and verification | Integration |
| --- | --- | --- | --- |
| `feature/confidential-admin-analytics` | `008553d572bc6785ccdc42eb804a2d4dcaae02b6` | [Feature comparison](https://github.com/Marykamalaperli/Concept-Photography/compare/008553d572bc6785ccdc42eb804a2d4dcaae02b6...feature/confidential-admin-analytics) · [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Afeature%2Fconfidential-admin-analytics) | [RC.3 candidate](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.3) · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration) |

The feature verifies workspace role boundaries with synthetic administrator, employee and delegated reviewer accounts. Rehearse physical office checks using the pinned candidate before scheduling production cutover. [Security and role checks](SECURITY_AUDIT.md#confidential-employee-insights) · [Office acceptance](PRODUCTION_ACCEPTANCE.md)

## Signature branding and NOHEMI for RC.3

| Branch | Starting point | Review and verification | Integration |
| --- | --- | --- | --- |
| `feature/black-yellow-brand-design` | `29456d465582c351dc48002e5a4efad64088e2a8` | [Feature comparison](https://github.com/Marykamalaperli/Concept-Photography/compare/29456d465582c351dc48002e5a4efad64088e2a8...feature/black-yellow-brand-design) · [Feature CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Afeature%2Fblack-yellow-brand-design) | [RC.3 candidate](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.3) · [Integration CI](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration) |

The branch builds on the verified confidential analytics integration. It carries forward theme and print improvements from the earlier design prototype and uses the sampled original signature colors. The font binary is installed locally from the owner's archive. [Design system](FRONTEND_DESIGN_SYSTEM.md) · [Font license](FONT_LICENSES.md)


## Production accounts for RC.4

| Branch | Starting point | Review and verification | Integration |
| --- | --- | --- | --- |
| `feature/production-account-management` | `37190fdf8208c293d318991f650b129d8c5c32d8` | [Feature comparison](https://github.com/Marykamalaperli/Concept-Photography/compare/37190fdf8208c293d318991f650b129d8c5c32d8...feature/production-account-management) · [Feature checks](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Afeature%2Fproduction-account-management) | [RC.4 tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.4) · [Development checks](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration) |
