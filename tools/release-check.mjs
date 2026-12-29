// Fail on drift between the sources used by Studio, Vercel and both ChatGPT resources.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { buildWidget } from '../connector/widget.mjs'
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
const series = v => v.replace(/\.0$/, '').replaceAll('.', '-')
const parts = v => {
  assert.match(v, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  return v.split('.').map(Number)
}
const newer = (a,b) => {
  const x=parts(a), y=parts(b)
  const i=x.findIndex((n,i)=>n!==y[i])
  return i>=0 && x[i]>y[i]
}
const base = process.env.RELEASE_BASE
if (base) {
  assert.match(base,/^[0-9a-f]{40}$/)
  const git = (...args) => execFileSync('git',args,{encoding:'utf8',cwd:fileURLToPath(new URL('..',import.meta.url))})
  const diff=git('diff','--name-only','--no-renames','-z',base,'HEAD').split('\0')
    .filter(p=>p && !/^(?:studio\/worker\/check\.mjs|connector\/test\/)|\.(?:md|mdx)$/i.test(p) || /^plugin\/skills\//.test(p))
  const old = path => JSON.parse(git('show',base+':'+path)).version
  const shared=diff.some(p=>/^(studio\/worker\/|plugin\/skills\/)/.test(p))
  const check=(name,version,previous,changed)=>{
    if (changed || version!==previous)
      assert(newer(version,previous),name+' needs a version above '+previous)
  }
  check('Studio',studio,old('plugin/plugin.json'),shared||diff.some(p=>/^(studio\/|plugin\/)/.test(p)))
  check('Preview',VERSION,old('connector/package.json'),shared||diff.some(p=>/^(connector\/|api\/|vercel\.json$)/.test(p)))
  console.log('Compared versions with',base)
}
assert(newer('3.10.0','3.9.9') && newer('2.3.1','2.3.0') && !newer('2.4.0','2.4.0') && !newer('2.4.0','3.0.0'))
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
        if (!body.includes('const pluginId="plugin_'))
          throw Error('ChatGPT handoff ID unavailable')
      }
      console.log(url, actual)
    } catch (error) { failures.push(url + ' ' + error.message) }
  }
  // Compare the immutable widget bytes for this checkout with the public CDN.
  // These checks never send a user identity or invoke a write tool.
  const dir=mkdtempSync(join(tmpdir(),'framelab-release-'))
  const cwd=process.cwd()
  try {
    process.chdir(fileURLToPath(new URL('../connector/',import.meta.url)))
    const doc=buildWidget(dir)
    const files=[...doc.matchAll(/\/samples\/workbench-[0-9a-f]{16}\.(?:css|js)/g)].map(x=>x[0])
    assert.equal(files.length,2)
    for (const file of files) {
      const res=await fetch(ORIGIN+file,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
      if (!res.ok || !Buffer.from(await res.arrayBuffer()).equals(readFileSync(dir+file)))
        throw Error('Missing or stale widget asset '+file)
    }
    console.log('Live Preview widget CSS and JavaScript match this build.')
  } catch(error) { failures.push('Preview widget '+error.message) }
  finally {process.chdir(cwd);rmSync(dir,{recursive:true,force:true})}
  for (const [url,expected] of [[json('plugin/mcp.json').mcpServers.framelab.url,studio],[ORIGIN+'/mcp',VERSION]]) {
    try {
      const res=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{
          protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'framelab-release',version:expected}
        }})})
      if(res.status===401 && res.headers.has('www-authenticate')){
        console.log(url,'OAuth challenge reached. Verify the version in the authenticated app.')
        continue
      }
      if(!res.ok)throw Error('HTTP '+res.status)
      const actual=(await res.json()).result?.serverInfo?.version
      if(actual!==expected)throw Error('expected '+expected+', found '+(actual||'no version'))
      console.log(url,actual)
    } catch(error) { failures.push(url+' '+error.message) }
  }
  if (failures.length) throw Error(failures.join('\n'))
  console.log('Website checks passed. Still verify both authenticated MCP resources and installed plugin releases per AGENTS.md.')
}
