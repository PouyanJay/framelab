import { build } from 'esbuild'
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { ORIGIN, VERSION } from './config.mjs'

process.chdir(import.meta.dirname)
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
cpSync('../studio/public', 'dist', { recursive: true })
// A Pages advanced-mode worker intercepts every dynamic route, including discovery.
writeFileSync('dist/_routes.json', JSON.stringify({ version: 1, include: ['/*'], exclude: [] }))
const options = {
  bundle: true,
  target: 'es2022',
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  platform: 'browser',
}
await build({ ...options, entryPoints: ['sign-in.mjs'], outfile: 'dist/sign-in.js' })
await build({
  ...options,
  entryPoints: ['worker.mjs'],
  outfile: 'dist/_worker.js',
  external: ['cloudflare:workers', 'node:*'],
  loader: { '.txt': 'text', '.html': 'text' },
  plugins: [
    {
      name: 'shared-studio',
      setup(b) {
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
const notices = ['@cloudflare/workers-oauth-provider/LICENSE.txt', '@simplewebauthn/browser/LICENSE.md',
  '@simplewebauthn/server/LICENSE.md'].map(file => readFileSync('node_modules/'+file, 'utf8'))
writeFileSync('dist/media/connector-licenses.txt',[readFileSync('../LICENSE','utf8'), ...notices].join('\n\n'))
