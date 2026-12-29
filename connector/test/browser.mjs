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
  const serveOffline = async (route) => {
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
  }
  await context.route('**/*', serveOffline)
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
  await tab.goto(ORIGIN + '/#jobs')
  await tab.getByText('Sign in to FrameLab', { exact: true }).waitFor()
  assert.equal(await tab.locator('#connect,#openupload,#inspect,a[href*="studio.youtube.com"]').count(),0)
  await tab.getByRole('heading',{name:'Release drafts'}).waitFor()
  assert.equal(await tab.locator('a[href*="/login"]:visible').count(),1)
  await tab.goto(ORIGIN + '/#agents')
  await tab.waitForSelector('#agents-settings #pick-mode')
  assert.equal(await tab.locator('a[href*="/login"]:visible').count(),0)
  await tab.click('#brief-more')
  await tab.waitForSelector('#fl-sheet a[href*="/login"]')
  await tab.click('#sheet-close')
  await tab.goto(ORIGIN + '/#channel')
  await tab.waitForSelector('[data-tab=channel][aria-pressed=true]')
  await tab.goto(ORIGIN + '/login')
  if (process.env.QA_DIR) await tab.screenshot({ path: process.env.QA_DIR + '/mobile.png' })
  // A browser can reject the request without ever offering a passkey dialog.
  // Exercise that state in the local test page, then retry with the virtual authenticator.
  const sessions = []
  tab.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/session/')) sessions.push(path)
  })
  await tab.evaluate(() => {
    Object.defineProperty(navigator.credentials, 'create', {
      configurable: true,
      value: async () => {
        throw new DOMException('No provider', 'NotAllowedError')
      },
    })
  })
  await tab.click('#create')
  await tab.getByText('Passkey setup didn’t finish.').waitFor()
  assert.match(await tab.innerText('#passkey-help'), /Safari or Chrome/)
  assert.equal(await tab.isEnabled('#create'), true)
  assert.deepEqual(sessions, ['/session/start'])
  await tab.evaluate(() => {
    delete navigator.credentials.create
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: { isActive: false },
    })
  })
  await tab.click('#create')
  await tab.getByRole('button', { name: 'Save passkey' }).waitFor()
  assert.equal(await tab.isHidden('#passkey-help'), true)
  await tab.evaluate(() => {
    delete navigator.userActivation
  })
  await tab.click('#create')
  await tab.waitForURL(ORIGIN + '/')
  assert.deepEqual(sessions, ['/session/start', '/session/start', '/session/verify'])
  // Exercise the real web composer with a fake speech engine. No audio, Google
  // channel or external transcription request is involved.
  assert.equal(await tab.isVisible('#pick-format'),true)
  assert.equal(await tab.isVisible('#visual-settings summary'),true)
  assert.equal(await tab.isVisible('#pick-length'),false)
  await tab.click('#tune')
  assert.equal(await tab.isVisible('#pick-length'), true)
  for (const width of [320, 390, 480, 710, 1280]) {
    await tab.setViewportSize({ width, height: 844 })
    assert.equal(await tab.isVisible('#surprise span'), width > 520)
    const style=await tab.evaluate(()=>{
      const label=getComputedStyle(document.querySelector('#label-format'))
      const value=getComputedStyle(document.querySelector('#pick-format'))
      return {
        rows:new Set([...document.querySelectorAll('nav button')].map(b=>b.offsetTop)).size,
        color:label.color!==value.color,
        size:parseFloat(label.fontSize)<parseFloat(value.fontSize),
        weight:Number(label.fontWeight)<Number(value.fontWeight)
      }
    })
    assert.deepEqual(style,{rows:1,color:true,size:true,weight:true})
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await tab.setViewportSize({ width: 390, height: 844 })
  await tab.reload()
  await tab.waitForSelector('#pick-format')
  await tab.fill('#idea', 'Follow one molecule for 45 seconds.')
  await tab.click('#pick-length')
  await tab.getByRole('option',{name:'5–10 minutes'}).click()
  await tab.getByText('Which length should we use?').waitFor()
  await tab.click('#preview')
  assert.equal(await tab.isVisible('#brief-review'),false)
  await tab.click('[data-side="prompt"]')
  assert.equal(await tab.inputValue('[data-key="duration"]'), '45 seconds')
  await tab.click('#pick-language')
  await tab.fill('#choose-word','French')
  await tab.locator('.words button').first().click()
  await tab.fill('#idea','Explain orbital drag in English.')
  await tab.click('[data-side="settings"]')
  assert.equal(await tab.inputValue('#idea'),'Explain orbital drag in French.')
  await tab.click('#pick-audience')
  await tab.fill('#choose-word','Research assistants')
  await tab.press('#choose-word','Enter')
  await tab.click('#extras')
  await tab.getByLabel('Chapters',{exact:true}).check()
  await tab.fill('#extra-custom','A comparison worksheet')
  await tab.click('#extra-done')
  await tab.click('#preview')
  const previewText=await tab.innerText('#brief-review')
  for(const expected of ['Research assistants','French','Chapters','A comparison worksheet','45 seconds']){
    assert(previewText.includes(expected),expected)
  }
  assert.equal(await tab.locator('[data-tab="video"],[data-tab="voice"]').count(),0)
  for(const width of [320,390,480,710,1280]){
    await tab.setViewportSize({width,height:844})
    assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    assert.equal(await tab.locator('#brief-review textarea').count(),0)
  }
  await tab.setViewportSize({width:390,height:844})
  await tab.click('[data-edit=voice]')
  await tab.click('[data-voice=mira]')
  await tab.click('#done')
  assert.match(await tab.innerText('#brief-review'),/Mira/)
  await tab.click('[data-edit=video]')
  await tab.click('#pick-fps')
  await tab.getByRole('option',{name:'24',exact:true}).click()
  await tab.keyboard.press('Escape')
  assert.match(await tab.innerText('#brief-review'),/60 fps/)
  await tab.click('[data-edit=video]')
  await tab.click('#pick-fps')
  await tab.getByRole('option',{name:'30',exact:true}).click()
  await tab.click('#done')
  assert.match(await tab.innerText('#brief-review'),/30 fps/)
  await tab.click('[data-edit=audio]')
  await tab.click('#pick-music')
  await tab.getByRole('button',{name:'Ambient sounds only'}).waitFor()
  await tab.fill('#choose-word','Quiet')
  await tab.press('#choose-word','Enter')
  await tab.click('#done')
  assert.match(await tab.innerText('#brief-review'),/Quiet/)
  await tab.click('[data-edit=idea]')
  await tab.fill('#idea','Temporary')
  await tab.click('#revert')
  assert.match(await tab.innerText('#brief-review'),/orbital drag/)
  await tab.evaluate(()=>{
    window.copies=[]
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)},configurable:true})
  })
  await tab.click('#as-text')
  await tab.fill('#raw-brief','One message')
  await tab.click('#raw-use')
  assert.deepEqual(await tab.evaluate(()=>window.copies),['One message'])
  await tab.click('#back')
  await tab.fill('#idea','First line')
  await tab.press('#idea','Shift+Enter')
  assert.equal(await tab.inputValue('#idea'),'First line\n')
  await tab.press('#idea','Enter')
  assert.match(await tab.evaluate(()=>window.copies[1]),/## Video\n.*30 fps/)
  assert.match(await tab.evaluate(()=>window.copies[1]),/Mira/)
  await tab.click('#voice-settings summary')
  assert.equal(await tab.getByRole('button',{name:'Play Mira'}).isVisible(),true)
  await tab.click('#tuning summary')
  await tab.fill('[data-key="voiceNote"]','Slow')
  await tab.press('[data-key="voiceNote"]','Enter')
  assert.equal(await tab.inputValue('[data-key="voiceNote"]'),'Slow\n')
  await tab.press('[data-key="voiceNote"]','Control+Enter')
  assert.equal(await tab.evaluate(()=>window.copies.length),3)
  await tab.click('#video-settings summary')
  assert.equal(await tab.isVisible('#pick-voice'),false)
  assert.equal(await tab.innerText('#pick-fps'),'30')
  await tab.fill('#idea','Explain orbital drag in French.')
  await tab.evaluate(()=>{
    window.SpeechRecognition=class {
      start(){this.onstart();this.onresult({results:[Object.assign([{transcript:'A cold open.'}],{isFinal:true})]})}
      abort(){}
      stop(){this.onend()}
    }
  })
  await tab.click('[data-dictate="topic"]')
  assert.equal(await tab.locator('dialog[open]').count(),0)
  assert.equal(await tab.isVisible('#composer #stop-mic'),true)
  assert.equal(await tab.evaluate(()=>document.querySelector('#send').closest('[inert]')!==null),true)
  await tab.click('#cancel-mic')
  assert.equal(await tab.inputValue('#idea'),'Explain orbital drag in French.')
  await tab.click('[data-dictate="topic"]')
  await tab.click('#stop-mic')
  assert.equal(await tab.innerText('#mic-live'),'A cold open.')
  await tab.click('#insert-words')
  assert.match(await tab.inputValue('#idea'),/A cold open\./)
  assert.equal(await tab.evaluate(()=>window.copies.length),3)
  await tab.fill('#idea','First line.')
  await tab.click('[data-dictate="topic"]')
  await tab.keyboard.press('Escape')
  assert.equal(await tab.inputValue('#idea'),'First line.')
  await tab.click('#pick-language')
  await tab.click('#fl-sheet .mic')
  await tab.click('#cancel-mic')
  assert.equal(await tab.locator('dialog[open]').count(),1)
  await tab.fill('#choose-word','Multilingual')
  assert.equal(await tab.locator('.words button').count(),0)
  await tab.fill('#choose-word','')
  assert.equal(await tab.getByRole('button',{name:'Multilingual',exact:true}).count(),0)
  await tab.fill('#choose-word','English and Persian')
  await tab.press('#choose-word','Enter')
  await tab.click('#pick-format')
  await tab.getByRole('option',{name:'Custom',exact:true}).click()
  await tab.click('#pick-scope')
  await tab.getByRole('option',{name:'Custom',exact:true}).click()
  for(const width of [320,390,710,1280]){
    await tab.setViewportSize({width,height:844})
    assert(await tab.evaluate(()=>{
      const rect=q=>document.querySelector(q).getBoundingClientRect()
      return rect('#pick-format').bottom<rect('#pick-scope').top &&
        ['customFormat','customScope'].every(k=>rect('[data-key='+k+']').width>=rect('.brief-grid').width-2) &&
        document.documentElement.scrollWidth<=innerWidth
    }))
  }
  await tab.fill('[data-key=customFormat]','Field report')
  await tab.click('[data-dictate=customScope]')
  await tab.click('#insert-words')
  assert.equal(await tab.inputValue('[data-key=customScope]'),'A cold open.')
  await tab.click('#visual-settings summary')
  await tab.click('[data-look="1"]')
  assert.match(await tab.innerText('#pick-palette'),/Blueprint/)
  assert.match(await tab.innerText('#pick-typography'),/Technical mono/)
  await tab.click('#pick-typography')
  await tab.fill('#choose-word','A humanist book face')
  await tab.press('#choose-word','Enter')
  await tab.click('#preview')
  const direction=await tab.innerText('#brief-review')
  for(const value of ['Blueprint','Technical mono','A humanist book face','English and Persian','Field report','A cold open.']){
    assert.equal(direction.includes(value),value!=='Technical mono',value)
  }
  await tab.click('[data-edit=visual]')
  await tab.click('#pick-palette')
  await tab.fill('#choose-word','Custom ochre')
  await tab.press('#choose-word','Enter')
  await tab.click('#revert')
  assert.match(await tab.innerText('#brief-review'),/Blueprint/)
  await tab.click('#back')
  await tab.click('#guide')
  await tab.fill('#answer','Temporary idea')
  await tab.click('#leave-guide')
  assert.equal(await tab.inputValue('#idea'),'First line.')
  await tab.click('#guide')
  await tab.fill('#answer','Follow one molecule.')
  await tab.click('#continue')
  await tab.click('[data-answer="Researchers"]')
  await tab.click('#continue')
  await tab.click('#skip')
  await tab.click('[data-answer="2"]')
  await tab.click('#continue')
  assert.equal(await tab.inputValue('#idea'),'Follow one molecule.')
  assert.match(await tab.innerText('#pick-audience'),/Researchers/)
  assert.match(await tab.textContent('#visual-settings summary'),/Paper/)
  assert.equal(await tab.inputValue('[data-key=customScope]'),'A cold open.')
  await tab.click('#agents-settings summary')
  await tab.fill('[data-key=teamNote]','Check motion')
  await tab.click('#preview')
  await tab.click('[data-edit=agents]')
  await tab.fill('[data-key=teamNote]','Temporary')
  await tab.click('#revert')
  assert.match(await tab.innerText('#brief-review'),/Check motion/)
  await tab.click('#back')
  await tab.click('#schedule-settings summary')
  assert.equal(await tab.isVisible('#schedule-settings #pick-cadence'),true)
  assert.equal(await tab.locator('#agents-settings #pick-cadence').count(),0)
  await tab.setViewportSize({width:390,height:844})
  await tab.evaluate(()=>{window.SpeechRecognition=window.webkitSpeechRecognition=undefined})
  await tab.click('[data-dictate="topic"]')
  await tab.waitForSelector('.mic-fallback')
  assert.equal(await tab.evaluate(()=>document.activeElement.id),'idea')
  console.log('PASS Brief 320–1280px, guided entry, custom rows, visual and sound choices, preview edits, inline speech and fallback')
  await tab.click('#brief-more')
  await tab.waitForSelector('#account-link')
  await tab.goto(ORIGIN + '/brief#voice')
  await tab.getByRole('button', { name: 'Play Mira' }).waitFor()
  assert.equal(await tab.getAttribute('[data-tab=brief]','aria-pressed'),'true')
  await tab.goto(ORIGIN + '/#video')
  await tab.waitForSelector('#pick-fps')
  assert.equal(await tab.getAttribute('[data-tab=brief]','aria-pressed'),'true')
  await tab.click('[data-publish]')
  assert.equal(await tab.getAttribute('[data-tab=jobs]','aria-pressed'),'true')
  await tab.waitForSelector('#screen')
  assert.equal(await tab.locator('#connect,#inspect,#openupload').count(),0)
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.equal(await tab.locator('#send,#preview').count(),0)
  await tab.click('[data-tab=brief]')
  await tab.click('#brief-more')
  await tab.click('#account-link')
  await tab.waitForSelector('form[action="/logout"]')
  const title = await tab.innerText('h1')
  await tab.click('form[action="/logout"] button')
  await tab.getByText('Signed out').waitFor()
  await tab.goto(ORIGIN + '/login')
  await tab.setViewportSize({ width: 1280, height: 800 })
  await tab.click('#signin')
  await tab.waitForURL(ORIGIN + '/')
  await tab.click('#brief-more')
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
  const blocked = await browser.newContext({ viewport: { width: 320, height: 640 } })
  const page = await blocked.newPage()
  await blocked.route('**/*', serveOffline)
  page.setDefaultTimeout(5000)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'PublicKeyCredential', { value: undefined })
  })
  await page.goto(ORIGIN + '/authorize?' + auth)
  await page.click('#create')
  await page.getByText('Passkeys are unavailable in this browser.').waitFor({ timeout: 5000 })
  assert.match(await page.innerText('#passkey-help'), /ChatGPT Plugins/)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  if (process.env.QA_DIR)
    await page.screenshot({ path: process.env.QA_DIR + '/help.png', fullPage: true })
  await blocked.close()
  await tab.goto(ORIGIN + '/authorize?' + auth)
  if (process.env.QA_DIR) await tab.screenshot({ path: process.env.QA_DIR + '/consent.png' })
  await tab.getByRole('button', { name: 'Allow access' }).click()
  await tab.getByText('Connected').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS unavailable passkeys at 320px, interrupted signup, fresh tap, virtual passkey enrollment, Publish at 390px, sign-out, return to same account and consent at 1280px',
  )
} finally {
  await browser.close()
  await mf.dispose()
}
