# FrameLab release contract

A request to ship or deploy includes the main Studio, creator site, Vercel Studio, both MCP servers, both embedded panels and both existing private ChatGPT plugins. A preview stays isolated. Preserve the existing accounts, app bindings, audience and data. Publication to a public plugin directory requires separate authorization. Never perform YouTube operations or use a creator's drafts as test data.

## One release number

- Run `npm run release:version -- X.Y.Z` from the repository root exactly once per release. Use a minor increment for features and a patch for fixes. Every shipped change advances the same number across **all** targets. Only the product version must match. Provider revision numbers and Git SHAs identify different things.
- The command updates packages, lockfiles, the portable manifest, website versions and the release history used by both servers and UIs. Keep all historical resource aliases. Never publish two sets of bytes under one version or silently accept a plugin's automatic patch increment.
- Never store credentials, customer data, installed app IDs or private archives in Git, CI variables, build logs or workflow artifacts. Retain the last verified commit, Sites revisions and private release IDs in the release session for recovery.

## Mandatory recovery staging

Follow [the publisher runbook](tools/release/README.md). Stage and test the previous runtime under the next higher patch before the candidate. Require a checked standby tree, saved archives for both versions and an approved plan on framelab-release-state before merging. Run `node --test tools/release/*.test.mjs`. Never replace an unfinished release plan. Once the candidate is merged, use the authenticated publisher for the promotion and verification steps below. The hourly recovery task may resume this same authorized plan only. A bare push cannot authorize a separate release. Keep this gate closed if a proof is unavailable.

## Prepare before merging

1. Fetch main, inspect the PR, compare the exact base and check out the approved head. Preserve unrelated edits. On Node 24 run `npm ci --prefix connector --include=dev`, `node tools/release-check.mjs`, `(cd studio && node worker/check.mjs)`, `node tools/check-release.mjs`, `npm --prefix connector run test:vercel`, `npm --prefix connector run browser:vercel` and `python3 tools/package-plugin.py`. Install Playwright Chromium or set CHROME_BIN. Confirm GitHub tests and Vercel preview for the exact SHA.
2. Before promoting, open both existing Sites by verified domain using their authenticated source helper. Keep the Studio and creator website checkouts separate. Use `node tools/stage-sites.mjs STUDIO_CHECKOUT WEBSITE_CHECKOUT` from the tested tree. Review both diffs, including any hosted-only files. Reconcile conflicts, preserve .openai identity and bindings, install dependencies when needed, check the Studio Worker and build with the Sites helpers. Save both verified archives as versions without publishing yet. A clean checkout at the target content can reuse its matching saved archive.
3. Read the current USER private releases for FrameLab and FrameLab Preview. Inspect the complete inventories, both manifests, .app.json, and existing skills. Check the linked App, previous version, personal references, prompts and audience. Feed the two get_plugin_files results under `studio.package` and `preview.package` on one JSON line over hidden stdin to `node tools/managed-release.mjs prepare PRIVATE_DIRECTORY`. Use a new restricted directory outside Git. Inspect both overlays. Keep the current release IDs for optimistic concurrency. Never upload the portable public package to a private app.
4. If a required workspace or publishing service is unavailable, retain the tested SHA and staged version identifiers. Keep the last verified release until ready. Reopen the same projects after recovery. Recheck main, saved commit SHAs and plugin release IDs, and resume only unfinished steps.

## Promote and verify

1. Merge only with the tested head SHA and unchanged base. Fast-forward local main. Confirm the merged tree matches the staged tree, GitHub main matches the SHA and the Vercel production deployment succeeds for it. Never force push.
2. Publish both matching saved versions to their existing Sites with unchanged access. Confirm terminal success, live domains and Studio MCP connection. Re-read installed plugin packages after Sites tool refresh. If an ID changed, rebuild from the new release before updating. Update each existing private plugin with its exact expected_release_id. Skip an already-current version only after comparing the content. Never resubmit or overwrite a newer release.
3. Verify the live-web GitHub job for that exact SHA or run `node tools/release-check.mjs --live`. Check Studio, creator pages, the Vercel web UI, both MCP endpoints and the embedded assets. Private handoff requires the pin for that exact app plus browser tests. A public launch also requires `--live --public` with registered public IDs. Keep unregistered public handoff explicitly marked unavailable. Do not expose a private app ID as a public environment variable.
4. Read back each installed package, including manifests, .app.json and the installed skill. Call production_context and show_studio with tab jobs on each authenticated connection. Open Brief and Publish. Verify the test fixture handoff returns to its own draft. An OAuth challenge proves reachability only.
5. Run `node tools/managed-release.mjs verify` with one private JSON line on hidden stdin. Each of `studio` and `preview` contains `package` (fresh get_plugin_files), `expectedRelease` (confirmed release ID), `context` and `panel` (structured results, with only release, tab and titleStyle and descriptionStyle preferences needed). Never supply credentials. A mismatch, unknown response or missing readback blocks completion.
6. Only after those checks and a fresh main comparison, fast-forward the **verified-release** branch to that exact main SHA using the previous verified SHA as the expected ref. Create the branch once when first verified. Never move it for an incomplete release. This is an agent attestation, not a CI credential. GitHub compares the ref with current main and the triggering SHA. Rerun failed jobs after promotion and verify the complete run.

## Recovery and reporting

Separate providers publish sequentially. If any step fails, leave verified-release unchanged, report the release as partial, identify the affected version and retry from the first missing proof. Reconcile conflicts before retrying. Keep the last known-good release recoverable. For rollback, restore working code under a new higher synchronized version if a provider disallows downgrades. Never silently roll back unrelated work.

Report the exact production commit, all live URLs, installed versions, backend readbacks, and any handoff limitations. Provider success, a push or green unit tests alone cannot establish completion.

## Branding checks

Include each installed skill’s agents/openai.yaml when present. The checks compare the listing and composer logos, starter prompts, theme colors, skill icons and live PNG bytes. Report any listingDifferences separately from runtime verification. App presentation changes belong in the owning App editor. Preserve managed fields in private overlays. Never report an icon as visible in ChatGPT based solely on package contents or HTTP checks. Confirm the actual client display.

## Public directory gate

Every deployment includes preparing and reconciling the public FrameLab listing. Follow tools/release/README.md. Compare the current directory version and upload the tested candidate to the existing production draft when authorized. Keep the two installed apps private. Never submit Preview. Obtain any required review sign-off for the current version and use only the secure portal for reviewer credentials. Report draft, review, approval, publication and independent public access separately. The verified-release branch attests to runtime only. A pending directory gate leaves end-to-end delivery incomplete. Never roll back a healthy runtime for review delays.

## GitHub release required

Every verified Studio release requires a stable GitHub release and notes for vX.Y.Z. Follow tools/release/README.md. Check the GitHub release job and read back its public URL, tag target and notes before reporting success. Do not manually move a tag. Keep Preview private and track ChatGPT approval separately.
