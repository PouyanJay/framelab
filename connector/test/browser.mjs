// Browser QA against an in-memory worker. Never contacts the real hostname.
import { createRequire } from 'node:module'
import { runtime } from './runtime.mjs'
import { randomBytes, createHash } from 'node:crypto'
import { REDIRECT, SCOPE, RESOURCE, ORIGIN } from '../config.mjs'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const { mf, fetch } = await runtime()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  headless: true,
})
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  })
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== ORIGIN) return route.abort()
    const response = await fetch(url.pathname + url.search, {
      method: req.method(),
      headers: await req.allHeaders(),
      body: req.postDataBuffer(),
    })
    const headers = Object.fromEntries(response.headers)
    delete headers['content-length']
    delete headers['content-encoding']
    if (headers['set-cookie']) headers['set-cookie'] = response.headers.getSetCookie().join('\n')
    // Playwright does not route the destination of a synthetic HTTP redirect.
    // Verify the actual location. Render a local confirmation for the next step.
    if (response.status === 303) {
      if (url.pathname === '/logout') assert.equal(headers.location, '/login')
      else if (url.pathname === '/authorize') {
        const target = new URL(headers.location)
        assert.equal(target.origin + target.pathname, REDIRECT)
        assert.ok(target.searchParams.has('code'))
        assert.equal(target.searchParams.get('iss'), ORIGIN)
      } else throw Error('Unexpected redirect')
      headers['content-type'] = 'text/html'
      delete headers.location
      return route.fulfill({
        status: 200,
        headers,
        body: url.pathname === '/logout' ? '<p>Signed out</p>' : '<p>Connected</p>',
      })
    }
    await route.fulfill({
      status: response.status,
      headers,
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  const tab = await context.newPage()
  tab.setDefaultTimeout(5000)
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  tab.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname)
  })
  const virtual = await context.newCDPSession(tab)
  await virtual.send('WebAuthn.enable')
  await virtual.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  await tab.goto(ORIGIN + '/login')
  if (process.env.QA_DIR) await tab.screenshot({ path: process.env.QA_DIR + '/mobile.png' })
  await tab.click('#create')
  await tab.waitForURL(ORIGIN + '/')
  await tab.waitForSelector('#account-link')
  await tab.click('[data-tab="jobs"]')
  await tab.waitForSelector('#screen')
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await tab.click('#account-link')
  await tab.waitForSelector('form[action="/logout"]')
  const title = await tab.innerText('h1')
  await tab.click('form[action="/logout"] button')
  await tab.getByText('Signed out').waitFor()
  await tab.goto(ORIGIN + '/login')
  await tab.setViewportSize({ width: 1280, height: 800 })
  await tab.click('#signin')
  await tab.waitForURL(ORIGIN + '/')
  await tab.click('#account-link')
  await tab.waitForSelector('form[action="/logout"]')
  assert.equal(await tab.innerText('h1'), title)
  const reg = await fetch('/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      redirect_uris: [REDIRECT],
      client_name: 'ChatGPT',
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  })
  const { client_id } = await reg.json()
  const auth = new URLSearchParams({
    client_id,
    response_type: 'code',
    state: randomBytes(24).toString('hex'),
    code_challenge: createHash('sha256').update(randomBytes(32)).digest('base64url'),
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT,
    resource: RESOURCE,
    scope: SCOPE,
  })
  await tab.goto(ORIGIN + '/authorize?' + auth)
  if (process.env.QA_DIR) await tab.screenshot({ path: process.env.QA_DIR + '/consent.png' })
  await tab.getByRole('button', { name: 'Allow access' }).click()
  await tab.getByText('Connected').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS virtual passkey enrollment, Jobs at 390px, sign-out, return to same account and consent at 1280px',
  )
} finally {
  await browser.close()
  await mf.dispose()
}
