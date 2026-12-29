// Fail on drift between the sources used by Studio, Vercel and both ChatGPT resources.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { ORIGIN, VERSION } from '../connector/config.mjs'
import { html } from '../studio/worker/server.mjs'
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const json = file => JSON.parse(read(file))
const studio = json('plugin/plugin.json').version
const panel = read('studio/worker/panel.html')
const server = read('studio/worker/server.mjs')
const logic = read('studio/worker/creative.mjs')
const connector = read('connector/worker.mjs')
const series = v => v.split('.').slice(0, 2).join('-')
const lock = json('connector/package-lock.json')
for (const v of [json('connector/package.json').version, lock.version, lock.packages[''].version])
  assert.equal(v, VERSION, 'Connector package and lock must match config')
assert(server.includes("version:'" + studio + "'"))
assert(server.includes("const uri='ui://framelab/workbench-v" + series(studio) + ".html'"))
assert(connector.includes("const widgetURI = 'ui://widget/framelab-v" + series(VERSION) + ".html'"))
assert(panel.includes("appInfo:{name:'FrameLab',version:'" + studio + "'}"))
assert(panel.includes('class="release-version">v' + studio + '<'))
assert(read('website/index.html').includes('name="framelab-studio-version" content="' + studio + '"'))
assert(read('website/index.html').includes('href="https://studio.framelab.pouyan.ai/"'))
for (const file of ['connector/build.mjs', 'connector/widget.mjs'])
  assert(read(file).includes(".replaceAll('" + studio + "', VERSION)"), file)
const source = html(panel, logic, true, {
  upload: read('studio/worker/upload.mjs') + '\n;' + read('studio/worker/channel.mjs'),
})
new Script(source.split('<script>')[1].split('</script>')[0])
console.log('Source versions match. FrameLab ' + studio + ' / FrameLab Preview ' + VERSION)
if (process.argv.includes('--live')) {
  const pages = [
    ['https://studio.framelab.pouyan.ai/', studio],
    [ORIGIN + '/', VERSION],
    ['https://framelab.pouyan.ai/', studio, true],
  ]
  const failures = []
  for (const [url, expected, info] of pages) {
    try {
      const response = await fetch(url, {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
      if (!response.ok) throw Error('HTTP ' + response.status)
      const body = await response.text()
      const actual = (info ? body.match(/name="framelab-studio-version" content="([^"]+)"/) :
        body.match(/class="release-version">v([^<]+)/))?.[1]
      if (actual !== expected) throw Error('expected ' + expected + ', found ' + (actual || 'no version'))
      if (info) assert(body.includes('href="https://studio.framelab.pouyan.ai/"'))
      else {
        assert(body.includes('function copyView(') && body.includes("version:'"+expected+"'"))
        assert(body.includes('approve_copy'))
        if (!/clientID=.*?pluginId="plugin_/s.test(body) && !body.includes('const pluginId="plugin_'))
          throw Error('ChatGPT handoff ID unavailable')
      }
      console.log(url, actual)
    } catch (error) { failures.push(url + ' ' + error.message) }
  }
  if (failures.length) throw Error(failures.join('\n'))
  console.log('Website checks passed. Still verify both authenticated MCP resources and installed plugin releases per AGENTS.md.')
}
