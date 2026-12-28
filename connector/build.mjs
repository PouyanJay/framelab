import { build } from 'esbuild'
import { buildWidget } from './widget.mjs'
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { ORIGIN, VERSION } from './config.mjs'

process.chdir(import.meta.dirname)
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
const vercel = process.argv.includes('--vercel')
const staticDir = vercel ? 'dist/public' : 'dist'
cpSync('../studio/public', staticDir, { recursive: true })
cpSync('consent.js', staticDir + '/media/consent.js')
// A Pages advanced-mode worker intercepts every dynamic route, including discovery.
if (!vercel)
  writeFileSync('dist/_routes.json', JSON.stringify({ version: 1, include: ['/*'], exclude: [] }))
const options = {
  bundle: true,
  target: 'es2022',
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  platform: 'browser',
}
await build({ ...options, entryPoints: ['sign-in.mjs'], outfile: staticDir + '/sign-in.js' })
await build({
  ...options,
  define: { FRAME_WIDGET: JSON.stringify(vercel ? buildWidget(staticDir) : '') },
  entryPoints: [vercel ? 'vercel-handler.mjs' : 'worker.mjs'],
  platform: vercel ? 'node' : 'browser',
  banner: vercel
    ? {
        js: "import { createRequire as nodeRequire } from 'node:module'; const require = nodeRequire(import.meta.url);",
      }
    : undefined,
  outfile: vercel ? 'dist/handler.mjs' : 'dist/_worker.js',
  external: vercel ? ['node:*'] : ['cloudflare:workers', 'node:*'],
  loader: { '.sql': 'text', '.txt': 'text', '.html': 'text' },
  plugins: [
    {
      name: 'shared-studio',
      setup(b) {
        if (vercel) {
          // The OAuth library only uses this class to identify class-based Workers.
          // Our two handlers are Fetch objects, which run natively in Node.
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: 'entry-type',
            namespace: 'node-fetch',
          }))
          b.onLoad({ filter: /.*/, namespace: 'node-fetch' }, () => ({
            contents: 'export class WorkerEntrypoint {}',
          }))
        }
        b.onLoad({ filter: /studio\/worker\/.*\.mjs$/ }, (args) =>
          args.suffix === '?raw'
            ? { contents: readFileSync(args.path, 'utf8'), loader: 'text' }
            : undefined,
        )
        // Keep the private Sites worker unchanged. Only the packaged public variant
        // points at the independent issuer and its same-account Jobs page.
        b.onLoad({ filter: /studio\/worker\/server\.mjs$/ }, ({ path }) => {
          const input = readFileSync(path, 'utf8')
          const contents = input
            .replaceAll('https://studio.framelab.pouyan.ai', ORIGIN)
            .replaceAll('https://framelab-pj.jahangiri-pouyan.chatgpt.site', ORIGIN)
            .replace("version:'2.0.1'", "version:'" + VERSION + "'")
          if (
            !contents.includes(ORIGIN + '/icon/') ||
            !contents.includes("studioOrigin='" + ORIGIN + "'")
          )
            throw Error('Review upstream Studio origins before building')
          return { contents, loader: 'js' }
        })
        b.onLoad({ filter: /studio\/worker\/panel\.html$/ }, ({ path }) => ({
          contents: readFileSync(path, 'utf8')
            .replaceAll('Sign in with ChatGPT', 'Sign in to FrameLab')
            .replaceAll('/signin-with-chatgpt', '/login')
            // Only the tab name travels in the fragment, never a creator's topic or settings.
            .replace(
              'const jobsLanding=',
              "const requestedTab = web && /^#(brief|voice|video|agents|jobs)$/.test(location.hash) ? location.hash.slice(1) : ''; const jobsLanding=",
            )
            .replace(
              "tab=channelLanding?'channel':jobsLanding?'jobs':data.tab||'brief'",
              "tab=requestedTab||(channelLanding?'channel':jobsLanding?'jobs':data.tab||'brief')",
            )
            .replace(
              "if(jobsLanding)tab='jobs'",
              "if(requestedTab)tab=requestedTab;else if(jobsLanding)tab='jobs'",
            )
            .replace(
              "document.body.classList.add('web');",
              "if(requestedTab){tab=requestedTab;render()}document.body.classList.add('web');",
            )
            .replace(
              '</footer>',
              '<a class="link" id="account-link" href="/account" hidden>Manage account</a></footer>',
            )
            .replace(
              "document.body.classList.add('web');",
              "document.body.classList.add('web');$('#account-link').hidden=false;",
            ),
          loader: 'text',
        }))
      },
    },
  ],
})

// Ship the applicable attribution with direct uploads too.
const notices = [
  '@cloudflare/workers-oauth-provider/LICENSE.txt',
  '@simplewebauthn/browser/LICENSE.md',
  '@simplewebauthn/server/LICENSE.md',
].map((file) => readFileSync('node_modules/' + file, 'utf8'))
writeFileSync(
  staticDir + '/media/connector-licenses.txt',
  [
    readFileSync('../LICENSE', 'utf8'),
    ...notices,
    ...(vercel ? [readFileSync('node_modules/@neondatabase/serverless/LICENSE', 'utf8')] : []),
  ].join('\n\n'),
)

if (vercel) {
  // Publish only the approved walkthrough and its English captions.
  cpSync('demo/index.html', staticDir + '/demo.html')
  for (const file of ['FrameLab-3.0.0-Walkthrough.mp4', 'captions.vtt'])
    cpSync('demo/' + file, staticDir + '/demo/' + file)
  // Static assets for the embedded panel. No user-supplied media is served here.
  const media = staticDir + '/samples'
  mkdirSync(media, { recursive: true })
  const samples = JSON.parse(readFileSync('../studio/worker/voices.txt', 'utf8'))
  for (const name of ['ellis', 'mira', 'reed']) {
    writeFileSync(media + '/' + name + '.mp3', Buffer.from(samples[name], 'base64'))
  }
  writeFileSync(
    media + '/studio.webp',
    Buffer.from(readFileSync('../studio/worker/banner.txt', 'utf8'), 'base64'),
  )
  // This client-side utility generates no server-side data and confers no access.
  cpSync('reviewer-setup.html', staticDir + '/reviewer-setup.html')
  // Vercel reserves /.well-known. Write actual files from the provider's
  // own discovery responses so no redirects or rewrites are required.
  const { dispatch } = await import('./dist/handler.mjs')
  mkdirSync(staticDir + '/.well-known/oauth-protected-resource', { recursive: true })
  for (const path of [
    '/.well-known/oauth-authorization-server',
    '/.well-known/oauth-protected-resource/mcp',
  ]) {
    const res = await dispatch(new Request(ORIGIN + path), {})
    if (!res.ok) throw Error('Discovery failed for ' + path)
    const metadata = await res.json()
    if (metadata.issuer !== ORIGIN && metadata.resource !== ORIGIN + '/mcp')
      throw Error('Invalid issuer')
    writeFileSync(staticDir + path, JSON.stringify(metadata))
  }
  if (process.env.OPENAI_CHALLENGE && process.env.VERCEL_ENV !== 'preview') {
    writeFileSync(staticDir + '/.well-known/openai-apps-challenge', process.env.OPENAI_CHALLENGE)
  }
}
