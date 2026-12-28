# FrameLab Studio

The same interface runs as a web page and a ChatGPT widget. The [Worker](worker/index.ts) renders the page and routes requests. [server.mjs](worker/server.mjs) serves the tools and checks record ownership before accessing D1.

## Local development

Use Node.js 24. From this directory, install the locked dependencies, run the service checks, and build the local Worker configuration.

```sh
npm ci
node worker/check.mjs
npm run build
```

The controls work without signing in. To try locally saved preferences and drafts on a **fresh** checkout, initialize the local database once. Run only migrations you have not yet applied.

```sh
for sql in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file "$sql" || break
done
npm run dev
```

Open [the brief](http://localhost:5173/brief) in a browser. The portable development server can simulate a local user on loopback. The built Worker preview uses `npm start` and expects the hosting platform to supply identity. Local tests use disposable SQLite data.

## Request boundaries

| Route | Responsibility |
| --- | --- |
| `/` and `/brief` | Serve the studio, including the three audio samples. |
| `POST /mcp` | Expose the in-chat panel and eight MCP tools. The hosting platform authenticates requests. |
| `POST /actions` | Handle same-origin web actions. Upload state changes are private to the browser flow. |

The [hosting declaration](.openai/hosting.json) keeps the D1 binding and MCP capability. Production project identifiers are omitted. Bind a separate project for your own deployment. Ensure the gateway strips untrusted identity headers and authenticates users before forwarding requests. Never expose a raw Worker that trusts client-supplied identity.

`YOUTUBE_CLIENT_ID` is optional for the web uploader. Set a public Google web client ID in the hosting environment with the exact deployed JavaScript origin. Keep secrets and access tokens out of source. The in-chat widget never receives the Google client or the user's selected video. A draft can be edited until upload starts. A transfer with an uncertain result should be checked in YouTube Studio before any retry.
