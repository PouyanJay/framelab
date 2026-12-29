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
    if (url.pathname === '/brief' && url.search === '?unlinked') {
      const body=(await response.text()).replace('let pluginId="plugin_framelab_fixture"', 'let pluginId=""')
        .replace(/const handoffPin="[^"]*"/,'const handoffPin="'+createHash('sha256').update('plugin_framelab_fixture').digest('hex')+'"')
      return route.fulfill({status:response.status, headers, body})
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
  await tab.waitForSelector('nav a[href*="/login"]')
  assert.equal(await tab.locator('#brief-more').count(),0)
  await tab.goto(ORIGIN + '/#channel')
  await tab.waitForSelector('[data-tab=channel][aria-pressed=true]')
  await tab.waitForSelector('a[href="/login?return_to=%2F%3Fview%3Dchannel"]')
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
  await tab.click('#surprise')
  assert.equal(await tab.locator('[data-idea]').count(),3)
  const first=await tab.innerText('[data-idea="0"]')
  await tab.click('#other-ideas')
  assert.notEqual(await tab.innerText('[data-idea="0"]'),first)
  await tab.click('[data-idea="0"]')
  const chosen=await tab.inputValue('#idea')
  assert.ok(chosen.length>20)
  await tab.click('#surprise')
  await tab.click('[data-idea="2"]')
  assert.ok((await tab.inputValue('#idea')).startsWith(chosen))
  await tab.click('#surprise')
  await tab.click('#research')
  assert.equal(await tab.innerText('#review-title'),'Research request')
  await tab.click('#back')
  await tab.fill('#idea','A neon sign in the rain')
  await tab.click('#visual-settings summary')
  for(const width of [320,390,710]){
    await tab.setViewportSize({width,height:844})
    const buttons=await tab.locator('.look-tools button').evaluateAll(nodes=>nodes.map(b=>b.getBoundingClientRect().toJSON()))
    assert.equal(buttons.length,3)
    assert(buttons.every((b,i)=>b.top===buttons[0].top&&b.height>=44&&(!i||b.left>buttons[i-1].right)))
  }
  await tab.setViewportSize({width:390,height:844})
  await tab.click('#more-looks')
  assert.equal(await tab.locator('[data-look]').count(),18)
  await tab.click('[data-look="12"]')
  await tab.click('#design-colors')
  const shares=()=>tab.locator('.mix-row [type=number]').evaluateAll(nodes=>nodes.map(el=>+el.value))
  assert.deepEqual(await shares(),[20,20,20,20,20])
  for(const width of [320,390,710]){
    await tab.setViewportSize({width,height:840})
    assert(await tab.locator('#fl-sheet').evaluate(el=>el.scrollWidth<=el.clientWidth))
  }
  await tab.setViewportSize({width:390,height:844})
  await tab.fill('.mix-row .hex','nope')
  assert.ok(await tab.isDisabled('#apply-mix'))
  await tab.fill('.mix-row .hex','334455')
  await tab.fill('.mix-row [type=number]','60')
  await tab.press('.mix-row [type=number]','Enter')
  assert.deepEqual(await shares(),[60,10,10,10,10])
  await tab.click('#add-color')
  assert.equal((await shares()).reduce((a,b)=>a+b),100)
  await tab.click('[aria-label="Remove color 6"]')
  await tab.click('#equal')
  await tab.click('#apply-mix')
  const swatch=section=>tab.getAttribute(section+' .color-band span:first-child','title')
  assert.equal(await swatch('#visual-settings'),'#334455 · 20%')
  const png=await tab.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=128;canvas.height=72
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#113355';ctx.fillRect(0,0,96,72)
    ctx.fillStyle='#ff9010';ctx.fillRect(96,0,32,72)
    return canvas.toDataURL().split(',')[1]
  })
  const reference={name:'private.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')}
  const requests=[]
  const track=req=>requests.push(req.url())
  tab.on('request',track)
  await tab.setInputFiles('#visual-files',reference)
  await tab.waitForSelector('#apply-reference')
  assert.equal(await swatch('#reference-preview'),'#113355 · 75%')
  assert.doesNotMatch(await tab.innerText('#reference-preview'),/#113355|Detected direction/)
  assert.equal(await tab.locator('#ref-photo canvas').count(),1)
  await tab.click('#edit-reference')
  await tab.fill('.mix-row .hex','884433')
  await tab.click('#apply-mix')
  assert.equal(await swatch('#reference-preview'),'#884433 · 75%')
  await tab.click('#ref-lighting')
  await tab.click('[data-setting="Bright"]')
  await tab.click('#sheet-close')
  assert.equal(await swatch('#visual-settings'),'#334455 · 20%')
  await tab.setInputFiles('#visual-files',reference)
  await tab.waitForSelector('#apply-reference')
  await tab.setInputFiles('#new-images',[reference,reference])
  await tab.click('[data-photo="1"]')
  assert.equal(await tab.getAttribute('[data-photo="1"]','aria-pressed'),'true')
  assert(await tab.isChecked('#use-ratio'))
  await tab.uncheck('#use-ratio')
  await tab.click('#ref-lighting')
  await tab.click('[data-setting="Bright"]')
  await tab.click('#ref-contrast')
  await tab.click('[data-setting="Soft"]')
  assert.equal(await tab.isChecked('#use-ratio'),false)
  await tab.check('#use-ratio')
  await tab.click('#apply-reference')
  assert.equal(await tab.getAttribute('#pick-typography','aria-label'),'Typography')
  assert.equal(await tab.textContent('#pick-framing span'),'16:9')
  assert.match(await tab.inputValue('[data-key=styleNote]'),/Bright lighting, soft tonal contrast/)
  tab.off('request',track)
  assert.deepEqual(requests,[])
  await tab.click('#voice-settings summary')
  for(const width of [320,390,600,660,710,1280]){
    await tab.setViewportSize({width,height:844})
    const items=await tab.locator('.voices>div:visible').evaluateAll(rows=>rows.map(row=>{
      const description=row.querySelector('small')
      const {x,y}=row.getBoundingClientRect()
      return {x,y,clipped:description.scrollWidth>description.clientWidth}
    }))
    assert.equal(items.length,width>=660?4:3)
    assert.equal(items[0].y===items[1].y,width>=660)
    assert.equal(items[0].x===items[1].x,width<660)
    assert(items.every(item=>!item.clipped))
  }
  await tab.setViewportSize({width:390,height:844})
  await tab.click('#more-voices')
  await tab.click('[data-voice=luna]')
  await tab.click('#pick-accent')
  await tab.getByRole('button',{name:'Canadian English',exact:true}).click()
  await tab.click('#pick-tone')
  await tab.fill('#choose-word','A soft radio delivery')
  await tab.press('#choose-word','Enter')
  await tab.click('#preview')
  const packageText=await tab.innerText('#brief-review')
  for(const text of ['#113355 · 75%','#FF9010 · 25%','Luna','Canadian English','A soft radio delivery']){
    assert.ok(packageText.includes(text),text)
  }
  assert.equal(await tab.innerText('#send'),'Continue in ChatGPT')
  assert.equal(await tab.isEnabled('#send'),true)
  const target='https://chatgpt.com/plugins/plugin_framelab_fixture/app/show_studio'
  await tab.route(target+'*',route=>route.fulfill({contentType:'text/html',body:'<p>Mock host</p>'}))
  await tab.click('#send')
  await tab.waitForURL(target+'*')
  const id=new URL(tab.url()).searchParams.get('path').slice('/brief/'.length)
  assert.match(id,/^[0-9a-f-]{36}$/)
  assert.equal(tab.url(),target+'?path='+encodeURIComponent('/brief/'+id))
  await tab.goto(ORIGIN+'/')
  await tab.waitForFunction(()=>!checkingSession)
  const lookup=await tab.evaluate(id=>call('list_jobs',{id}),id)
  const job=lookup.jobs[0]
  assert.equal(job.topic,'A neon sign in the rain')
  assert.equal(job.preferences.voice,'luna')
  assert.match(job.preferences.palette,/#113355 75%/)
  assert.equal(job.state,'draft')
  assert.equal(lookup.jobs.length,1)
  assert.equal(lookup.jobs[0].intent,'build')
  assert.equal(lookup.jobs[0].preferences.accent,'Canadian English')
  console.log('PASS local ideas, palette, private image analysis, linked package and owner-scoped draft lookup')

  if(!await tab.isVisible('#pick-length'))await tab.click('#tune')
  await tab.fill('#idea', 'Follow one molecule for 45 seconds.')
  await tab.click('#pick-length')
  assert(await tab.isVisible('#fl-sheet'))
  assert.equal(await tab.isVisible('#choices'),false)
  assert.equal(await tab.isVisible('#long-durations'),false)
  const originalLength=await tab.innerText('#value-length')
  await tab.click('#custom-length')
  assert(await tab.isDisabled('#save-duration'))
  await tab.fill('#duration','2 minutes')
  await tab.press('#duration','Escape')
  await tab.waitForSelector('#custom-length')
  assert.equal(await tab.innerText('#value-length'),originalLength)
  await tab.click('#custom-length')
  await tab.fill('#duration','45 seconds')
  await tab.press('#duration','Enter')
  assert.equal(await tab.innerText('#value-length'),'45 seconds')
  await tab.click('#pick-length')
  assert.equal(await tab.getAttribute('#custom-length','aria-pressed'),'true')
  await tab.click('#more-durations')
  await tab.getByRole('button',{name:'5–10 minutes',exact:true}).click()
  await tab.getByText('Which length should we use?').waitFor()
  await tab.click('#preview')
  assert.equal(await tab.isVisible('#brief-review'),false)
  await tab.click('[data-side="prompt"]')
  assert.equal(await tab.innerText('#value-length'),'45 seconds')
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
  assert.equal(await tab.locator('#as-text').count(),0)
  assert.deepEqual(await tab.evaluate(()=>window.copies),[])
  await tab.click('#back')
  await tab.fill('#idea','First line')
  await tab.press('#idea','Shift+Enter')
  assert.equal(await tab.inputValue('#idea'),'First line\n')
  await tab.press('#idea','Enter')
  assert.match(await tab.innerText('#brief-review'),/30 fps/)
  assert.match(await tab.innerText('#brief-review'),/Mira/)
  await tab.click('#back')
  await tab.click('#voice-settings summary')
  assert.equal(await tab.getByRole('button',{name:'Play Mira'}).isVisible(),true)
  assert.equal(await tab.locator('#tuning').evaluate(el=>el.open),true)
  await tab.fill('[data-key="voiceNote"]','Slow')
  await tab.press('[data-key="voiceNote"]','Enter')
  assert.equal(await tab.inputValue('[data-key="voiceNote"]'),'Slow\n')
  await tab.press('[data-key="voiceNote"]','Control+Enter')
  assert.equal(await tab.evaluate(()=>window.copies.length),0)
  await tab.click('#back')
  await tab.click('#video-settings summary')
  assert.equal(await tab.isVisible('#pick-accent'),false)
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
  assert.equal(await tab.evaluate(()=>document.querySelector('#preview').closest('[inert]')!==null),true)
  await tab.click('#cancel-mic')
  assert.equal(await tab.inputValue('#idea'),'Explain orbital drag in French.')
  await tab.click('[data-dictate="topic"]')
  await tab.click('#stop-mic')
  assert.equal(await tab.innerText('#mic-live'),'A cold open.')
  await tab.click('#insert-words')
  assert.match(await tab.inputValue('#idea'),/A cold open\./)
  assert.equal(await tab.evaluate(()=>window.copies.length),0)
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
  assert.equal(await tab.locator('#agents-settings textarea').count(),0)
  await tab.click('#team-notes')
  await tab.fill('#team-note','Check motion')
  await tab.click('#save-note')
  await tab.click('[aria-label="Increase review passes"]')
  await tab.click('[aria-label="Decrease retries"]')
  await tab.click('[data-choice="Pick roles"]')
  await tab.check('[data-enable="1"]')
  await tab.click('[data-edit-role="1"]')
  await tab.fill('#role-task','Draft the script')
  await tab.click('#save-role')
  await tab.click('#use-team')
  await tab.click('[data-choice="Custom team"]')
  await tab.fill('#role-name','Fact checker')
  await tab.fill('#role-task','Check facts')
  await tab.click('#save-role')
  await tab.click('#sheet-close')
  assert.equal(await tab.innerText('#team-roles strong'),'Writer')
  await tab.click('#preview')
  const team=await tab.innerText('#brief-review')
  for(const text of ['Check motion','Writer — Draft the script','2 review passes'])assert.ok(team.includes(text),text)
  await tab.click('[data-edit=agents]')
  await tab.click('#team-notes')
  await tab.fill('#team-note','Temporary')
  await tab.click('#save-note')
  await tab.click('#revert')
  assert.match(await tab.innerText('#brief-review'),/Check motion/)
  await tab.click('#back')
  await tab.click('[data-choice="Custom team"]')
  await tab.fill('#role-name','Fact checker')
  await tab.fill('#role-task','Check facts')
  await tab.click('#review-role')
  assert.equal(await tab.innerText('#review-title'),'Review assignment')
  assert.match(await tab.innerText('#brief-review'),/Check facts/)
  assert.doesNotMatch(await tab.innerText('#brief-review'),/Draft the script/)
  await tab.click('#back')
  await tab.click('#schedule-settings summary')
  assert.equal(await tab.isVisible('#schedule-settings #pick-cadence'),true)
  assert.equal(await tab.locator('#agents-settings #pick-cadence').count(),0)
  assert.equal(await tab.locator('#set-time,#schedule').count(),0)
  await tab.setViewportSize({width:320,height:844})
  await tab.click('[data-choice=Repeat]')
  await tab.click('#set-time')
  await tab.click('[data-day=Friday]')
  await tab.fill('#timing','09:30')
  await tab.click('#time-save')
  await tab.click('#pick-zone')
  await tab.fill('#choose-word','America/Vancouver')
  await tab.press('#choose-word','Enter')
  await tab.click('#schedule')
  assert.equal(await tab.innerText('#review-title'),'Review schedule')
  assert.match(await tab.innerText('#brief-review'),/Weekly · Friday · 09:30 · America\/Vancouver/)
  await tab.click('#edit-timing')
  await tab.click('#frequency')
  await tab.click('[data-repeat=Custom]')
  await tab.click('#set-time')
  await tab.fill('#timing','Last Friday at noon')
  await tab.click('#time-save')
  await tab.click('#set-time')
  assert.equal(await tab.inputValue('#timing'),'Last Friday at noon')
  await tab.click('#sheet-close')
  await tab.click('[data-choice=Once]')
  await tab.click('#set-time')
  assert(await tab.isDisabled('#time-save'))
  await tab.fill('#timing','2031-07-28T14:00')
  await tab.click('#time-save')
  await tab.click('#schedule')
  assert.match(await tab.innerText('#brief-review'),/Once · 2031-07-28 14:00 · America\/Vancouver/)
  await tab.click('#back')
  await tab.click('[data-choice=Manual]')
  assert.equal(await tab.locator('#set-time,#schedule').count(),0)
  console.log('PASS team choices, role editing and assignment, schedule controls, timing and zone review')
  await tab.setViewportSize({width:390,height:844})
  await tab.evaluate(()=>{window.SpeechRecognition=window.webkitSpeechRecognition=undefined})
  await tab.click('[data-dictate="topic"]')
  await tab.waitForSelector('.mic-fallback')
  assert.equal(await tab.evaluate(()=>document.activeElement.id),'idea')
  console.log('PASS Brief 320–1280px, guided entry, custom rows, visual and sound choices, preview edits, inline speech and fallback')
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
  // Save a real private handoff, then simulate the ChatGPT-side reply against
  // that same account and revision without using a model or contacting YouTube.
  await tab.waitForFunction(()=>read && !checkingSession)
  await tab.click('[data-tab=brief]')
  await tab.fill('#idea','Raindrops on a city street')
  await tab.click('[data-publish]')
  await tab.click('#pick-titleStyle')
  await tab.getByRole('option',{name:'Custom',exact:true}).click()
  await tab.waitForSelector('[data-dictate=titleGuide]')
  await tab.fill('[data-key=titleGuide]','A question, no hype')
  await tab.click('#pick-descriptionStyle')
  await tab.getByRole('option',{name:'Educational',exact:true}).click()
  await tab.click('#plan-build')
  assert.match(await tab.innerText('#brief-review'),/A question, no hype/)
  await tab.click('#send')
  await tab.waitForURL(target+'*')
  const savedId=new URL(tab.url()).searchParams.get('path').slice('/brief/'.length)
  await tab.goto(ORIGIN+'/#jobs')
  await tab.waitForFunction(()=>read && !checkingSession)
  await tab.click('#drafts')
  await tab.locator('[data-job]').filter({hasText:'Raindrops on a city street'}).click()
  await tab.waitForSelector('[data-key=titleGuide]')
  const sentDraft=await tab.evaluate(async()=>{
    const job=await prepareCopy('both')
    render()
    return job
  })
  assert.equal(sentDraft.id,savedId)
  assert.equal(sentDraft.preferences.descriptionStyle,'Educational')
  await tab.evaluate(async ({id,updated})=>call('update_job',{id,updated,suggestions:{
   titles:['What a raindrop shows','Rain in motion','City reflections'],description:'A walk in the rain.'
  }}),sentDraft)
  await tab.click('#check-writing')
  await tab.click('#title-options')
  await tab.click('[data-title-index="1"]')
  assert.equal(await tab.inputValue('#copy-title'),'Rain in motion')
  await tab.fill('#copy-description','Edited by the creator.')
  await tab.click('#approve-copy')
  await tab.waitForSelector('.approved')
  await tab.waitForFunction(()=>current.copy.status==='approved'&&!area.inert)
  await tab.fill('#copy-title','A revised title')
  assert.equal(await tab.isVisible('.approved'),false)
  assert.equal(await tab.isVisible('[data-state=ready]'),false)
  await tab.click('#jobSave')
  await tab.waitForFunction(()=>current.copy.status==='review'&&!dirty)
  assert.equal(await tab.evaluate(()=>current.preferences.description),'Edited by the creator.')
  assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await tab.click('[data-rewrite=description]')
  await tab.waitForSelector('#review-title')
  assert.match(await tab.innerText('#brief-review'),/Edited by the creator/)
  await tab.click('#back')
  await tab.waitForSelector('#copy-title')
  console.log('PASS writing style, linked handoff, title selection, editing, approval and re-review')
  await tab.goto(ORIGIN+'/brief?unlinked')
  await tab.waitForFunction(()=>!checkingSession)
  await tab.fill('#idea','An unlinked private brief')
  await tab.click('#preview')
  assert.equal(await tab.innerText('#send'),'Save for ChatGPT')
  await tab.click('#send')
  await tab.waitForFunction(()=>sent&&!area.inert)
  assert.match(await tab.innerText('#action-note'),/Publish → Drafts/)
  assert.equal(await tab.evaluate(()=>current.topic),'An unlinked private brief')
  assert.equal(await tab.evaluate(()=>current.copy.status),'plan')
  assert.equal(tab.url(),ORIGIN+'/brief?unlinked')
  await tab.click('#back')
  console.log('PASS no direct link saves the brief privately and never claims a send')
  const unlinked=ORIGIN+'/brief?unlinked'
  await tab.goto(unlinked+'#connect=plugin_untrusted')
  await tab.reload()
  await tab.waitForFunction(()=>!checkingSession)
  assert.equal(await tab.evaluate(()=>canContinue),false)
  await tab.goto(ORIGIN+'/')
  await tab.goto(unlinked+'#connect=plugin_framelab_fixture')
  await tab.waitForFunction(()=>!checkingSession)
  assert.equal(tab.url(),unlinked)
  assert.equal(await tab.evaluate(()=>canContinue),true)
  await tab.reload()
  await tab.waitForFunction(()=>!checkingSession)
  await tab.fill('#idea','Private handoff')
  await tab.click('#preview')
  assert.equal(await tab.innerText('#send'),'Continue in ChatGPT')
  await tab.click('#send')
  await tab.waitForURL(target+'*')
  assert.equal(new URL(tab.url()).searchParams.size,1)
  assert.equal(tab.url().includes('Private'),false)
  await tab.goto(ORIGIN+'/')
  await tab.waitForFunction(()=>!checkingSession)
  console.log('PASS verified private app link, reload, stripped fragment and correct ChatGPT destination')
  await tab.click('[data-tab=brief]')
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
