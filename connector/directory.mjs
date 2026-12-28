// Build only from the portable listing and canonical, publicly verified service.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { ORIGIN, RESOURCE, SCOPE, VERSION } from './config.mjs'
import { pathToFileURL } from 'node:url'
const read = (path) => readFileSync(new URL('../plugin/' + path, import.meta.url))
const encode = (data) => strToU8(JSON.stringify(data, null, 2) + '\n')
const files = [
  'assets/framelab.png',
  'assets/framelab-dark.png',
  'assets/hugeicons-license.txt',
  'skills/framelab/agents/openai.yaml',
  'skills/framelab/assets/framelab-64.png',
  'skills/framelab/assets/framelab-512.png',
  'skills/framelab/assets/hugeicons-license.txt',
]

export function directoryInputs() {
  const config = JSON.parse(read('mcp.json'))
  const server = config.mcpServers.framelab
  server.url = RESOURCE
  server.extensions['com.openai'].auth = {
    type: 'oauth',
    client: { mode: 'dcr' },
    registrationUrl: ORIGIN + '/register',
    authorizationUrl: ORIGIN + '/authorize',
    tokenUrl: ORIGIN + '/token',
    resource: RESOURCE,
    baseScopes: [SCOPE],
    oidcEnabled: false,
  }
  const listing = JSON.parse(read('plugin.json'))
  const ext = listing.extensions['com.openai']
  assert.ok(!listing.apps && !ext.apps)
  listing.version = VERSION
  listing.description = ext.interface.longDescription =
    'Develop a video idea in ChatGPT, compare three AI voices and direct a script, storyboard or video. Select timing, framing and export settings. Sign in with a passkey to save creative preferences and private release drafts. Open the web studio to review them before publishing separately through YouTube Studio. Production tools depend on your ChatGPT account. FrameLab is free with no purchases.'
  ext.interface.privacyPolicyURL = ORIGIN + '/privacy'
  ext.publication.release_notes =
    'First public release candidate with passkey sign-in, voice auditions, creative direction and private release drafts. Reviewers use the isolated sample studio. Uploads are separate from the ChatGPT tools.'
  ext.review.test_cases.positive[0].description =
    'Sign in to the sample studio using the reviewer credentials. Compare the three narrator samples.'
  const skill = read('skills/framelab/SKILL.md')
    .toString()
    .replaceAll('https://studio.framelab.pouyan.ai', ORIGIN)
  const assets = Object.fromEntries(files.map((path) => [path, read(path)]))
  for (const key of ['logo', 'logoDark', 'composerIcon', 'composerIconDark']) {
    const logo = assets[ext.interface[key].replace(/^\.\//, '')]
    assert.equal(logo.toString('ascii', 1, 4), 'PNG')
    assert.equal(logo.readUInt32BE(16), logo.readUInt32BE(20))
    assert(logo.readUInt32BE(16) >= 256 && logo.length <= 5242880)
  }
  assert(ext.interface.shortDescription.length <= 30)
  assert.equal(ext.review.test_cases.positive.length, 5)
  assert.equal(ext.review.test_cases.negative.length, 3)
  assert.equal(ext.review.commerce, false)
  assert.deepEqual(ext.publication.countries, [])
  return { config, listing, assets, skill }
}

async function online() {
  const { config, listing, assets, skill } = directoryInputs()
  const settings = config.mcpServers.framelab.extensions['com.openai'].auth
  const { interface: info, review } = listing.extensions['com.openai']
  const request = async (url, opts = {}) =>
    fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(15000) })
  const challenge = await request(RESOURCE, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        clientInfo: { name: 'FrameLab launch check', version: VERSION },
        capabilities: {},
      },
    }),
  })
  assert.equal(challenge.status, 401)
  const resourceURL = ORIGIN + '/.well-known/oauth-protected-resource/mcp'
  assert.ok(challenge.headers.get('www-authenticate')?.includes(resourceURL))
  const resource = await (await request(resourceURL)).json()
  assert.equal(resource.resource, RESOURCE)
  assert.deepEqual(resource.authorization_servers, [ORIGIN])
  assert(resource.scopes_supported.includes(SCOPE))
  const issuer = await (await request(ORIGIN + '/.well-known/oauth-authorization-server')).json()
  assert.equal(issuer.issuer, ORIGIN)
  assert.equal(issuer.registration_endpoint, settings.registrationUrl)
  assert.equal(issuer.token_endpoint, settings.tokenUrl)
  assert.equal(issuer.authorization_endpoint, settings.authorizationUrl)
  assert(issuer.code_challenge_methods_supported.includes('S256'))
  assert(issuer.scopes_supported.includes(SCOPE))
  for (const link of [
    info.websiteURL,
    info.privacyPolicyURL,
    info.termsOfServiceURL,
    info.supportURL,
    ORIGIN + '/login',
  ]) {
    const res = await request(link)
    assert(res.ok && (await res.text()).includes('FrameLab'), 'Check ' + link)
  }
  for (const icon of ['framelab-light.png', 'framelab-dark.png', 'framelab-64.png']) {
    const res = await request(ORIGIN + '/icon/' + icon)
    assert(res.ok && res.headers.get('content-type')?.includes('image/png'))
    assert.deepEqual(
      Buffer.from(await res.arrayBuffer()),
      readFileSync(new URL('../studio/public/icon/' + icon, import.meta.url)),
    )
  }
  console.log(
    'Verified live issuer, DCR metadata, protected resource, public pages and server icons.',
  )
  if (!process.argv.includes('--build')) return
  assert.equal(
    process.env.FRAME_REVIEW_VERIFIED,
    'yes',
    'Test reviewer sign-in and the eight cases on the deployed connector first.',
  )
  assert.equal(
    process.env.FRAME_VIDEO_VERIFIED,
    'yes',
    'Verify the real walkthrough in a signed-out browser.',
  )
  const video = new URL(process.env.FRAME_DEMO_URL)
  assert(video.protocol === 'https:' && !video.username && !video.password)
  review.demo_recording_url = video.href
  const archive = zipSync({
    ...assets,
    'plugin.json': encode(listing),
    'mcp.json': encode(config),
    'skills/framelab/SKILL.md': strToU8(skill),
  })
  const checked = unzipSync(archive)
  assert.equal(Object.keys(checked).length, 10)
  for (const [path, data] of Object.entries(checked)) {
    if (!path.endsWith('.png'))
      assert.doesNotMatch(
        strFromU8(data),
        /plugin_asdk_app_sites_|chatgpt\.site|Rarefied Gas|client_secret|PRIVATE KEY|\.app\.json/,
      )
  }
  assert.deepEqual(JSON.parse(strFromU8(checked['mcp.json'])), config)
  assert.deepEqual(JSON.parse(strFromU8(checked['plugin.json'])), listing)
  mkdirSync('build', { recursive: true })
  const output = 'build/FrameLab-' + VERSION + '-review.zip'
  writeFileSync(output, archive)
  console.log(output, 'is a review candidate. Dashboard verification and publication are separate.')
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  online().catch((error) => {
    console.error('Release stopped.', error.message, error.cause?.code || '')
    process.exitCode = 1
  })
}
