# GitHub workflow transition

Perform the production actions in this document only during the owner-approved change window. Preserve the deployed legacy application and Supabase project for rollback. [Cutover sequence](PRODUCTION_CUTOVER.md) · [Rollback](PRODUCTION_ROLLBACK.md)

## What changes between the live branch and the reviewed release

| Workflow | Live `main` at `cd7f077` | Verified release `595603b` |
| --- | --- | --- |
| `.github/workflows/pages.yml` | Pushes to `main` and manual dispatch can build and deploy Pages. It builds the legacy hosted app when `USE_SUPABASE=1` and `WORKSPACE_URL` is empty. | File removed. |
| `.github/workflows/supabase.yml` | Pushes to `main` that match the workflow or hosted configuration, migration and function paths can start the workflow. It can apply database migrations, deploy the Edge Function, and update notification dispatch. It also supports manual dispatch. | File removed. |
| `.github/workflows/checks.yml` | Absent. | Pull requests and the configured branch pushes run Ubuntu and Windows verification with `contents: read`. |
| `.github/workflows/publish-launcher.yml` | Absent. | **Publish approved office launcher** uses manual dispatch. The build requires `refs/heads/main`, a true `cutover_verified` input and a nonempty `WORKSPACE_URL`. The publication job depends on the build and uses the `github-pages` environment. |

Recheck the actual refs and workflow file diff before the window. Use the full proposed development head approved by the owner. The first diff shows the production transition. The second shows the proposed tree against the verified candidate. The handover changes only documentation. An application or workflow change beyond the verified tree requires its own reviewed release decision. [Release workflow diff](https://github.com/Marykamalaperli/Concept-Photography/compare/cd7f077fef5d65a495373273c93f4acf3467af61...595603b1a656d8ffd5262d26b2269bdd581d118a) · [Manual launcher workflow](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/.github/workflows/publish-launcher.yml)

```powershell
git fetch origin main self-hosted-workspace-migration
git ls-remote origin refs/heads/main refs/heads/self-hosted-workspace-migration 'refs/tags/v1.0.0-rc.1^{}'
$live = 'PASTE_CURRENT_REVIEWED_MAIN_SHA'
$approved = 'PASTE_OWNER_APPROVED_DEVELOPMENT_SHA'
git diff --name-status $live $approved -- .github/workflows
git diff --name-status 595603b1a656d8ffd5262d26b2269bdd581d118a $approved
```

Before the window, record the currently deployed Pages run ID and origin, Pages source and any custom domain, previous `WORKSPACE_URL` setting, and legacy workflow states. Retain an approved static copy of the working launcher or rehearse a verified alternative entry point. An Actions artifact can expire, so verify recovery independently. Confirm that authorized users can reach the office HTTPS URL directly if a launcher fails, and that a rehearsed Pages-only restore or alternate route can reach the legacy service. [Launcher recovery](PRODUCTION_ROLLBACK.md#github-pages-publication-failure)

## Disable and drain before the production merge

1. Assign one GitHub operator to coordinate the window. Ask other operators to avoid dispatching, rerunning or approving legacy deployments during it.
2. In **Actions**, open **Deploy GitHub Pages** and **Deploy Supabase backend**. Use each workflow’s menu to **Disable workflow**. Confirm both states. A workflow disable leaves the deployed website and database available. It does not stop a job that has already started or the hosted cron scheduler.
3. Check all legacy runs and environment approvals across refs. For each noncompleted run, record the run ID, ref, SHA and stage. Cancel runs that are queued, waiting for approval, or confirmed to be before external writes. For a job in an unknown or write-capable stage, hold the cutover. Let the designated operator inspect the job and safely drain it or complete incident assessment. Investigate any change to production before relying on a prior backup or export.
4. Proceed only when both workflows are manually disabled, neither has a noncompleted run, and no legacy production approval is pending. Check again immediately before the merge. Any newly found run or uncertain database write pauses the cutover.

An authorized repository operator may use GitHub CLI from PowerShell instead of the workflow menus. Run this block only at the approved disable gate. The paginated status check covers requested, queued, waiting, pending and running jobs, including jobs on other refs. The block deliberately stops when there is work to inspect.

```powershell
$repo = 'Marykamalaperli/Concept-Photography'
$legacyWorkflows = @('pages.yml', 'supabase.yml')
gh auth status
if ($LASTEXITCODE -ne 0) { throw 'Sign in as the authorized repository operator.' }

foreach ($workflow in $legacyWorkflows) {
    gh workflow disable $workflow --repo $repo
    if ($LASTEXITCODE -ne 0) { throw "Could not disable $workflow." }
}

function Assert-LegacyDeploymentsDrained {
    $active = @()
    foreach ($workflow in $legacyWorkflows) {
        $state = gh api "repos/$repo/actions/workflows/$workflow" --jq '.state'
        if ($LASTEXITCODE -ne 0 -or $state -ne 'disabled_manually') { throw "$workflow has not been verified disabled." }
        $rows = gh api --paginate "repos/$repo/actions/workflows/$workflow/runs?per_page=100" --jq '.workflow_runs[] | [.id,.status,.head_branch,.head_sha,.html_url] | @tsv'
        if ($LASTEXITCODE -ne 0) { throw "Could not check runs for $workflow." }
        $active += @($rows | Where-Object { $_ -and ($_ -split "`t")[1] -ne 'completed' })
    }
    $active
    if ($active.Count -gt 0) { throw 'Resolve the listed legacy runs before freezing writes or merging.' }
    'Both legacy deployment workflows are disabled and drained.'
}
Assert-LegacyDeploymentsDrained
```

For each selected run, `gh run view RUN_ID --repo $repo` shows its current stage. After deciding a run is safe to cancel, use `gh run cancel RUN_ID --repo $repo`. Cancellation is a request. Rerun `Assert-LegacyDeploymentsDrained` until both listings show zero active runs. An in-flight migration, hosted configuration update or publication can leave changes even after cancellation. Check the actual hosted state in that case. [Disabling a workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) · [Cancelling a workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/cancel-a-workflow-run)

## Merge and verify the approved revision

1. Confirm the production data freeze, verified backup, signed final migration reconciliation and pilot acceptance. Confirm the owner explicitly approved the exact PR head for merge into `main`. Verify the PR targets `main`, follows repository protections and contains the reviewed code and workflow deltas.
2. Repeat the disabled-state, run and approval checks. Confirm the legacy production services and restoration materials remain available.
3. Merge the approved PR in GitHub. Record the new `main` commit and verify that it removes `pages.yml` and `supabase.yml` and adds `publish-launcher.yml`. Confirm the Ubuntu and Windows check run at the newly merged SHA.
4. Verify Actions did not start a legacy deployment. An unexpected run or change to Pages or Supabase is an incident. Hold publication and keep the write freeze while the incident is resolved.

## Publish the office launcher manually

1. Confirm trusted office HTTPS from the LAN and approved external employee paths, a verified migrated database, completed office acceptance, and the owner’s checkpoint to publish. Confirm the proposed launcher destination matches the final `PUBLIC_ORIGIN`.
2. In **Settings → Secrets and variables → Actions → Variables**, set repository variable **WORKSPACE_URL** to the verified office HTTPS origin. Use the HTTPS address employees can reach. Keep credentials and private query strings out of the URL. Under **Settings → Pages**, verify the **GitHub Actions** source and the approved production environment rules. Preserve existing custom-domain configuration unless the change record explicitly covers it.
3. Go to **Actions → Publish approved office launcher → Run workflow**. Select `main`, confirm the exact reviewed SHA is its current head, set **cutover_verified** to true, and start the workflow. Have the authorized reviewer approve the `github-pages` environment if required.
4. Verify the workflow tested and published the intended SHA. Record its run URL, deployment URL and outcome, then check the actual public site and office destination with fresh and previously used browsers. Keep production writes frozen until the owner clears the reopening gate.

Turning off the legacy workflow or leaving its file absent is separate from retiring Supabase. Keep the legacy database, Edge Function, required credentials and recovery capability for the agreed rollback period. [Cutover reopening and retention](PRODUCTION_CUTOVER.md#e-open-one-system-observe-and-approve-retirement-separately)
