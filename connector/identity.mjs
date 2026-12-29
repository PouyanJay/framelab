import { templateKey } from '../studio/worker/server.mjs'
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { HOST, ORIGIN } from './config.mjs'
const SID = '__Host-fl-session'
const FLOW = '__Host-fl-flow'
const utf8 = new TextEncoder()
const nonce = () => crypto.randomUUID() + crypto.randomUUID()
const cookie = (name, value, seconds) =>
  name + '=' + value + '; Max-Age=' + seconds + '; Path=/; Secure; HttpOnly; SameSite=Lax'
function read(req, name) {
  const pairs = (req.headers.get('Cookie') || '')
    .split(';')
    .map((s) => s.trim())
    .filter((v) => v.startsWith(name + '='))
  return pairs.length === 1 ? pairs[0].slice(name.length + 1) : ''
}
async function digest(input) {
  const data = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(input)))
  return Array.from(data, (v) => v.toString(16).padStart(2, '0')).join('')
}
const now = () => Math.floor(Date.now() / 1000)
const reject = () =>
  new Response('Unable to verify this request. Please start again.', { status: 400 })

// Only fingerprint the coarse rate bucket, never store a raw network address.
export async function limit(req, db, route, cap) {
  const slot = Math.floor(now() / 60)
  const key = await digest([slot, route, req.headers.get('CF-Connecting-IP') || 'local'].join('/'))
  const row = await db
    .prepare(
      'INSERT INTO throttle VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<=? RETURNING hits',
    )
    .bind(key, now() + 120, cap)
    .first()
  if (Math.random() < 0.05)
    await db.batch(
      ['throttle', 'challenges', 'sessions'].map((t) =>
        db.prepare('DELETE FROM ' + t + ' WHERE expires<=?').bind(now()),
      ),
    )
  return row && row.hits <= cap
}

export function demoOwner(env) {
  const hash = env.REVIEW_KEY_SHA256
  return /^[0-9a-f]{64}$/.test(hash || '') && Number(env.REVIEW_UNTIL) > now()
    ? 'review-' + hash.slice(0, 24)
    : null
}
export async function current(req, env) {
  const value = read(req, SID)
  if (!value) return null
  const user = await env.DB.prepare(
    'SELECT m.id,m.generation FROM sessions s JOIN members m ON s.owner=m.id WHERE s.digest=? AND s.expires>?',
  )
    .bind(await digest(value), now())
    .first()
  return user?.id.startsWith('review-') && user.id !== demoOwner(env) ? null : user
}
async function session(req, env, id) {
  const old = await digest(read(req, SID)),
    key = nonce()
  const lifetime = id.startsWith('review-') ? 7200 : 604800
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE digest=?').bind(old),
    env.DB.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(
      await digest(key),
      id,
      now() + lifetime,
    ),
  ])
  const headers = new Headers()
  headers.append('Set-Cookie', cookie(SID, key, lifetime))
  headers.append('Set-Cookie', cookie(FLOW, '', 0))
  return Response.json({ ok: true }, { headers })
}

export async function accountChange(req, env, path, user) {
  const db = env.DB
  if (!user) return reject()
  if (path === '/logout') {
    await db
      .prepare('DELETE FROM sessions WHERE digest=?')
      .bind(await digest(read(req, SID)))
      .run()
  } else {
    if (
      path === '/delete' &&
      (user.id.startsWith('review-') || (await req.formData()).get('confirm') !== 'DELETE')
    )
      return reject()
    // Invalidate access at the database before eventual KV grant cleanup.
    const commands = [
      db.prepare('UPDATE members SET generation=generation+1 WHERE id=?').bind(user.id),
    ]
    if (path === '/delete') {
      for (const name of ['release_jobs', 'studio_defaults', 'sessions'])
        commands.push(db.prepare('DELETE FROM ' + name + ' WHERE owner=?').bind(user.id))
      commands.push(db.prepare('DELETE FROM studio_defaults WHERE owner=?').bind(templateKey(user.id)))
      commands.push(db.prepare('DELETE FROM members WHERE id=?').bind(user.id))
    }
    await db.batch(commands)
    const oauth = env.OAUTH_PROVIDER
    let cursor
    do {
      const batch = await oauth.listUserGrants(user.id, { cursor, limit: 50 })
      for (const grant of batch.items) await oauth.revokeGrant(grant.id, user.id)
      cursor = batch.cursor
    } while (cursor)
    if (path === '/disconnect')
      return new Response(null, { status: 303, headers: { Location: '/account?revoked=1' } })
  }
  return new Response(null, {
    status: 303,
    headers: { Location: '/login', 'Set-Cookie': cookie(SID, '', 0) },
  })
}

export async function authenticate(req, env, path) {
  if (
    req.method !== 'POST' ||
    req.headers.get('Origin') !== ORIGIN ||
    !req.headers.get('Content-Type')?.startsWith('application/json')
  )
    return reject()
  const db = env.DB
  const input = await req.json().catch(() => null)
  if (!input) return reject()
  if (path === '/session/review') {
    const owner = demoOwner(env)
    if (
      !owner ||
      typeof input.key !== 'string' ||
      input.key.length < 32 ||
      !(env.timingSafeEqual ?? ((a, b) => crypto.subtle.timingSafeEqual(a, b)))(
        utf8.encode(await digest(input.key)),
        utf8.encode(env.REVIEW_KEY_SHA256),
      )
    )
      return reject()
    const sample = JSON.stringify({
      topic: 'How shadows move through the day',
      preferences: { title: 'Light and shadow', visibility: 'private' },
    })
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO members(id) VALUES (?)').bind(owner),
      db
        .prepare("INSERT OR IGNORE INTO release_jobs VALUES (?,?,?,'draft',?,NULL)")
        .bind('sample-' + owner.slice(-12), owner, sample, new Date().toISOString()),
    ])
    return session(req, env, owner)
  }
  if (path === '/session/start') {
    if (!['create', 'login'].includes(input.action)) return reject()
    const token = nonce(),
      owner = crypto.randomUUID()
    const options =
      input.action === 'create'
        ? await generateRegistrationOptions({
            rpID: HOST,
            rpName: 'FrameLab',
            userName: 'FrameLab ' + owner.slice(0, 8),
            userID: utf8.encode(owner),
            attestationType: 'none',
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          })
        : await generateAuthenticationOptions({ rpID: HOST, userVerification: 'required' })
    await db
      .prepare('INSERT INTO challenges VALUES(?,?,?,?,?)')
      .bind(await digest(token), input.action, options.challenge, owner, now() + 300)
      .run()
    return Response.json(options, { headers: { 'Set-Cookie': cookie(FLOW, token, 300) } })
  }
  if (path !== '/session/verify') return reject()
  const flow = await db
    .prepare('DELETE FROM challenges WHERE digest=? AND expires>? RETURNING *')
    .bind(await digest(read(req, FLOW)), now())
    .first()
  const c = input.credential
  if (
    !flow ||
    !c ||
    typeof c.id !== 'string' ||
    c.id.length > 2048 ||
    c.response?.attestationObject?.length > 32768
  )
    return reject()
  const opts = {
    response: c,
    expectedChallenge: flow.challenge,
    expectedOrigin: ORIGIN,
    expectedRPID: HOST,
    requireUserVerification: true,
  }
  if (flow.action === 'create') {
    const verified = await verifyRegistrationResponse(opts).catch(() => null)
    if (!verified?.verified) return reject()
    const record = verified.registrationInfo.credential
    await db
      .prepare('INSERT INTO members(id, credential, public_key,counter) VALUES (?,?,?,?)')
      .bind(flow.owner, record.id, record.publicKey, record.counter)
      .run()
    return session(req, env, flow.owner)
  }
  const stored = await db.prepare('SELECT * FROM members WHERE credential=?').bind(c.id).first()
  if (!stored) return reject()
  const credential = {
    id: c.id,
    publicKey: new Uint8Array(stored.public_key),
    counter: stored.counter,
  }
  const result = await verifyAuthenticationResponse({ ...opts, credential }).catch(() => null)
  if (!result?.verified) return reject()
  const changed = await db
    .prepare('UPDATE members SET counter=? WHERE id=? AND counter=?')
    .bind(result.authenticationInfo.newCounter, stored.id, stored.counter)
    .run()
  return changed.meta.changes ? session(req, env, stored.id) : reject()
}
