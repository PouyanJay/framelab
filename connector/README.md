# FrameLab public connector

This service hosts the eight model-facing FrameLab tools plus a creator-only wording approval action and a matching web studio on a single origin. The target is `https://mcp.framelab.pouyan.ai`. The existing private Studio continues to use ChatGPT Sites. The two deployments use separate identities and databases. Deploying this code does not migrate any drafts or publish a plugin.

## What a creator sees

1. Choose FrameLab in ChatGPT and open the connection prompt.
2. Create a studio with a passkey or choose an existing passkey. Use a synced passkey to work across devices. Lost passkeys cannot currently be recovered by FrameLab.
3. Read the requested permissions and choose **Allow access**. The connector can read and change settings and release drafts. It has no tool for uploading video.
4. Open **Publish → New videos** in the matching web studio. Use the same passkey on a new device. Use **Brief → Account** for sign-out, revocation or studio deletion.

In an enabled studio, **Connect YouTube** is shared by both Publish views. The channel menu lists the channels Google returns for this session. Choose **Use another account** if a channel is missing. Upload and editing permissions are requested separately. The design preview only simulates the channel list and draft changes in memory.

## Local development

Use Node.js 24 from this directory. For Vercel, follow the [Vercel instructions](#deploy-on-vercel) below. The default Pages build reads the shared Studio source from the parent directory. Keep this folder next to `studio/` and `plugin/`.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

The browser test can use an existing Chromium binary via `CHROME_BIN`. It runs against a local worker with virtual passkeys. It verifies mobile sign-up, sign-out, desktop sign-in and consent. External destinations are blocked. The OAuth test runs against temporary D1 and KV stores, including a simulated ChatGPT callback. The test harness is separate from the published worker.

## Continue a brief in ChatGPT

The Vercel connector advertises the [global entry point](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#global-entrypoint) on `show_studio`. Set `FRAMELAB_PLUGIN_ID` to this connector’s registered ChatGPT plugin ID for the target environment. Leave it unset for a disconnected workspace. Keep private preview IDs out of public deployments. Refresh the plugin tool list and verify that the sidebar opens before enabling a public link.

For private previews the creator receives a link with an app ID in the fragment. The browser removes the fragment, verifies it against the pin for that origin and remembers the destination locally. The app ID grants no access to drafts. Unlinked browsers can save privately. Keep the owner links out of public materials. A public release requires the registered public ID and the additional `node tools/release-check.mjs --live --public` check.

**Continue in ChatGPT** creates a private snapshot in the signed-in studio. The URL contains a random draft ID. FrameLab requests just that record with the current account’s OAuth connection. A missing, edited or inaccessible draft stops the handoff. Only the user’s confirmation inside the panel sends a message to the conversation. Named voices and color proportions are production instructions. ChatGPT’s available tools determine what can be rendered.

Verify the real connection using one sample topic on web and mobile. Check that it opens the exact draft, that opening sends nothing, and that one click posts one request. The Vercel design preview simulates both steps locally and has no connection to the database or ChatGPT.

## Deploy on Vercel

Import [PouyanJay/framelab](https://github.com/PouyanJay/framelab) as its own Vercel project named `framelab`. Use `main` and the repository root (`./`). Select **Other** for the framework and Node.js 24. The [root configuration](../vercel.json) runs the install and build, serves only the generated public directory, and routes dynamic requests to [one function](../api/framelab.js). Do not deploy the repository as a static site.

1. In the new project's Storage tab, connect a dedicated free Neon Postgres database to **Production** only. Check that the integration provides `DATABASE_URL`. Keep the value in the Vercel environment, never in Git, a chat, or the browser. Review plan limits before use. Do not connect an existing application's database.
2. Redeploy the production build after provisioning storage. The first request at the production origin initializes the [FrameLab schema](migrations/0001_vercel.sql) in a transaction. The same Postgres database handles account records, job data and OAuth grants. Neither Cloudflare hosting nor a separate KV service is needed on Vercel.
3. Attach `mcp.framelab.pouyan.ai` to this project. At the current DNS provider use the exact target Vercel gives for `mcp.framelab`. Leave the website and private Studio records intact. Wait for domain and certificate verification. Dynamic routes intentionally return HTTP 421 on preview URLs and unrelated hosts. A 503 at the production hostname requires checking the database and deployment.
4. Run `npm run check:live` in this folder. Validate the actual ChatGPT registration, passkey, consent, tool calls, disconnect and account removal on the deployed domain. Confirm each production-only reviewer variable below and redeploy after changes. The public OAuth discovery documents and the optional ownership challenge are emitted as files during the build.
5. Keep preview deployments separate from production storage. Check the production app's usage and privacy disclosures before opening it to the public. Only grant project access to the intended collaborators.

To test this build locally, run the following commands in `connector/`. The tests use an isolated PostgreSQL engine (PGlite), a virtual authenticator and temporary reviewer data. They do not access a production database or upload to YouTube.

```sh
npm ci
npm run test:vercel
npx playwright install chromium
npm run browser:vercel
```

## Optional Cloudflare Pages deployment

This is a separate deployment target. Use one host for the public connector to keep accounts and authorization records together.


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

