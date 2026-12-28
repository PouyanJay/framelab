# FrameLab public connector

This service hosts the eight FrameLab tools and a matching web studio on a single origin. The target is `https://mcp.framelab.pouyan.ai`. The existing private Studio continues to use ChatGPT Sites. The two deployments use separate identities and databases. Deploying this code does not migrate any drafts or publish a plugin.

## What a creator sees

1. Choose FrameLab in ChatGPT and open the connection prompt.
2. Create a studio with a passkey or choose an existing passkey. Use a synced passkey to work across devices. Lost passkeys cannot currently be recovered by FrameLab.
3. Read the requested permissions and choose **Allow access**. The connector can read and change settings and release drafts. It has no tool for uploading video.
4. Open Jobs in the matching web studio. Use the same passkey on a new device. Use **Manage account** for sign-out, revocation or studio deletion.

## Run and test

Use Node.js 24 from this directory. The build reads the shared Studio source from the parent directory. Keep this folder next to `studio/` and `plugin/`.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

The browser test can use an existing Chromium binary via `CHROME_BIN`. It runs against a local worker with virtual passkeys. It verifies mobile sign-up, sign-out, desktop sign-in and consent. External destinations are blocked. The OAuth test runs against temporary D1 and KV stores, including a simulated ChatGPT callback. The test harness is separate from the published worker.

## Deploy on Cloudflare Pages

Build with `npm run build`. Use [Pages direct upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) with the **contents** of `dist/` including `_worker.js` and `_routes.json`. For a Git build set the root to `connector`, build command to `npm run build`, output to `dist`, and Node version to 24.

1. Create an empty production D1 database. Run [the migration](migrations/0001_connector.sql) once in that database. Create a separate KV namespace for OAuth records.
2. In [Pages bindings](https://developers.cloudflare.com/pages/functions/bindings/), bind D1 as `DB` and KV as `OAUTH_KV`. Use the compatibility date `2026-06-01` or a tested later date. The local test uses `global_fetch_strictly_public`. Never reuse production bindings for branch previews.
3. Add the custom hostname in the [Pages project](https://developers.cloudflare.com/pages/configuration/custom-domains/) first. At the DNS provider, add just the CNAME for `mcp.framelab` using the Pages target shown for this project. Preserve all existing records. Wait for TLS activation. The worker deliberately returns 421 on other hosts.
4. Redeploy after updating bindings or environment values. Run `npm run check:live`. Check registration, consent, token renewal and disconnect against the deployment. Confirm mobile passkey behavior on a physical device. Monitor CPU and KV usage under realistic load before a public launch.
5. When the OpenAI dashboard provides a domain challenge, set `OPENAI_CHALLENGE` to the exact text and check `/.well-known/openai-apps-challenge` on the connector origin. Verify the callback shown by the portal matches the ChatGPT paths in [worker.mjs](worker.mjs). Do not add wildcard redirects.

## Operations and review

| Setting | Purpose |
| --- | --- |
| `REVIEW_KEY_SHA256` | Lowercase SHA-256 digest of a unique high-entropy reviewer code. Store the original only in a password manager and the portal’s secure review fields. |
| `REVIEW_UNTIL` | Expiration in Unix seconds. Review access requires both values. Keep the date valid throughout review and renew it for future reviews. |
| `OPENAI_CHALLENGE` | The portal’s domain verification text, when provided. |
| `YOUTUBE_CLIENT_ID` | Optional public Google web client ID. Enable only after Google lists the connector origin as an authorized JavaScript origin. Never store a Google secret here. |

For the review account, generate a random password of at least 32 characters in a password manager. Compute its digest locally without exposing the password to the shell history.

```sh
python3 -c 'import getpass,hashlib; print(hashlib.sha256(getpass.getpass("Review code: ").encode()).hexdigest())'
```

The sign-in page shows **OpenAI reviewer access** only when review is enabled. Enter the code there to enter an isolated studio seeded with a sample draft. This account has no YouTube upload access. Check the eight review cases using synthetic drafts. Verify an old code stops working after rotation. Monitor account data and remove expired review records when they are no longer needed.

Use the public connector in a real development connection to record the walkthrough. Test playback while signed out. The directory builder reads the approved listing and artwork, sets the OAuth mode to `dcr`, points Jobs at the same account, checks the live URLs and verifies the ZIP inventory. It requires a verified recording and reviewer test pass.

```sh
FRAME_DEMO_URL="$VERIFIED_RECORDING_URL" FRAME_REVIEW_VERIFIED=yes FRAME_VIDEO_VERIFIED=yes npm run directory
```

The output in `build/` is a candidate for the [OpenAI portal](https://platform.openai.com/plugins). Check the listing, site disclosures, tool scan, review conditions, domain, credentials, saved-version tests and publisher declarations before submission. Approval and publication are separate.

## Trust boundaries

The [Cloudflare OAuth provider](https://github.com/cloudflare/workers-oauth-provider) handles registration, consent transactions, S256, resource-bound access tokens and refreshes. [SimpleWebAuthn](https://simplewebauthn.dev/) verifies passkeys. Only the verified account ID crosses the internal Studio boundary. Calling the web API requires the matching browser session and origin. The upload module is available only in the web experience. The YouTube client and access token stay out of the chat widget.

The independent service stores the passkey public credential, a random account ID, credentials for sessions and grants, settings and drafts in its own resources. The public connector has a dedicated privacy page at `/privacy`. Verify the published disclosures and retention settings before general availability. Do not enable request-body logging for authentication or upload routes.

