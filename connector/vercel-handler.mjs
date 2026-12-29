import { timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import { initialize } from './postgres.mjs'
import migration from './migrations/0001_vercel.sql'
import worker from './worker.mjs'
import { ORIGIN } from './config.mjs'

function connect(url) {
  const sql = neon(url, { fullResults: true })
  const driver = {
    query: (query, params) => sql.query(query, params),
    batch: (stmts) => sql.transaction(stmts.map(([query, params]) => sql.query(query, params))),
  }
  return initialize(driver, migration)
}
const fail = (status) =>
  new Response('FrameLab is unavailable here.', {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
let pending
export async function dispatch(request, bindings) {
  const url = new URL(request.url)
  if (url.origin !== ORIGIN) return fail(421)
  // Ignore any client-provided proxy identity or alternate network address.
  const headers = new Headers(request.headers)
  headers.set(
    'CF-Connecting-IP',
    headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'unknown',
  )
  headers.delete('oai-authenticated-user-id')
  return worker.fetch(
    new Request(request, { headers }),
    { ...bindings, timingSafeEqual, HOSTING: 'vercel' },
    {},
  )
}
export default {
  async fetch(request) {
    if (new URL(request.url).origin !== ORIGIN || process.env.VERCEL_ENV === 'preview')
      return fail(421)
    const { DATABASE_URL, REVIEW_KEY_SHA256, REVIEW_UNTIL, OPENAI_CHALLENGE, YOUTUBE_CLIENT_ID } =
      process.env
    if (!DATABASE_URL) return fail(503)
    try {
      pending ??= connect(DATABASE_URL).catch((err) => {
        pending = undefined
        throw err
      })
      const db = await pending
      return await dispatch(request, {
        ...db,
        ASSETS: { fetch: () => fail(404) },
        FRAMELAB_PLUGIN_ID: process.env.FRAMELAB_PLUGIN_ID,
        REVIEW_KEY_SHA256,
        REVIEW_UNTIL,
        OPENAI_CHALLENGE,
        YOUTUBE_CLIENT_ID,
      })
    } catch {
      // Never log a connection string, request body, cookies, or token.
      return fail(503)
    }
  },
}
