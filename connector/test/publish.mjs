// Run the signed-in Studio UI with both the Google popup and all API requests stubbed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { html } from '../../studio/worker/server.mjs'
import { choices } from '../../studio/worker/creative.mjs'

const read = (file) => readFileSync(new URL('../../studio/worker/' + file, import.meta.url), 'utf8')
const app = html(read('panel.html'), read('creative.mjs'), true, {
  clientId: '12345-fixture.apps.googleusercontent.com',
  upload: read('upload.mjs') + '\n;' + read('channel.mjs'),
})
const job = {
  id: 'film', updated: 1, topic: 'Rain', state: 'ready',
  preferences: choices({ title: 'Raindrops', kids: 'No', disclose: 'No' }),
}
const channel = (id, title) => ({
  id, snippet: { title, customUrl: '@' + id },
  contentDetails: { relatedPlaylists: { uploads: id } },
})
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 365, height: 820 } })
  const errors = [], playlists = []
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.scopes = []
    window.google = { accounts: { oauth2: {
      initTokenClient: ({ scope, callback }) => ({
        requestAccessToken() {
          window.scopes.push(scope)
          callback({ access_token: 'fixture', expires_in: 3600 })
        },
      }),
      hasGrantedAllScopes: () => true,
      revoke: (_, done) => done({ successful: true }),
    } } }
  })
  let uploadIdentity = 'first'
  await page.route('**/*', async (route) => {
    const req = route.request()
    const { hostname, pathname, searchParams } = new URL(req.url())
    if (hostname === 'studio.test') {
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: app })
      if (pathname !== '/actions') return route.abort()
      const { name } = req.postDataJSON().params
      if (!['show_studio', 'list_jobs'].includes(name)) errors.push(name)
      const structuredContent = name === 'list_jobs' ? { jobs: [job] } : { preferences: {} }
      return route.fulfill({ json: { result: { structuredContent } } })
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ headers: {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization',
    } })
    if (req.method() !== 'GET') errors.push(req.method() + ' ' + pathname)
    const json = (body) => route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: body })
    if (hostname === 'youtube.googleapis.com' && pathname.endsWith('/channels')) {
      return json(searchParams.has('pageToken')
        ? { items: [channel('second', 'Light <Lab>')] }
        : { items: [channel('first', 'Field Notes')], nextPageToken: 'more' })
    }
    if (hostname === 'youtube.googleapis.com' && pathname.endsWith('/playlistItems')) {
      playlists.push(searchParams.get('playlistId'))
      return json({ items: [] })
    }
    if (hostname === 'www.googleapis.com' && pathname.endsWith('/channels'))
      return json({ items: [{ id: uploadIdentity }] })
    errors.push(pathname)
    return route.abort()
  })
  await page.goto('https://studio.test/#jobs')
  const click = (selector) => page.click(selector)
  const menu = '#youtube-connect'
  await page.waitForSelector('#drafts')
  assert.equal(await page.locator(menu).innerText(), 'Connect YouTube')
  assert.equal(await page.locator('#brief-more,#connect,[data-key=channel]').count(), 0)
  await click(menu)
  await page.waitForSelector('#other-channel')
  assert.equal(await page.locator('[data-channel]').count(), 2)
  assert.equal(await page.locator('#channel-options lab').count(), 0)
  await click('[data-channel="1"]')
  assert.equal(await page.locator(menu).innerText(), 'Light <Lab>')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(playlists, [])
  await click('[data-tab=channel]')
  await page.waitForSelector('#yt-refresh:enabled')
  await click(menu)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#channel-options:visible', { state: 'hidden' })
  await click('[data-tab=jobs]')
  assert.deepEqual(playlists, ['second'])
  assert.deepEqual(await page.evaluate(() => window.scopes), ['https://www.googleapis.com/auth/youtube.readonly'])
  await click('#drafts')
  await click('[data-job]')
  await click('#connect')
  await page.waitForFunction(() => document.querySelector('#msg').textContent.includes('Select only'))
  assert.equal(await page.locator('#file').count(), 0)
  uploadIdentity = 'second'
  await click('#connect')
  await page.setInputFiles('#file', { name: 'film.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fixture') })
  await click('#inspect')
  assert.match(await page.locator('#review').textContent(), /Light <Lab> @second/)
  await click('#cancel')
  await click(menu)
  await click('[data-channel="0"]')
  assert.equal(await page.locator('#file').count(), 0)
  assert.equal(await page.locator('#connect').innerText(), 'Allow uploads to @first')
  await click('[data-tab=channel]')
  await click(menu)
  assert.deepEqual(playlists, ['second', 'first'])
  await click('#leave-channel')
  await click('#yes')
  await page.getByRole('button', { name: 'Connect YouTube', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS Publish channel picker, read access, two pages, switching, upload verification and disconnect')
} finally {
  await browser.close()
}
