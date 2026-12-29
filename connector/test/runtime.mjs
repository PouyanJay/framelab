import { Miniflare } from 'miniflare'
import { readFileSync } from 'node:fs'
import { randomBytes, createHash } from 'node:crypto'
import { ORIGIN } from '../config.mjs'
export const key = randomBytes(32).toString('base64url')
export const hash = (value) => createHash('sha256').update(value).digest('hex')
export async function runtime() {
  const bindings = {
    REVIEW_KEY_SHA256: hash(key),
    REVIEW_UNTIL: String(Math.floor(Date.now() / 1000) + 3600),
    OPENAI_CHALLENGE: 'test-only',
    FRAMELAB_PLUGIN_ID: 'plugin_framelab_fixture',
    YOUTUBE_CLIENT_ID: '99999-example.apps.googleusercontent.com',
  }
  if (process.env.DEPLOY_TARGET === 'vercel') {
    const { postgresRuntime } = await import('./postgres.mjs')
    return postgresRuntime(bindings)
  }
  const mf = new Miniflare({
    modules: [
      {
        type: 'ESModule',
        path: 'test-harness.mjs',
        contents: `
        import worker from './dist/_worker.js'
        export default {async fetch(req,env,ctx){
          if (new URL(req.url).pathname==='/test/seed'){
            const statements=await req.json()
            return Response.json(await env.DB.batch(statements.map(s=>env.DB.prepare(s.query).bind(...s.params))))
          }
          return worker.fetch(req,env,ctx)
        }}`,
      },
      {
        type: 'ESModule',
        path: 'dist/_worker.js',
        contents: readFileSync('dist/_worker.js', 'utf8'),
      },
    ],
    compatibilityDate: '2026-06-01',
    compatibilityFlags: ['global_fetch_strictly_public'],
    kvNamespaces: ['OAUTH_KV'],
    d1Databases: ['DB'],
    bindings,
    serviceBindings: {
      ASSETS: (req) => {
        const path = new URL(req.url).pathname
        return new Response(readFileSync('dist' + path), {
          headers: {
            'Content-Type': path.endsWith('.js')
              ? 'text/javascript'
              : path.endsWith('.svg')
                ? 'image/svg+xml'
                : path.endsWith('.woff2')
                  ? 'font/woff2'
                  : 'image/png',
          },
        })
      },
    },
    outboundService: () => new Response('Offline', { status: 502 }),
  })
  const fetch = (path, init) => mf.dispatchFetch(ORIGIN + path, { ...init, redirect: 'manual' })
  const seed = async (statements) => {
    const res = await fetch('/test/seed', { method: 'POST', body: JSON.stringify(statements) })
    if (!res.ok) throw Error((await res.text()).slice(0, 320))
    return res.json()
  }
  await seed(
    readFileSync('migrations/0001_connector.sql', 'utf8')
      .split(';')
      .filter((s) => s.trim())
      .map((query) => ({ query, params: [] })),
  )
  return { mf, seed, fetch }
}
