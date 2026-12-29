import { directoryInputs } from '../directory.mjs'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { key, hash, runtime } from './runtime.mjs'
import { RESOURCE, ORIGIN, REDIRECT, SCOPE, VERSION } from '../config.mjs'
const random = () => randomBytes(32).toString('base64url')
const json = (data, headers = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(data),
})
const form = (data, headers = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams(data).toString(),
})
const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params })
const cookies = (r) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
const good = async (r, code = 200) => {
  if (r.status !== code)
    throw Error('Expected ' + code + ', got ' + r.status + ' ' + (await r.text()).slice(0, 120))
  return r
}
test('independent OAuth connection and private Studio', async (t) => {
  const { mf, fetch, seed } = await runtime()
  t.after(() => mf.dispose())
  const publicURL = await fetch('/.well-known/oauth-protected-resource/mcp').then((r) => r.json())
  assert.equal(publicURL.resource, RESOURCE)
  const metadata = await fetch('/.well-known/oauth-authorization-server').then((r) => r.json())
  assert.equal(metadata.registration_endpoint, ORIGIN + '/register')
  const { config, skill } = directoryInputs()
  const settings = config.mcpServers.framelab.extensions['com.openai'].auth
  assert.equal(settings.client.mode, 'dcr')
  assert.equal(settings.registrationUrl, metadata.registration_endpoint)
  assert.equal(settings.authorizationUrl, metadata.authorization_endpoint)
  assert.equal(settings.tokenUrl, metadata.token_endpoint)
  assert(skill.includes(ORIGIN + '/#jobs'))
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256'])
  const unauthorized = await fetch(
    '/mcp',
    json(rpc('initialize'), { 'oai-authenticated-user-id': 'untrusted' }),
  )
  assert.equal(unauthorized.status, 401)
  assert.match(unauthorized.headers.get('www-authenticate'), /oauth-protected-resource\/mcp/)
  assert.equal((await fetch('/actions', json(rpc('tools/list')))).status, 401)
  assert.equal(await (await fetch('/.well-known/openai-apps-challenge')).text(), 'test-only')
  const register = (redirect) =>
    fetch(
      '/register',
      json({
        redirect_uris: [redirect],
        client_name: 'ChatGPT',
        token_endpoint_auth_method: 'none',
        response_types: ['code'],
        grant_types: ['authorization_code', 'refresh_token'],
      }),
    )
  assert.equal((await register('https://example.org/callback')).status, 400)
  const registered = await good(await register(REDIRECT), 201)
  const client_id = (await registered.json()).client_id
  assert.ok(client_id)
  const verifier = random(),
    state = random()
  const code_challenge = createHash('sha256').update(verifier).digest('base64url')
  const query = new URLSearchParams({
    client_id,
    response_type: 'code',
    state,
    code_challenge,
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT,
    resource: RESOURCE,
    scope: SCOPE,
  })
  const authPath = '/authorize?' + query
  const wrongTarget = new URLSearchParams(query)
  wrongTarget.set('resource', 'https://example.org')
  const invalidTarget = await fetch('/authorize?' + wrongTarget)
  assert.ok(
    invalidTarget.status >= 400 ||
      new URL(invalidTarget.headers.get('location')).searchParams.get('error') === 'invalid_target',
  )
  const signin = await good(await fetch(authPath))
  assert.match(await signin.text(), /passkey/)
  assert.equal(
    (await fetch('/session/review', json({ key }, { Origin: 'https://example.org' }))).status,
    400,
  )
  const session = await good(await fetch('/session/review', json({ key }, { Origin: ORIGIN })))
  const cookie = cookies(session)
  assert.match(cookie, /__Host-fl-session=/)
  assert.ok(session.headers.getSetCookie().every((x) => /HttpOnly/.test(x) && /Secure/.test(x)))
  const begin = async () => {
    const consent = await good(await fetch(authPath, { headers: { cookie } }))
    const body = await consent.text()
    assert.match(
      consent.headers.get('content-security-policy'),
      /form-action 'self' https:\/\/chatgpt\.com https:\/\/platform\.openai\.com$/,
    )
    assert.match(body, /sample studio has no upload access/)
    assert.match(body, /chatgpt.com/)
    const handle = body.match(/name="handle" value="([^"]+)"/)[1]
    return { handle, headers: { Cookie: cookie + '; ' + cookies(consent), Origin: ORIGIN } }
  }
  const approve = ({ handle, headers }, decision) =>
    fetch('/authorize', form({ handle, decision }, headers))
  const refused = await good(await approve(await begin(), 'deny'), 303)
  const location = new URL(refused.headers.get('location'))
  assert.equal(location.searchParams.get('error'), 'access_denied')
  assert.equal(location.searchParams.get('state'), state)
  const tx = await begin()
  const allowed = await good(await approve(tx, 'approve'), 303)
  const url = new URL(allowed.headers.get('Location'))
  assert.equal(url.origin + url.pathname, REDIRECT)
  assert.equal(url.searchParams.get('iss'), ORIGIN)
  assert.equal(url.searchParams.get('state'), state)
  const duplicate = await approve(tx, 'approve')
  assert.equal(duplicate.status, 403)
  assert.match(await duplicate.text(), /already been used or expired/)
  const code = url.searchParams.get('code')
  const exchange = {
    client_id,
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT,
    resource: RESOURCE,
    grant_type: 'authorization_code',
  }
  const token = await (await good(await fetch('/token', form(exchange)))).json()
  assert.ok(token.access_token && token.refresh_token)
  const run = async (method, params = {}, bearer = token.access_token) => {
    const r = await good(
      await fetch(
        '/mcp',
        json(rpc(method, params), {
          authorization: 'Bearer ' + bearer,
          'oai-authenticated-user-id': 'untrusted',
        }),
      ),
    )
    const data = await r.json()
    assert.ok(data.result && !data.result.isError, method + ' failed')
    return data.result
  }
  const init = await run('initialize', { protocolVersion: '2025-11-25' })
  assert.equal(init.serverInfo.icons[0].src, ORIGIN + '/icon/framelab-64.png')
  const discovery = await run('server/discover')
  assert.ok(discovery.supportedVersions.includes('2026-07-28'))
  const catalog = await run('tools/list')
  const { tools } = catalog
  assert.equal(tools.length, 12)
  assert.ok(tools.every((item) => item.securitySchemes[0].scopes.includes(SCOPE)))
  const resources = await run('resources/list')
  const read = await run('resources/read', { uri: resources.resources[0].uri })
  const checkHints = (result) => {
    assert.equal(result.ttlMs, 0)
    assert.equal(result.cacheScope, 'private')
  }
  for (const result of [discovery, catalog, resources, await run('resources/templates/list'), read])
    checkHints(result)
  const widget = read.contents[0]
  assert.equal(widget._meta.ui.domain, ORIGIN)
  assert.equal(widget.uri, tools.find((tool) => tool.name === 'show_studio')._meta.ui.resourceUri)
  assert.equal(widget.mimeType, 'text/html;profile=mcp-app')
  if (process.env.DEPLOY_TARGET === 'vercel') {
    assert.deepEqual(tools.find(t=>t.name==='show_studio')._meta['openai/ui'],{entrypoints:[{type:'global'}]})
    assert(Buffer.byteLength(widget.text) < 4096)
    assert.deepEqual(widget._meta.ui.csp, { connectDomains: [ORIGIN], resourceDomains: [ORIGIN] })
    const referenced = [
      ...widget.text.matchAll(/(?:src|href)="([^"]+)" integrity="sha384-([^"]+)"/g),
    ]
    assert.equal(referenced.length, 2)
    const source = referenced
      .map(([, url, digest]) => {
        const file = new URL(url)
        assert.equal(file.origin, ORIGIN)
        assert.match(file.pathname, /^\/samples\/workbench-[a-f0-9]{16}\.(css|js)$/)
        const body = readFileSync('dist/public' + file.pathname, 'utf8')
        assert.equal(createHash('sha384').update(body).digest('base64'), digest)
        return body
      })
      .join('\n')
    assert.doesNotMatch(source, /atob\(sounds|data:audio|__ART__|signin-with-chatgpt|chatgpt\.site/)
    for (const file of ['ellis.mp3', 'mira.mp3', 'reed.mp3', 'studio.webp']) {
      assert(source.includes(ORIGIN + '/samples/' + file))
    }
  }
  assert.doesNotMatch(widget.text, /signin-with-chatgpt|99999-example|chatgpt\.site/)
  const call = (name, args = {}) =>
    run('tools/call', { name, arguments: args }).then((d) => d.structuredContent)
  const voicePanel = await call('show_studio', { tab: 'voice', topic: 'A city in the rain' })
  assert.equal(voicePanel.tab, 'voice')
  if (process.env.DEPLOY_TARGET === 'vercel') {
    for(const result of [voicePanel,await call('production_context')])
      assert.deepEqual(result.release,{version:VERSION,resourceUri:widget.uri})
    assert.equal(voicePanel.studioUrl, ORIGIN + '/#voice')
    const channelPanel = await call('show_studio', { tab: 'channel' })
    assert.equal(channelPanel.studioUrl, ORIGIN + '/#channel')
    assert.equal(channelPanel.tab, 'channel')
    assert.doesNotMatch(widget.text, /initTokenClient|youtube\.force-ssl/)
    // Real clients are not required to generate JS-safe integer IDs.
    for (const method of ['tools/list', 'resources/read', 'tools/call']) {
      const args =
        method === 'tools/call'
          ? { name: 'production_context', arguments: {} }
          : { uri: widget.uri }
      for (const numeric of ['9223372036854775807', '-9007199254740993', '0']) {
        const req = json(rpc(method, args), { authorization: 'Bearer ' + token.access_token })
        req.body = req.body.replace('"id":1', '"id":' + numeric)
        const response = await good(await fetch('/mcp', req))
        assert(
          (await response.text()).includes('"id":' + numeric + ','),
          method + ' must echo the exact integer',
        )
      }
    }
    assert.equal(init.serverInfo.version, VERSION)
    assert.equal(widget.uri, 'ui://widget/framelab-v'+VERSION.replace(/\.0$/, '').replaceAll('.', '-')+'.html')
    for(const uri of ['ui://widget/framelab-v3-3.html','ui://widget/framelab-v3-4.html'])
      assert.equal((await run('resources/read', { uri })).contents[0].uri, uri)
    const v32 = 'ui://widget/framelab-v3-2.html'
    assert.equal((await run('resources/read', { uri: v32 })).contents[0].uri, v32)
    const prior = 'ui://widget/framelab-v3-1.html'
    assert.equal((await run('resources/read', { uri: prior })).contents[0].uri, prior)
    const previous = 'ui://widget/framelab-v3.html'
    assert.equal((await run('resources/read', { uri: previous })).contents[0].uri, previous)
    const legacy = 'ui://framelab/workbench-v2.html'
    assert.equal((await run('resources/read', { uri: legacy })).contents[0].uri, legacy)
    const stream = await good(
      await fetch(
        '/mcp',
        json(rpc('resources/read', { uri: widget.uri }), {
          authorization: 'Bearer ' + token.access_token,
          accept: 'application/json, text/event-stream',
        }),
      ),
    )
    assert.match(stream.headers.get('content-type'), /^text\/event-stream/)
    const event = await stream.text()
    const streamed = JSON.parse(event.split('data: ')[1]).result
    checkHints(streamed)
    assert.equal(streamed.contents[0].uri, widget.uri)
  }
  const before = (await call('production_context')).preferences
  const brief = (
    await call('production_context', {
      format: 'short',
      voice: 'silent',
      fps: '60',
      topic: 'A paper plane',
      framing: 'Auto',
    })
  ).brief
  for (const target of ['9:16', '60 fps', 'Silent narration track', 'A paper plane'])
    assert(brief.includes(target))
  assert.deepEqual((await call('production_context')).preferences, before)
  const reusable = { resolution: '1440p', fps: '24', rate: 0.6 }
  const queueBefore = (await call('list_jobs')).jobs
  await call('save_preferences', reusable)
  const after = (await call('production_context')).preferences
  for (const [k, v] of Object.entries(reusable)) assert.equal(after[k], v)
  assert.deepEqual((await call('list_jobs')).jobs, queueBefore)
  await call('reset_preferences')
  const library=await call('list_templates')
  const tpl=await call('save_template',{revision:library.revision,name:'Portrait',settings:{framing:'9:16',voice:'mira',titleStyle:'Educational',title:'Old title'}})
  assert(tpl.id)
  const reapplied=await call('production_context',{templateId:tpl.id,topic:'Another video'})
  assert.equal(reapplied.preferences.voice,'mira')
  assert.equal(reapplied.preferences.title,'')
  assert.equal(reapplied.preferences.titleStyle,'Educational')
  assert.equal((await call('manage_template',{action:'delete',revision:tpl.revision,id:tpl.id})).templates.length,0)
  const job = (
    await call('create_job', {
      title: 'Rain on Glass',
      topic: 'How rain bends light',
      visibility: 'private',
    })
  ).job
  const list = () => call('list_jobs').then((r) => r.jobs)
  const saved = (await list()).find((x) => x.id === job.id)
  assert.equal(saved.state, 'draft')
  assert.equal(saved.preferences.visibility, 'private')
  assert.equal(saved.preferences.title, 'Rain on Glass')
  assert.equal(saved.video, null)
  const web = (cookie, name = 'list_jobs') =>
    fetch(
      '/actions',
      json(rpc('tools/call', { name, arguments: {} }), {
        cookie,
        Origin: ORIGIN,
        'X-Frame-Request': '1',
      }),
    )
  assert.ok(
    (await (await web(cookie)).json()).result.structuredContent.jobs.some((x) => x.id === job.id),
  )
  assert.equal((await web(cookie, 'begin')).status, 403)
  assert.doesNotMatch(await (await fetch('/', { headers: { cookie } })).text(), /99999-example/)
  const otherConsent = await begin()
  const person = randomUUID(),
    sid = random()
  await seed([
    { query: 'INSERT INTO members(id) VALUES(?)', params: [person] },
    {
      query: 'INSERT INTO sessions VALUES(?,?,?)',
      params: [hash(sid), person, Math.floor(Date.now() / 1000) + 500],
    },
  ])
  const other = '__Host-fl-session=' + sid
  const wrongSession = {
    ...otherConsent,
    headers: {
      ...otherConsent.headers,
      Cookie: otherConsent.headers.Cookie.replace(cookie, other),
    },
  }
  assert.equal((await approve(wrongSession, 'approve')).status, 403)
  assert.deepEqual((await (await web(other)).json()).result.structuredContent.jobs, [])
  assert.match(await (await fetch('/', { headers: { cookie: other } })).text(), /99999-example/)
  const original = await list()
  await call('create_job', { title: 'Test flight', visibility: 'private' })
  const flight = (await list()).filter((j) => j.preferences.title === 'Test flight')
  assert.equal(flight.length, 1)
  const paused = (
    await call('update_job', { id: flight[0].id, updated: flight[0].updated, state: 'paused' })
  ).job
  assert.equal(paused.state, 'paused')
  await call('remove_job', { id: paused.id, updated: paused.updated })
  assert.deepEqual(await list(), original)
  const refreshed = await (
    await good(
      await fetch(
        '/token',
        form({
          grant_type: 'refresh_token',
          client_id,
          refresh_token: token.refresh_token,
          resource: RESOURCE,
        }),
      ),
    )
  ).json()
  await run('tools/list', {}, refreshed.access_token)
  await good(await fetch('/disconnect', form({}, { cookie, Origin: ORIGIN })), 303)
  assert.equal(
    (
      await fetch(
        '/mcp',
        json(rpc('tools/list'), { authorization: 'Bearer ' + refreshed.access_token }),
      )
    ).status,
    401,
  )
  await good(await fetch('/logout', form({}, { cookie, Origin: ORIGIN })), 303)
  assert.equal((await web(cookie)).status, 401)
  await good(
    await fetch('/delete', form({ confirm: 'DELETE' }, { cookie: other, Origin: ORIGIN })),
    303,
  )
  assert.equal((await web(other)).status, 401)
})
