# FrameLab release contract

A request to ship, push and deploy includes all affected surfaces. Keep a preview or draft request isolated until the creator authorizes production. Do not publish to the public plugin directory, change audiences, connect Google accounts, upload videos or use real creator data as part of deployment.

## Before merging

1. Fetch main and inspect the current PR, SHA, repository status and deployed sources. Preserve other changes in the Sites checkouts and personal plugin overlays. Require the exact tested head on every merge. Never force push.
2. For a feature increment the minor in each affected version family. For a fix increment the patch. Keep Studio, its MCP resource, the portable plugin manifest and the personal FrameLab release together. Keep connector config, package, lockfile, generated panel, versioned resource and personal FrameLab Preview release together. The two version families have different majors. Retain old resource URIs and invalidate cached assets. A patch release needs a fresh URI too, for example workbench-v2-4-1.html. The version guard compares runtime changes against the PR base or previous main commit. Shared panel changes require both families to advance.
3. Run Node 24 with `npm ci --prefix connector --include=dev`, `node tools/release-check.mjs`, `(cd studio && node worker/check.mjs)`, `node tools/check-release.mjs`, `npm --prefix connector run test:vercel` and `npm --prefix connector run browser:vercel`. Install Playwright Chromium in the connector or set CHROME_BIN. Check the Vercel preview for the exact head. Repair failures before promotion.

## Deploy the merged commit

1. Fast-forward local main to origin/main, compare the exact SHA and check the tree is clean. Verify Vercel production success for this SHA. This covers mcp.framelab.pouyan.ai and the FrameLab Preview MCP backend only.
2. Open the existing FrameLab Site by its verified domain studio.framelab.pouyan.ai. Use the authenticated Sites source workflow. Reconcile studio/ with that checkout, retain .openai hosting identity, existing bindings, auth, data and audience. Check the Worker and deploy the tested build. Verify both the custom domain and the connected MCP origin. Never replace a Site with a similarly named project.
3. Sync website/ to the existing FrameLab for creators Site when changed. Preserve its hosting configuration, publish, then verify framelab.pouyan.ai, its Open Studio destination and support pages. Its voice sampler is a separate marketing example.
4. Read the current owner plugin packages for FrameLab and FrameLab Preview. Verify each linked App ID. Update the existing private releases through Plugin Creator with expected_release_id. Preserve connections, permissions, prompts, assets and any personal skill sections. Overlay only the supported changed files and versions. Never upload the portable public plugin over a personal App. If there is a conflict, re-read and reconcile first.

## Completion gate

On main, the separate live-web job checks the three web endpoints, handoff configuration, live widget assets and MCP availability. An OAuth challenge proves reachability only. With no registered public ChatGPT link, test the private Save for ChatGPT fallback too, and keep direct handoff marked incomplete. Never expose a private plugin ID to fix the check. Rerun that job after the managed deployments finish. Run `node tools/release-check.mjs --live` and separately read back both installed plugin manifests and current releases. Verify the matching version and resource in a fresh ChatGPT session on each connection, then open Brief and Publish. Test the handoff and return to the exact saved draft with a fixture. Use only authorized test accounts for writing. No real YouTube actions.

Report each live URL, version and evidence for the exact revision. A push, local build, preview, successful provider deployment or one updated plugin alone is insufficient. If any surface is inaccessible, report a partial release, name the missing proof and resume from the first incomplete stage. Preserve the last good SHA, Site versions and plugin release IDs for rollback. Never record access tokens or account data in the repository or logs.
