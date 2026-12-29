import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkBrand,listingDrift,skillBrand} from '../branding.mjs'
const read=p=>readFileSync(new URL('../../plugin/'+p,import.meta.url))
test('App presentation drift remains separate from packaged skill branding',()=>{
  checkBrand()
  const manifest=JSON.parse(read('plugin.json'))
  const info=manifest.extensions['com.openai'].interface
  const pkg={contents:{'plugin.json':JSON.stringify(manifest),'.codex-plugin/plugin.json':JSON.stringify({interface:info})},
    files:['assets/framelab.png','assets/framelab-dark.png'].map(path=>({path,size_bytes:read(path).length}))}
  assert.deepEqual(listingDrift(pkg,false),[])
  pkg.files.pop()
  info.defaultPrompt=null
  info.shortDescription='Old subtitle'
  pkg.contents['plugin.json']=JSON.stringify(manifest)
  assert.deepEqual(listingDrift(pkg,false).sort(),['composerIconDark','defaultPrompt','logoDark','shortDescription'])
  assert(listingDrift(pkg,true).includes('displayName'))
})
test('Both skill variants resolve their own icons',()=>{
  for(const preview of [true,false]){
    const root=preview?'skills/framelab-preview/':'skills/framelab/'
    const files=skillBrand(preview)
    const yaml=files[root+'agents/openai.yaml'].toString()
    assert(yaml.includes(preview?'display_name: "FrameLab Preview"':'display_name: "FrameLab"'))
    for(const n of [64,512])assert.equal(files[root+'assets/framelab-'+n+'.png'].readUInt32BE(16),n)
  }
})
