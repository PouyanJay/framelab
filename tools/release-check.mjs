// Fail on drift between the sources used by Studio, Vercel and both ChatGPT resources.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { buildWidget } from '../connector/widget.mjs'
import {checkBrand,iconSizes,icon} from './branding.mjs'
import { Script } from 'node:vm'
import { ORIGIN, VERSION } from '../connector/config.mjs'
import { widgets, workbenches } from '../studio/worker/release.mjs'
import { handoffPins } from '../studio/worker/private-handoff.mjs'
import { html } from '../studio/worker/server.mjs'
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const json = file => JSON.parse(read(file))
const studio = json('package.json').version
const panel = read('studio/worker/panel.html')
const logic = read('studio/worker/creative.mjs')
const site='https://studio.framelab.pouyan.ai'
const homepage='https://framelab.pouyan.ai'
const paths=['/', '/support/', '/privacy/', '/terms/']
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
  const runtime=diff.some(p=>/^(?:studio\/|website\/|connector\/|api\/|plugin\/|vercel\.json$|package\.json$)/.test(p)
    && !/^(?:studio\/worker\/(?:channel-)?check\.mjs|connector\/test\/)|\/README\.md$/i.test(p))
  for(const file of ['plugin/plugin.json','connector/package.json','package.json']){
    const previous=JSON.parse(git('show',base+':'+file)).version
    if(previous && (runtime || previous!==VERSION))assert(newer(VERSION,previous),
      'Release must advance beyond '+previous+'. Use npm run release:version -- X.Y.Z')
  }
  console.log('Compared versions with',base)
}
assert(newer('3.10.0','3.9.9') && newer('2.3.1','2.3.0') && !newer('2.4.0','2.4.0') && !newer('2.4.0','3.0.0'))
parts(VERSION)
checkBrand()
for(const path of ['package.json','plugin/plugin.json','connector/package.json','studio/package.json'])
  assert.equal(json(path).version,VERSION,path+' must match the shared release')
for(const name of ['connector','studio']){
  const lock=json(name+'/package-lock.json')
  for(const v of [lock.version,lock.packages[''].version])assert.equal(v,VERSION,name+' lock version mismatch')
}
assert.equal(widgets[0],'ui://widget/framelab-v'+series(VERSION)+'.html')
assert.equal(workbenches[0],'ui://framelab/workbench-v'+series(VERSION)+'.html')
assert.equal(new Set(widgets).size,widgets.length)
for(const path of paths)assert(read('website'+path+'index.html').includes('name="framelab-studio-version" content="'+VERSION+'"'),path)
assert(read('website/index.html').includes('href="'+site+'/"'))
for (const host of [site, ORIGIN]){
  assert.match(handoffPins[host],/^[a-f0-9]{64}$/)
  const page=html(panel,logic,true,{host})
  assert(page.includes('const handoffPin="'+handoffPins[host]+'"'))
}
const source = html(panel, logic, true, {
  upload: read('studio/worker/upload.mjs') + '\n;' + read('studio/worker/channel.mjs'),
})
assert(source.includes("appInfo:{name:'FrameLab',version:'"+VERSION+"'}"))
assert(source.includes('class="release-version">v'+VERSION+'<'))
assert(!source.includes('__FRAMELAB_VERSION__'))
new Script(source.split('<script>')[1].split('</script>')[0])
console.log('Source versions match. FrameLab ' + studio + ' / FrameLab Preview ' + VERSION)
if (process.argv.includes('--live')) {
  const pages = [
    ['https://studio.framelab.pouyan.ai/', studio],
    [ORIGIN + '/', VERSION],
    ...paths.map(path=>[homepage+path,VERSION,true]),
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
      if (info) {
        if(url===homepage+'/')assert(body.includes('href="'+site+'/"'))
      }
      else {
        assert(body.includes('function copyView(') && body.includes("version:'"+expected+"'"))
        assert(body.includes('approve_copy'))
        if(panel.includes('id="templates"'))for(const part of ['id="templates"','list_templates','save_template','manage_template','templateSnapshot'])
          assert(body.includes(part),'Missing template controls on '+url)
        const pin=handoffPins[new URL(url).origin]
        if (!body.includes('let pluginId="plugin_')) {
          assert(body.includes('const handoffPin="'+pin+'"') && body.includes('async function restoreHandoff()'),
            'Private ChatGPT link missing or wrong app')
          if(process.argv.includes('--public')) throw Error('Public ChatGPT handoff ID unavailable')
          console.log(url,'Private link only. Public ChatGPT handoff is unavailable.')
        }
      }
      console.log(url, actual)
    } catch (error) { failures.push(url + ' ' + error.message) }
  }
  const hosts = new Set([site,ORIGIN,new URL(json('plugin/mcp.json').mcpServers.framelab.url).origin])
  await Promise.all([...hosts].map(async host=>{
    for(const name of Object.keys(iconSizes)){
      const url=host+'/icon/framelab-'+name+'.png'
      try{
        const res=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)})
        if(!res.ok||!res.headers.get('content-type')?.startsWith('image/png')||
          !Buffer.from(await res.arrayBuffer()).equals(icon(name)))throw Error('missing or stale icon')
      }catch(error){failures.push(url+' '+error.message)}
    }
  }))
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
