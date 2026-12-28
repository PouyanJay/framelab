import {
  OAuthProvider,
  AuthorizationError,
  authorizationErrorRedirect,
} from '@cloudflare/workers-oauth-provider'
import { serve, html } from '../studio/worker/server.mjs'
import panel from '../studio/worker/panel.html'
import art from '../studio/worker/banner.txt'
import sounds from '../studio/worker/voices.txt'
import tabIcon from '../studio/worker/tab-icon.txt'
import logic from '../studio/worker/creative.mjs?raw'
import upload from '../studio/worker/upload.mjs?raw'
import { ORIGIN, RESOURCE, SCOPE, REDIRECT, VERSION } from './config.mjs'
import { demoOwner, authenticate, accountChange, current, limit } from './identity.mjs'
import { account, page, login, consent, privacy } from './screens.mjs'

const assets = {
  art,
  sounds,
  tabIcon,
  host: ORIGIN,
  upload: upload.replaceAll('Sign in with ChatGPT', 'Sign in to FrameLab'),
}
const invalid = (status = 400) => new Response('Request not accepted.', { status })
const redirect = (location) => new Response(null, { status: 303, headers: { Location: location } })
const sameOrigin = (r) => r.headers.get('Origin') === ORIGIN
function approvedCallback(s) {
  return (
    s === REDIRECT || /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]{1,160}$/.test(s)
  )
}
function registration({ clientMetadata: m }) {
  if (
    !Array.isArray(m.redirect_uris) ||
    !m.redirect_uris.length ||
    !m.redirect_uris.every(approvedCallback)
  )
    return { code: 'invalid_redirect_uri', description: 'Use a ChatGPT connector redirect URL.' }
  if (
    m.software_statement ||
    typeof m.client_name !== 'string' ||
    !m.client_name.trim() ||
    m.client_name.length > 128
  )
    return { description: 'A short client name is required.' }
}
async function consentKey(handle) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(handle))
  return 'consent:' + Array.from(new Uint8Array(digest)).join('-')
}
async function authorize(req, env, user) {
  const oauth = env.OAUTH_PROVIDER
  if (req.method === 'GET') {
    const auth = await oauth.parseAuthRequest(req)
    if (
      !approvedCallback(auth.redirectUri) ||
      !auth.codeChallenge ||
      auth.codeChallengeMethod !== 'S256' ||
      !auth.state
    )
      return invalid()
    if (!auth.scope.includes(SCOPE) || auth.scope.some((v) => v !== SCOPE))
      return redirect(authorizationErrorRedirect(auth, 'invalid_scope'))
    if (!user) return login(demoOwner(env))
    const details = await oauth.describeConsent(auth)
    const txn = await oauth.beginConsent(auth)
    // Bind the consent form to the exact signed-in account as well as its browser.
    const key = await consentKey(txn.handle)
    await env.DB.prepare('INSERT INTO challenges VALUES(?,?,?,?,?)')
      .bind(key, 'authorize', '', user.id, Math.floor(Date.now() / 1000) + 600)
      .run()
    return consent(user, details, txn.handle, txn.headers)
  }
  if (req.method !== 'POST' || !user || !sameOrigin(req)) return invalid(403)
  const form = await req.clone().formData()
  const handle = form.get('handle')
  if (typeof handle !== 'string' || handle.length > 4096) return invalid()
  const key = await consentKey(handle)
  const bound = await env.DB.prepare(
    "DELETE FROM challenges WHERE digest=? AND action='authorize' AND owner=? AND expires>? RETURNING owner",
  )
    .bind(key, user.id, Math.floor(Date.now() / 1000))
    .first()
  if (!bound)
    return page(
      'Start a new connection',
      '<p>This approval has already been used or expired. Return to ChatGPT to check the connection. If it is still pending, cancel and choose Connect again.</p>',
      new Headers(),
      403,
    )
  if (form.get('decision') !== 'approve') {
    const denied = await oauth.denyConsent(req, handle)
    return new Response(null, { status: 303, headers: denied.headers })
  }
  const grant = await oauth.approveConsent(req, handle, { scope: [SCOPE] })
  const result = await oauth.completeAuthorization({
    request: grant.request,
    userId: user.id,
    scope: [SCOPE],
    metadata: {},
    props: { owner: user.id, generation: user.generation },
  })
  grant.headers.set('Location', result.redirectTo)
  return new Response(null, { status: 303, headers: grant.headers })
}

// Keep the embedded document small. Do not send every voice recording in
// resources/read. Only the public sample selected by the user is fetched.
const sampleRoot = ORIGIN + '/samples/'
const embeddedPanel = panel
  .replace('data:image/webp;base64,__ART__', sampleRoot + 'studio.webp')
  .replace("appInfo:{name:'FrameLab',version:'2.0.1'}", `appInfo:{name:'FrameLab',version:'${VERSION}'}`)
  .replace(
    'Uint8Array.from(atob(sounds[k]),c=>c.charCodeAt(0)).buffer',
    "await (await fetch(sounds[k],{credentials:'omit',referrerPolicy:'no-referrer'})).arrayBuffer()",
  )
  .replace("'data:audio/mpeg;base64,'+sounds[k]", 'sounds[k]')
const embeddedAssets = {
  host: ORIGIN,
  sounds: JSON.stringify(
    Object.fromEntries(['ellis', 'mira', 'reed'].map((name) => [name, sampleRoot + name + '.mp3'])),
  ),
}
function widgetResponse(payload) {
  if (payload.error) {
    console.warn('FrameLab resource request failed', payload.error.code)
    return Response.json(payload)
  }
  const { uri, mimeType, text, _meta } = payload.result.contents[0]
  const meta = {
    ..._meta,
    ui: { ..._meta.ui, csp: { connectDomains: [ORIGIN], resourceDomains: [ORIGIN] } },
    'openai/widgetDomain': ORIGIN,
    'openai/widgetCSP': {
      connect_domains: [ORIGIN],
      resource_domains: [ORIGIN],
      redirect_domains: [ORIGIN],
    },
  }
  payload.result.contents = [{ uri, mimeType, text, _meta: meta }]
  console.info('FrameLab widget served', text.length)
  return Response.json(payload)
}

// Reconstruct internal requests with a verified owner. Client-supplied identity,
// cookies and bearer tokens are never forwarded to the shared Studio service.
async function callStudio(req, env, owner, web) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return invalid(415)
  const body = await req.text()
  if (body.length > 131072) return invalid(413)
  const data = JSON.parse(body)
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid()
  const widget = env.HOSTING === 'vercel' && data.method === 'resources/read'
  if (web && data.method !== 'tools/call') return invalid(403)
  if (
    owner.startsWith('review-') &&
    ['begin', 'finish', 'failed', 'uncertain'].includes(data.params?.name)
  )
    return invalid(403)
  const headers = { 'Content-Type': 'application/json', 'oai-authenticated-user-id': owner }
  if (web) {
    headers.Origin = ORIGIN
    headers['X-Frame-Request'] = '1'
  }
  const result = await serve(
    new Request(ORIGIN + (web ? '/actions' : '/mcp'), { method: 'POST', body, headers }),
    env.DB,
    widget ? embeddedPanel : panel,
    logic,
    widget ? embeddedAssets : assets,
  )
  if (widget) return widgetResponse(await result.json())
  if (data.method !== 'tools/list') return result
  const json = await result.json()
  for (const tool of json.result.tools) {
    tool.securitySchemes = [{ type: 'oauth2', scopes: [SCOPE] }]
    tool._meta.securitySchemes = tool.securitySchemes
  }
  return Response.json(json)
}
async function api(req, env, ctx) {
  const { owner, generation } = ctx.props || {}
  if (!owner || (owner.startsWith('review-') && owner !== demoOwner(env))) return invalid(401)
  const member = await env.DB.prepare('SELECT 1 FROM members WHERE id=? AND generation=?')
    .bind(owner, generation)
    .first()
  if (!member)
    return new Response(null, {
      status: 401,
      headers: {
        'WWW-Authenticate':
          'Bearer error="invalid_token", resource_metadata="' +
          ORIGIN +
          '/.well-known/oauth-protected-resource/mcp"',
      },
    })
  return callStudio(req, env, owner, false)
}
async function app(req, env) {
  const url = new URL(req.url),
    path = url.pathname
  if (path === '/privacy' && req.method === 'GET') return privacy(env.HOSTING === 'vercel')
  if (path === '/.well-known/openai-apps-challenge' && env.OPENAI_CHALLENGE && req.method === 'GET')
    return new Response(env.OPENAI_CHALLENGE, { headers: { 'Content-Type': 'text/plain' } })
  if (path.startsWith('/session/')) return authenticate(req, env, path)
  const user = await current(req, env)
  if (path === '/authorize') return authorize(req, env, user)
  if (path === '/actions') {
    if (!user) return invalid(401)
    if (!sameOrigin(req) || req.headers.get('X-Frame-Request') !== '1') return invalid(403)
    return callStudio(req, env, user.id, true)
  }
  if (['/disconnect', '/delete', '/logout'].includes(path)) {
    if (req.method !== 'POST' || !sameOrigin(req)) return invalid(403)
    return accountChange(req, env, path, user)
  }
  if (req.method !== 'GET') return invalid(405)
  if (path === '/account' || path === '/login')
    return user ? account(user, url.searchParams.get('revoked') === '1') : login(demoOwner(env))
  if (path === '/' || path === '/brief') {
    const clientId =
      user &&
      !user.id.startsWith('review-') &&
      /^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(env.YOUTUBE_CLIENT_ID || '')
        ? env.YOUTUBE_CLIENT_ID
        : ''
    return new Response(html(panel, logic, true, { ...assets, clientId }), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  }
  return invalid(404)
}
const server = new OAuthProvider({
  apiRoute: '/mcp',
  apiHandler: { fetch: api },
  defaultHandler: { fetch: app },
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  clientIdMetadataDocumentEnabled: false,
  clientRegistrationCallback: registration,
  scopesSupported: [SCOPE],
  requiredScopes: [SCOPE],
  resourceMetadata: {
    resource: RESOURCE,
    authorization_servers: [ORIGIN],
    resource_name: 'FrameLab',
  },
  accessTokenTTL: 3600,
  refreshTokenTTL: 2592000,
})
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url),
      path = url.pathname
    if (url.origin !== ORIGIN) return invalid(421)
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      /^\/(?:sign-in\.js|favicon\.(?:ico|png|svg)|apple-touch-icon\.png|site\.webmanifest|(?:media|icon)\/[\w.-]+)$/.test(
        path,
      )
    )
      return env.ASSETS.fetch(req)
    if (Number(req.headers.get('content-length') || 0) > 131072) return invalid(413)
    let res
    try {
      const max =
        path === '/register'
          ? 20
          : path === '/authorize'
            ? 60
            : path.startsWith('/session/')
              ? 30
              : 0
      if (max && !(await limit(req, env.DB, path.startsWith('/session/') ? '/session' : path, max)))
        return invalid(429)
      if (path.startsWith('/mcp') && path !== '/mcp') return invalid(404)
      res = await server.fetch(req, env, ctx)
    } catch (e) {
      if (e instanceof AuthorizationError && e.redirectTo) res = redirect(e.redirectTo)
      else if (
        e instanceof AuthorizationError ||
        e instanceof SyntaxError ||
        e instanceof TypeError
      )
        res = page(
          'Try connecting again',
          '<p>The request was invalid or expired. Start again from ChatGPT.</p>',
          new Headers(),
          400,
        )
      else res = invalid(503)
    }
    const out = new Response(res.body, res)
    out.headers.set('Cache-Control', 'no-store')
    out.headers.set('X-Frame-Options', 'DENY')
    out.headers.set('X-Content-Type-Options', 'nosniff')
    out.headers.set('Referrer-Policy', 'strict-origin')
    return out
  },
}
