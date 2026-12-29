// Exercise the production browser code against an in-memory YouTube API.
// This file is never imported by the web worker.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
const source = readFileSync(new URL('./channel.mjs', import.meta.url), 'utf8')
const instrumented = source.replace(
  'return { view, links, bind, clear, prepare, status, connect, choose, disconnect, enabled: publicClient }',
  'return {view,bind,clear,status,choose,connect,disconnect,selected,videos,draft,changes,parseUpdates,apply,dirtyItems,pageOfVideos,report:()=>report,phase:s=>{phase=s}}',
)
assert.notEqual(instrumented, source)
const owner = 'UCsample'
const makeVideo = (n) => ({
  id: 'video00000' + n,
  etag: '"initial"',
  snippet: {
    title: 'Original ' + n,
    description: 'Original text',
    channelId: owner,
    categoryId: '27',
    defaultLanguage: 'en',
    defaultAudioLanguage: 'es',
    tags: ['hello'],
  },
  status: {
    privacyStatus: 'private',
    license: 'youtube',
    embeddable: false,
    publicStatsViewable: true,
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: true,
  },
})
const data = [1, 2, 3, 4].map(makeVideo)
data[3].snippet.channelId = 'other'
const writes = [],
  scopes = []
let wrong = false,
  failId,
  revoked = false,
  denied = false
const google = {
  accounts: {
    oauth2: {
      initTokenClient: (options) => ({
        requestAccessToken() {
          assert.equal(options.include_granted_scopes, false)
          scopes.push(options.scope)
          options.callback(
            denied
              ? { error: 'denied' }
              : {
                  access_token: options.scope.endsWith('.readonly') ? 'reader' : 'editor',
                  expires_in: 3600,
                },
          )
        },
      }),
      hasGrantedAllScopes: () => true,
      revoke: (_, cb) => {
        revoked = true
        cb({ successful: true })
      },
    },
  },
}
const reply = (r, status = 200) => ({
  ok: status === 200,
  status,
  json: async () => structuredClone(r),
})
async function fetch(url, opts) {
  const u = new URL(url),
    key = u.searchParams
  assert.equal(u.origin, 'https://youtube.googleapis.com')
  assert.match(opts.headers.Authorization, /^Bearer (reader|editor)$/)
  assert.equal(opts.redirect, 'error')
  assert.equal(opts.credentials, 'omit')
  if (opts.method) {
    assert.equal(opts.headers.Authorization, 'Bearer editor')
    writes.push({ path: u.pathname, part: key.get('part'), method: opts.method })
    if (opts.method === 'PUT') {
      const body = JSON.parse(opts.body)
      assert.equal(u.pathname, '/youtube/v3/videos')
      const v = data.find((v) => v.id === body.id)
      assert.equal(opts.headers['If-Match'], v.etag)
      if (v.id === failId)
        return reply({ error: { errors: [{ reason: 'forbiddenPrivacySetting' }] } }, 403)
      Object.assign(v, body, {
        snippet: { ...body.snippet, channelId: v.snippet.channelId },
        etag: '"changed"',
      })
      return reply(v)
    }
    assert.equal(u.pathname, '/upload/youtube/v3/thumbnails/set')
    assert.equal(opts.method, 'POST')
    assert.equal(key.get('uploadType'), 'media')
    assert.equal(key.get('videoId'), data[0].id)
    return reply({ items: [{}] })
  }
  switch (u.pathname) {
    case '/youtube/v3/channels':
      assert.equal(key.get('mine'), 'true')
      return reply({
        items: [
          {
            id: wrong ? 'different' : owner,
            snippet: { title: 'Sample <channel>' },
            contentDetails: { relatedPlaylists: { uploads: 'list1' } },
          },
        ],
      })
    case '/youtube/v3/playlistItems':
      assert.equal(key.get('playlistId'), 'list1')
      return reply({
        items: (key.get('pageToken') === 'page2' ? data.slice(2) : data.slice(0, 2)).map((v) => ({
          contentDetails: { videoId: v.id },
        })),
        nextPageToken: 'page2',
      })
    case '/youtube/v3/videos':
      return reply({ items: data.filter((v) => key.get('id').split(',').includes(v.id)) })
    default:
      throw Error('Unexpected endpoint')
  }
}
const desk = runInNewContext(instrumented + '\n;channelDesk', {
  google,
  window: { google, addEventListener() {} },
  fetch,
  clientID: 'fixture',
  publicClient: true,
  note: () => {},
  glyph: () => '',
  infoURL: 'https://framelab.pouyan.ai',
  channel: null,
  token: '',
  expiry: 0,
  tz: 'UTC',
  URL,
  URLSearchParams,
  TextEncoder,
  AbortSignal,
  $: () => null,
  esc: (v) => String(v || '').replaceAll('<', '&lt;'),
})
assert.match(desk.view(), /Existing YouTube videos/)
assert.equal(desk.view().match(/Connect YouTube/g)?.length, 1)
assert.match(desk.view(), /Open YouTube Studio in a new tab/)
assert.doesNotMatch(desk.view(), /Choose upload channel|Review upload/)
await desk.connect()
await desk.pageOfVideos()
await desk.pageOfVideos(true)
assert.equal(desk.videos.size, 3)
assert.equal(desk.status().active.title, 'Sample <channel>')
assert(!desk.videos.has(data[3].id))
const [a, b, c] = data.map((v) => v.id)
const pick = (id) => desk.selected.set(id, desk.draft(desk.videos.get(id)))
pick(a)
pick(b)
desk.phase('edit')
assert.match(desk.view(), /Edit with ChatGPT/)
assert.equal(desk.dirtyItems().length, 0)
const suggest = (items) => desk.parseUpdates(JSON.stringify(items), desk.selected)
for (const items of [
  [{ id: a, visibility: 'public' }],
  [{ id: c, title: 'unselected' }],
  [
    { id: a, title: 'first' },
    { id: a, title: 'second' },
  ],
  [{ id: a, title: '<script>' }],
  [{ id: a, description: 'é'.repeat(2501) }],
  [{ id: a, tags: ['x'.repeat(501)] }],
  [{ id: a, title: 'x'.repeat(101) }],
])
  assert.throws(() => suggest(items))
const first = suggest([{ id: a, title: 'New title' }]).get(a)
assert.throws(() => desk.changes({ ...first, visibility: 'scheduled', date: '2000-01-01T00:00' }))
const date = new Date(Date.now() + 86400000).toISOString()
assert.throws(() =>
  desk.changes({
    ...first,
    v: { ...first.v, status: { privacyStatus: 'public' } },
    visibility: 'scheduled',
    date,
  }),
)
desk.selected.set(a, { ...first, visibility: 'scheduled', date })
desk.selected.get(b).description = 'Improved text'
await assert.rejects(desk.apply(desk.dirtyItems()), /Review/)
desk.phase('review')
assert.match(desk.view(), /Review YouTube changes/)
assert.equal(scopes.length, 1)
assert.match(scopes[0], /youtube\.readonly$/)
assert.equal(writes.length, 0)
denied = true
await assert.rejects(desk.apply(desk.dirtyItems()), /canceled/)
denied = false
wrong = true
await assert.rejects(desk.apply(desk.dirtyItems()), /different channel/)
wrong = false
data[1].snippet.title = 'Changed elsewhere'
await assert.rejects(desk.apply(desk.dirtyItems()), /changed or is inaccessible/)
data[1].snippet.title = 'Original 2'
data[1].snippet.channelId = 'other'
await assert.rejects(desk.apply(desk.dirtyItems()), /changed or is inaccessible/)
data[1].snippet.channelId = owner
assert.equal(writes.length, 0)
desk.selected.get(a).thumbnail = { name: 'test.png', type: 'image/png' }
await desk.apply(desk.dirtyItems())
assert.match(scopes.at(-1), /youtube\.force-ssl$/)
assert.deepEqual(
  writes.map((x) => x.part),
  ['snippet,status', null, 'snippet'],
)
assert.equal(data[0].snippet.title, 'New title')
assert.equal(data[0].snippet.defaultAudioLanguage, 'es')
assert.deepEqual(data[0].snippet.tags, ['hello'])
assert.equal(data[0].status.embeddable, false)
assert.equal(data[0].status.selfDeclaredMadeForKids, false)
assert.equal(data[0].status.containsSyntheticMedia, true)
assert.equal(data[0].status.publishAt, date)
assert.equal(data[0].status.privacyStatus, 'private')
assert.equal(desk.selected.size, 0)
assert.equal(desk.report().length, 2)
assert(desk.report().every((x) => x.detail.includes('Verified on YouTube.')))
for (const id of [a, b, c]) {
  pick(id)
  desk.selected.get(id).title = 'Batch ' + id
}
desk.phase('review')
failId = b
await desk.apply(desk.dirtyItems())
assert.equal(writes.length, 5)
assert.equal(desk.report().length, 2)
assert.match(desk.report()[1].detail.join(' '), /skipped/)
assert.equal(data[2].snippet.title, 'Original 3')
assert.equal(desk.selected.size, 2)
desk.disconnect()
assert(revoked)
assert.equal(desk.selected.size + desk.videos.size, 0)
assert.doesNotMatch(desk.view(), /Original 3/)
console.log(
  'Passed simulated Channel permissions, ownership, suggestions, review, stale batch, schedule, thumbnail, verification, partial rejection and disconnect. No live requests.',
)
