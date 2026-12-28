import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { initialize } from '../postgres.mjs'
import { ORIGIN } from '../config.mjs'
import assert from 'node:assert/strict'

export async function postgresRuntime(bindings) {
  const { dispatch, default: handler } = await import('../dist/handler.mjs')
  const pg = new PGlite()
  const run = async (client, sql, params) => {
    const result = await client.query(sql, params)
    return { rowCount: result.affectedRows, rows: result.rows }
  }
  const driver = {
    query: (sql, params) => run(pg, sql, params),
    batch: (stmts) =>
      pg.transaction(async (tx) => {
        const results = []
        for (const [sql, params] of stmts) results.push(await run(tx, sql, params))
        return results
      }),
  }
  const migration = readFileSync('migrations/0001_vercel.sql', 'utf8')
  const { DB, OAUTH_KV } = await initialize(driver, migration)
  await initialize(driver, migration)
  const env = {
    DB,
    OAUTH_KV,
    ...bindings,
    ASSETS: {
      fetch: (req) => {
        const path = new URL(req.url).pathname
        return new Response(readFileSync('dist/public' + path), {
          headers: {
            'Content-Type': path.endsWith('.js')
              ? 'text/javascript'
              : path.endsWith('.woff2')
                ? 'font/woff2'
                : path.endsWith('.svg')
                  ? 'image/svg+xml'
                  : 'image/png',
          },
        })
      },
    },
  }
  const fetch = (path, init) => dispatch(new Request(ORIGIN + path, init), env)
  const seed = (statements) =>
    DB.batch(statements.map((s) => DB.prepare(s.query).bind(...s.params)))
  assert.equal((await handler.fetch(new Request('https://example.org/mcp'))).status, 421)
  const policy = await fetch('/privacy')
  assert.match(await policy.text(), /Vercel and Neon/)
  return { fetch, seed, mf: { dispose: () => pg.close() }, env }
}
