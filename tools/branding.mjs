import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'

const bytes = path => readFileSync(new URL('../'+path,import.meta.url))
const extension = JSON.parse(bytes('plugin/plugin.json')).extensions['com.openai']
const target = extension.interface
// A rescue restores the last runtime and its older manifest without rewriting it.
const legacy = JSON.parse(bytes('plugin/plugin.json')).version === '3.8.1' && !target.brandColor
const source = 'plugin/skills/framelab/'
export const iconSizes = {64:64,512:512,light:128,dark:128}
export const icon = name => bytes('studio/public/icon/framelab-'+name+'.png')
export function skillBrand(preview) {
  const folder = preview ? 'skills/framelab-preview/' : 'skills/framelab/'
  const yaml = bytes(source+'agents/openai.yaml').toString()
  const result = {[folder+'agents/openai.yaml']:Buffer.from(preview ? yaml.replaceAll('FrameLab','FrameLab Preview') : yaml)}
  for(const name of ['framelab-64.png','framelab-512.png','hugeicons-license.txt'])
    result[folder+'assets/'+name]=bytes(source+'assets/'+name)
  return result
}
function png(data,size) {
  assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(data.readUInt32BE(16),size)
  assert.equal(data.readUInt32BE(20),size)
  assert(data.length<=5*1024*1024)
}
export function checkBrand() {
  for(const [name,size] of Object.entries(iconSizes)) png(icon(name),size)
  for(const dark of ['', 'Dark']){
    const file='./assets/framelab'+(dark?'-dark':'')+'.png'
    assert.equal(target['logo'+dark],file)
    assert.equal(target['composerIcon'+dark],file)
    png(bytes('plugin/'+file),1024)
  }
  assert.equal(target.category,'Creativity')
  assert.deepEqual(target.defaultPrompt,extension.review.prompts)
  assert.equal(new Set(target.defaultPrompt.map(p=>p.trim().replace(/\s+/g,' '))).size,3)
  for(const p of target.defaultPrompt) assert(/^[^@\r\n]{1,128}$/.test(p)&&p.trim())
  assert(target.shortDescription.length<=30)
  for(const n of [64,512]) assert(icon(n).equals(bytes(source+'assets/framelab-'+n+'.png')))
  if(legacy) return
  assert.equal(target.shortDescription,'Your AI video studio')
  assert.equal(target.brandColor,'#E96507')
  assert.equal(target.brandColorDark,'#FF893E')
  const desc=JSON.parse(bytes('studio/public/site.webmanifest')).description
  assert(desc && target.longDescription.startsWith(desc))
  for(const path of ['website/index.html','studio/worker/server.mjs']){
    const page=bytes(path).toString()
    assert(page.includes('FrameLab · '+target.shortDescription) && page.includes('property="og:description" content="'+desc+'"'),path)
  }
  for(const preview of [false,true]){
    const files=skillBrand(preview)
    const yaml=Object.values(files)[0].toString()
    for(const s of ['display_name: "FrameLab'+(preview?' Preview':'')+'"','short_description: "'+target.shortDescription+'"',
      'brand_color: "'+target.brandColorDark+'"','icon_small: "./assets/framelab-64.png"','icon_large: "./assets/framelab-512.png"'])
      assert(yaml.includes(s),s)
  }
}
// App-managed presentation is read-only here. Report field names only.
export function listingDrift(pkg,preview) {
  const current = JSON.parse(pkg.contents['plugin.json']).extensions['com.openai'].interface
  const compat = JSON.parse(pkg.contents['.codex-plugin/plugin.json']).interface
  const expected = {...target,displayName:preview?'FrameLab Preview':'FrameLab'}
  const differences = new Set()
  for(const info of [current,compat]){
    for(const k of ['displayName','category','shortDescription','longDescription','defaultPrompt','brandColor','brandColorDark'])
      if(!isDeepStrictEqual(info?.[k],expected[k]))differences.add(k)
    for(const k of ['logo','logoDark','composerIcon','composerIconDark']){
      const ref=info?.[k]
      if(ref!==expected[k] || !pkg.files.some(f=>f.path===ref?.slice(2)&&f.size_bytes===bytes('plugin/'+expected[k]).length))
        differences.add(k)
    }
  }
  return [...differences]
}
