import { build } from 'esbuild'
import { buildWidget } from './widget.mjs'
import { html } from '../studio/worker/server.mjs'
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
            .replace("version:'2.3.0'", "version:'" + VERSION + "'")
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
            .replace(
              "/*ACCOUNT*/''",
              `'<a class="link" id="account-link" href="/account">Manage account</a>'`,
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
  // Preview deployments intentionally reject API requests. Render the same Brief
  // with public samples and a read-only fixture, without provisioning a database.
  if (process.env.VERCEL_ENV === 'preview') {
    const source = (name) => readFileSync('../studio/worker/' + name, 'utf8')
    const preview = source('panel.html')
      .replace('<title>', `<meta name="robots" content="noindex">
        <meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; base-uri 'none'">
        <title>Preview · `)
      .replace('From an idea to a video.', 'Design preview · Simulated ChatGPT handoff')
      .replace(/const canContinue=.*/, 'const canContinue=true')
      .replace(/function actionNote\(\)\{[\s\S]*?async function continueInChat\(/, `function actionNote(){
        return chatView?'ChatGPT preview. The next click is a simulation. Nothing is sent.':'Preview the next step here. Nothing is saved or sent to ChatGPT.'
      }
      async function continueInChat(`)
      .replace(/async function continueInChat\([\s\S]*?const uuid=/, `async function send(){
        if(!chatView){chatView=true;render();focusControl($('#review-title'));return}
        if(sheet.open)sheet.close()
        showSheet('End of preview','<p>In a connected chat, this step sends the reviewed request to ChatGPT. This demo keeps everything in this tab.</p>')
      }
      const uuid=`)
      .replace(/async function call\([\s\S]*?function setup\(/, `async function call(name){
        if(name==='show_studio')return {preferences:{},tab:'brief'}
        if(name==='list_jobs')return {jobs:[]}
        throw Error('Saving is unavailable in this preview.')
      }
      function setup(`)
      .replace("if(web&&(checkingSession||!$('#login').hidden))", 'if(web)')
      .replace('id="open-channel"', 'id="open-channel" disabled')
      .replace('Manage existing videos in Studio', 'Channel access is off in preview')
    if (preview.includes('fetch(') || preview.includes('location.assign(url.href)') ||
        !preview.includes('End of preview') || !preview.includes('async function call(name){'))
      throw Error('Check the offline Studio preview before building')
    writeFileSync(staticDir + '/studio-preview.html', html(preview, source('creative.mjs'), true, {
      art: source('banner.txt'),
      sounds: source('voices.txt'),
      upload: `function uploadView(){return ''}
        function bindUpload(){if($('#jobSave'))$('#jobSave').disabled=true}`,
    }))
  }
  // Publish only the approved walkthrough and its English captions.
  cpSync('demo/index.html', staticDir + '/demo.html')
  for (const file of ['FrameLab-3.0.0-Walkthrough.mp4', 'captions.vtt'])
    cpSync('demo/' + file, staticDir + '/demo/' + file)
  // Static assets for the embedded panel. No user-supplied media is served here.
  const media = staticDir + '/samples'
  mkdirSync(media, { recursive: true })
  const samples = JSON.parse(readFileSync('../studio/worker/voices.txt', 'utf8'))
  for (const name of Object.keys(samples)) {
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
