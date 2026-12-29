// Run after build:vercel. All requests are local fixtures, including the host.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { buildWidget } from '../widget.mjs'
import { ORIGIN } from '../config.mjs'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const content = buildWidget('dist/public')
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.hostname === 'example.org')
      return route.fulfill({
        contentType: 'text/html',
        body: `<script>
      window.messages=[];window.fail=false;window.reads=[]
      addEventListener('message',({source:s,data:d})=>{
        if(d.method==='ui/initialize') s.postMessage({jsonrpc:'2.0',id:d.id,result:{hostContext:{'openai/deepLink':window.link},hostCapabilities:{message:{text:{}}}}},'*')
        if(d.method==='ui/message'){
          window.messages.push(d.params)
          s.postMessage({jsonrpc:'2.0',id:d.id,result:{isError:window.fail}},'*')
        }
        if(d.method==='tools/call'){
          window.reads.push(d.params)
          const args=d.params.arguments
          if(['create_job','update_job'].includes(d.params.name))window.job={
            id:args.id||'b8e23858-b985-4837-a4f7-0f6798e5dfce',updated:'2026-12-29T03:30:00.000Z',
            topic:args.topic,preferences:args,state:'draft',copy:{request:args.requestCopy}}
          s.postMessage({jsonrpc:'2.0',id:d.id,result:{structuredContent:{job:window.job,jobs:window.job?[window.job]:[]}}},'*')
        }
        if(d.method==='ui/notifications/initialized')s.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{preferences:{},tab:'voice'}}},'*')
      })
    </script><iframe src="https://example.net/widget" style="width:710px;height:800px"></iframe>`,
      })
    if (u.hostname === 'example.net')
      return route.fulfill({
        contentType: 'text/html',
        body: content,
        headers: {
          'Content-Security-Policy':
            "default-src 'none'; script-src " +
            ORIGIN +
            '; connect-src ' +
            ORIGIN +
            '; media-src ' +
            ORIGIN +
            '; style-src ' +
            ORIGIN +
            " 'unsafe-inline'; img-src " +
            ORIGIN,
        },
      })
    if (u.origin === ORIGIN && u.pathname.startsWith('/samples/'))
      return route.fulfill({
        path: 'dist/public' + u.pathname,
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
    return route.abort()
  })
  await page.goto('https://example.org')
  const frame = page.frameLocator('iframe')
  const child = page.frames()[1]
  const waitFor = async (fn) => child.waitForFunction(fn, null, { timeout: 3500 })
  const press = (name) => frame.getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  await press('All 9 voices')
  for (const name of ['Ellis','Mira','Iris','Miles','Nika','Theo','Luna','Kai','Reed']) {
    await press('Play ' + name)
    await waitFor(() => !basic && player?.buffer && ac.currentTime - startTime > 0.12)
  }
  assert(await child.evaluate(()=>[...document.querySelectorAll('.envelope')].every(el=>{
    const wave=el.getBoundingClientRect(),name=el.nextElementSibling.getBoundingClientRect()
    const bars=[...el.children].filter(bar=>bar.offsetWidth>0)
    return bars.length>=12 && wave.width>=44 && wave.width<el.parentElement.clientWidth &&
      el.parentElement.querySelector('small').scrollWidth<=el.parentElement.querySelector('small').clientWidth &&
      wave.right<name.left && Math.abs(wave.y+wave.height/2-name.y-name.height/2)<2
  })))
  assert(await frame.locator('#tuning').evaluate(el=>el.open))
  const adjust = (key) => frame.getByRole('slider', { name: key, exact: true }).press('ArrowRight')
  await adjust('Pitch')
  await waitFor(() => !basic && player?.playbackRate.value > 1)
  await adjust('Speed')
  await waitFor(
    () =>
      speed > 1 &&
      Math.abs(
        player.buffer.duration / player.playbackRate.value - clips.get('reed').duration / speed,
      ) < 0.001,
  )
  await adjust('Voice gain')
  await waitFor(() => level.gain.value > 1)
  const selection=await child.evaluate(()=>p.voice)
  await press('Pause Reed')
  await waitFor(() => paused && ac.state==='suspended')
  const before=await child.evaluate(()=>player.playbackRate.value)
  await adjust('Pitch')
  await waitFor(() => paused && ac.state==='suspended' && retuneOnResume)
  await press('Resume Reed')
  await waitFor(() => !paused && ac.state==='running' && player?.buffer)
  assert(await child.evaluate(()=>player.playbackRate.value)>before)
  await press('Pause Reed')
  await waitFor(() => paused && ac.state==='suspended')
  await press('Resume Reed')
  await waitFor(() => !paused && ac.state==='running')
  assert.equal(await child.evaluate(()=>p.voice),selection)
  await press('Publish')
  await waitFor(() => player === null && !active && level === null)
  assert.equal(await frame.locator('#openupload').count(),0)
  await press('Existing videos')
  await frame.getByText('Existing YouTube videos').waitFor({state:'visible',timeout:3500})
  await frame.getByText('Manage existing videos in Studio').waitFor({ state: 'visible', timeout: 3500 })
  await press('Brief')
  await frame.getByText('Mira', { exact: true }).first().waitFor({ state: 'visible', timeout: 3500 })
  assert.equal(await frame.locator('[data-tab=voice],[data-tab=video]').count(),0)
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme})
    assert(await child.evaluate(()=>{
      const label=getComputedStyle(document.querySelector('#label-accent'))
      const value=getComputedStyle(document.querySelector('#pick-accent'))
      return label.color!==value.color && parseFloat(value.fontSize)>parseFloat(label.fontSize)
    }))
  }
  await frame.locator('#idea').fill('Describe atmospheric drag at 30 fps.')
  await frame.getByText('Which frame rate should we use?').waitFor({timeout:3500})
  await frame.locator('[data-side="prompt"]').click()
  await press('Review package')
  assert.match(await frame.locator('#brief-review').innerText(), /30 fps/)
  assert.equal(await frame.getByRole('button', {name:'Build in this chat'}).isVisible(), true)
  assert.equal(await page.evaluate(()=>messages.length),0)
  await page.evaluate(()=>window.fail=true)
  await press('Build in this chat')
  await frame.getByText(/Delivery unconfirmed/).waitFor({timeout:3500})
  assert.equal(await page.evaluate(()=>messages.length),1)
  await page.evaluate(()=>window.fail=false)
  await press('Edit as text')
  await frame.locator('#raw-brief').fill('One-time message')
  await frame.locator('#raw-use').click()
  await frame.locator('#send:disabled').waitFor({timeout:3500})
  assert.equal(await page.evaluate(()=>messages.at(-1).content[0].text),'One-time message')
  const id='b8e23858-b985-4837-a4f7-0f6798e5dfce'
  await page.addInitScript(id=>{
    window.job={id,topic:'Follow the last raindrop',state:'draft',intent:'build',
      preferences:{voice:'iris',tone:'Warm',palette:'Custom — #AAAAAA 70%, #000000 30%'}}
    window.link={url:'/brief/'+id}
  },id)
  await page.reload()
  await frame.getByText('Follow the last raindrop',{exact:true}).waitFor({timeout:3500})
  assert.deepEqual(await page.evaluate(()=>reads),[{name:'list_jobs',arguments:{id}}])
  assert.equal(await page.evaluate(()=>messages.length),0)
  await frame.locator('#review-title').press('Control+Enter')
  assert.equal(await page.evaluate(()=>messages.length),0)
  await press('Build in this chat')
  await frame.locator('#send:disabled').waitFor({timeout:3500})
  const delivered=await page.evaluate(()=>messages)
  assert.equal(delivered.length,1)
  assert.match(delivered[0].content[0].text,/update_job.*b8e23858.*suggestions/)
  assert.equal(await page.evaluate(()=>reads.at(-1).name),'update_job')
  assert.equal(delivered[0].role,'user')
  const message=delivered[0].content[0].text
  for(const word of ['Follow the last raindrop','Iris','Warm','#AAAAAA 70%','Do not upload or publish.'])assert.ok(message.includes(word),word)
  await page.evaluate(()=>{
    window.job=null
    document.querySelector('iframe').contentWindow.postMessage({jsonrpc:'2.0',method:'openai/notifications/navigate',
        params:{url:'/brief/10000000-0000-4000-8000-000000000000'}},'*')
  })
  await frame.getByText('Draft unavailable',{exact:true}).waitFor({timeout:3500})
  assert.equal(await page.evaluate(()=>messages.length),1)
  await press('Close')
  await page.evaluate(()=>{
    const id='29c55d40-06fc-4767-90a3-66707671747f'
    window.job={id,state:'draft',topic:'Production test',intent:'schedule',
      preferences:{cadence:'Weekly',when:'Friday · 09:30',zone:'America/Vancouver'}}
    document.querySelector('iframe').contentWindow.postMessage({jsonrpc:'2.0',method:'openai/notifications/navigate',
      params:{url:'/brief/'+id}},'*')
  })
  await frame.getByText('Review schedule',{exact:true}).waitFor({timeout:3500})
  const timing='Weekly · Friday · 09:30 · America/Vancouver'
  assert.ok((await frame.locator('#brief-review').innerText()).includes(timing))
  assert.equal(await page.evaluate(()=>messages.length),1)
  await press('Request schedule')
  await frame.locator('#send:disabled').waitFor({timeout:3500})
  const request=await page.evaluate(()=>messages.at(-1).content[0].text)
  assert.ok(request.includes(timing) && request.includes('No uploads.'))
  console.log('PASS current chat, one-time edits, no automatic sends, saved deep link, stale link, host rejection')
  assert.deepEqual(errors, [])
  console.log(
    'PASS nine embedded voices, pause, resume, independent pitch, timing, gain boost and stop with blob playback disabled',
  )
} finally {
  await browser.close()
}
