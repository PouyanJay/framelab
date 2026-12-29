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
      addEventListener('message',({source:s,data:d})=>{
        if(d.method==='ui/initialize') s.postMessage({jsonrpc:'2.0',id:d.id,result:{hostCapabilities:{}}},'*')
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
  for (const name of ['Ellis', 'Mira', 'Reed']) {
    await press('Play ' + name)
    await waitFor(() => !basic && player?.buffer && ac.currentTime - startTime > 0.12)
  }
  assert(await child.evaluate(()=>[...document.querySelectorAll('.envelope')].every(el=>el.clientWidth>200)))
  await frame.locator('#tuning summary').click()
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
  await press('Stop Reed')
  await waitFor(() => player === null && !active && level === null)
  await press('Publish')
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
      const label=getComputedStyle(document.querySelector('#label-voice'))
      const value=getComputedStyle(document.querySelector('#pick-voice'))
      return label.color!==value.color && parseFloat(value.fontSize)>parseFloat(label.fontSize)
    }))
  }
  await frame.locator('#idea').fill('Describe atmospheric drag at 30 fps.')
  await frame.getByText('Which frame rate should we use?').waitFor({timeout:3500})
  await frame.locator('[data-side="prompt"]').click()
  await press('Preview brief')
  assert.match(await frame.locator('#brief-review').innerText(), /30 fps/)
  assert.equal(await frame.getByRole('button', {name:'Create in ChatGPT'}).isVisible(), true)
  assert.deepEqual(errors, [])
  console.log(
    'PASS three embedded voices, independent pitch, timing, gain boost and stop with blob playback disabled',
  )
} finally {
  await browser.close()
}
