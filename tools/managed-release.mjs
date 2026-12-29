// Private account data enters on stdin only. Keep archives outside the repository.
// One JSON line, keyed by studio and preview, each containing the package readback.
// For verification also include expectedRelease, context and panel from live readbacks.
import {skillBrand,listingDrift} from './branding.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { VERSION, widgets, workbenches } from '../studio/worker/release.mjs'
import { handoffPins } from '../studio/worker/private-handoff.mjs'
import { ORIGIN } from '../connector/config.mjs'
const {zipSync,unzipSync,strToU8}=createRequire(new URL('../connector/package.json',import.meta.url))('fflate')
const root=realpathSync(fileURLToPath(new URL('..',import.meta.url)))
const [command,output]=process.argv.slice(2)
const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)}
const inputs=createInterface({input:process.stdin,terminal:false})
const data=JSON.parse((await inputs[Symbol.asyncIterator]().next()).value)
inputs.close()
process.stdin.pause()
const site='https://studio.framelab.pouyan.ai'
const template=readFileSync(join(root,'plugin/skills/framelab/SKILL.md'),'utf8')
const both=[['studio',site,workbenches[0]],['preview',ORIGIN,widgets[0]]]
const archives=[]
const listing={}
requireThat(command==='prepare'||command==='verify','Use prepare <private-directory> or verify')
for(const [key,host,uri] of both){
  const {package:pkg,expectedRelease,context,panel}=data[key]
  const {plugin,contents}=pkg
  const appId=plugin.plugin_id
  const preview=key==='preview'
  const fail=message=>key+' '+message
  requireThat(createHash('sha256').update(appId).digest('hex')===handoffPins[host],fail('unexpected plugin'))
  requireThat(!pkg.next_offset && plugin.current_release_id && plugin.scope==='USER' && plugin.discoverability==='PRIVATE',fail('check release and audience'))
  const binding=JSON.parse(contents['.app.json']).apps[plugin.name]
  requireThat(binding && 'plugin_'+binding.id===appId,fail('unexpected app binding'))
  const skill='skills/'+(preview?'framelab-preview':'framelab')+'/SKILL.md'
  const old=contents[skill]||''
  const mark='## Personal series continuity'
  const extra=old.includes(mark)?'\n\n'+old.slice(old.indexOf(mark)).trimEnd():''
  let text=template.trimEnd()
  if(preview)text=text.replace('name: framelab\n','name: framelab-preview\n').replace('Use FrameLab to','Use FrameLab Preview to')
  text=text.replaceAll(site+'/#jobs',host+'/?view=jobs#connect='+appId).replaceAll(site,host)+extra+'\n'
  const branding=skillBrand(preview)
  listing[key]=listingDrift(pkg,preview)
  const overlay={}
  for(const [path,bytes] of Object.entries(branding)){
    const file=pkg.files.find(f=>f.path===path)
    const yaml=path.endsWith('.yaml')
    if(yaml&&file)requireThat(typeof contents[path]==='string',fail('read installed skill metadata first'))
    const match=file?.size_bytes===bytes.length&&(!yaml||contents[path]===bytes.toString())
    if(command==='verify'||plugin.version===VERSION)requireThat(match,fail('skill branding drift: '+path))
    else if(!match)overlay[path]=bytes
  }
  for(const file of ['plugin.json','.codex-plugin/plugin.json']){
    const manifest=JSON.parse(contents[file])
    requireThat(manifest.name===plugin.name && manifest.version===plugin.version,fail('inconsistent input manifest'))
    manifest.version=VERSION
    if(file.startsWith('.codex-plugin'))manifest.skills='./skills'
    overlay[file]=strToU8(JSON.stringify(manifest,null,2)+'\n')
  }
  if(command==='verify'){
    requireThat(plugin.version===VERSION && plugin.current_release_id===expectedRelease,fail('stale installed package'))
    requireThat(old.trim()===text.trim(),fail('installed instructions differ'))
    for(const result of [context,panel]){
      requireThat(result?.release?.version===VERSION && result?.release?.resourceUri===uri,fail('MCP version or widget drift'))
      requireThat(result?.preferences?.titleStyle && result?.preferences?.descriptionStyle,fail('missing Publish controls'))
    }
    requireThat(panel.tab==='jobs',fail('Publish unavailable'))
    console.log(key,VERSION,uri,'authenticated package, tools and panel match')
    continue
  }
  requireThat(/^\d+\.\d+\.\d+$/.test(plugin.version),fail('unexpected version'))
  const oldVersion=plugin.version.split('.').map(Number), next=VERSION.split('.').map(Number)
  const i=next.findIndex((n,i)=>n!==oldVersion[i])
  if(i<0){
    requireThat(old.trim()===text.trim(),fail('same version has different instructions, advance release'))
    console.log(key,VERSION,'already installed. Skip upload.')
    continue
  }
  requireThat(next[i]>oldVersion[i],fail('refusing a downgrade'))
  requireThat(!pkg.files.some(f=>f.path===skill)||old,fail('read the existing instructions first'))
  requireThat(!old.includes(mark)||text.includes(mark),fail('lost personal instructions'))
  overlay[skill]=strToU8(text)
  const zip=zipSync(overlay)
  const check=unzipSync(zip)
  for(const file of Object.keys(overlay))requireThat(Buffer.from(check[file]).equals(overlay[file]),fail('bad overlay'))
  archives.push([key,zip])
}
for(const [key,zip] of archives){
  const dir=realpathSync(output)
  requireThat(dir!==root && !dir.startsWith(root+'/'),'Use a private directory outside this checkout')
  writeFileSync(join(dir,key+'.zip'),zip,{flag:'wx',mode:0o600})
  console.log(key,VERSION,'private overlay validated')
}
console.log('App listing differences',JSON.stringify(listing))
