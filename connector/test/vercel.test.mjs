import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { ORIGIN } from '../config.mjs'
import { runtime } from './runtime.mjs'

const vercelTest = process.env.DEPLOY_TARGET === 'vercel' ? test : test.skip
vercelTest('Postgres grant expiration, paging, isolation and registration limits', async (t) => {
  const { mf, env, fetch } = await runtime()
  t.after(() => mf.dispose())
  const kv = env.OAUTH_KV
  await kv.put('grant:dead', '{}', { expiration: 1 })
  assert.equal(await kv.get('grant:dead'), null)
  for (const n of ['a', 'b', 'c']) await kv.put('grant:person:' + n, JSON.stringify({ n }))
  const first = await kv.list({ prefix: 'grant:person:', limit: 2 })
  assert.equal(first.list_complete, false)
  assert.deepEqual((await kv.list({ prefix: 'grant:person:', cursor: first.cursor })).keys, [
    { name: 'grant:person:c' },
  ])
  assert.deepEqual(await kv.get('grant:person:b', { type: 'json' }), { n: 'b' })
  await kv.delete('grant:person:b')
  assert.equal(await kv.get('grant:person:b'), null)
  const create = (ip, guess) =>
    fetch('/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vercel-forwarded-for': ip,
        'cf-connecting-ip': guess,
      },
      body: JSON.stringify({
        redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
        client_name: 'Test',
        token_endpoint_auth_method: 'none',
      }),
    })
  // Freeze the rate window for the boundary check.
  t.mock.method(Date, 'now', () => 1800000000000)
  for (let i = 0; i < 20; i++) assert.equal((await create('192.0.2.1', '192.0.2.' + i)).status, 201)
  assert.equal((await create('192.0.2.1', '192.0.2.250')).status, 429)
  assert.equal((await create('192.0.2.2', '192.0.2.250')).status, 201)
})
vercelTest('Vercel publishes only public assets and exact discovery responses', async () => {
  // The Vercel builder reads the API entry's package scope. Local Node can
  // infer ESM even if the builder would convert the import to require().
  const root = JSON.parse(readFileSync('../package.json', 'utf8'))
  assert.equal(root.type, 'module')
  assert.equal(root.engines.node, '24.x')
  const config = JSON.parse(readFileSync('../vercel.json', 'utf8'))
  assert.equal(config.outputDirectory, 'connector/dist/public')
  const preview = 'dist/public/studio-preview.html'
  assert.equal(existsSync(preview), process.env.VERCEL_ENV === 'preview')
  if (existsSync(preview)) {
    const page = readFileSync(preview, 'utf8')
    assert(page.includes("connect-src 'none'"))
    assert(page.includes('Guide me'))
    assert(!page.includes('fetch('))
  }
  const { dispatch } = await import('../dist/handler.mjs')
  const { default: entry } = await import('../../api/framelab.js')
  assert.equal((await entry.fetch(new Request('https://preview.example.org/'))).status, 421)
  for (const path of [
    '/.well-known/oauth-authorization-server',
    '/.well-known/oauth-protected-resource/mcp',
  ]) {
    assert.deepEqual(
      JSON.parse(readFileSync('dist/public' + path, 'utf8')),
      await (await dispatch(new Request(ORIGIN + path), {})).json(),
    )
    assert(
      config.headers.some(
        (rule) =>
          rule.source === path && rule.headers.some((h) => h.value.includes('application/json')),
      ),
    )
  }
  assert(
    !readdirSync('dist/public', { recursive: true }).some((path) =>
      /\.mjs$|\.sql$|\.env|_worker|^api\//.test(path),
    ),
  )
  for (const path of [
    '/',
    '/mcp',
    '/authorize',
    '/token',
    '/register',
    '/actions',
    '/session/:action',
    '/login',
  ])
    assert(config.rewrites.some((r) => r.source === path && r.destination === '/api/framelab'))
})
