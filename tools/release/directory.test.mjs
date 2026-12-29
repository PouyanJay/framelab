import test from 'node:test'
import assert from 'node:assert/strict'
import {candidate,status,verifyPublic} from './directory.mjs'
const build=candidate()
const record={schema:1,phase:'draft',version:build.version,sha256:build.sha256,previewPrivate:true,checkedAt:new Date().toISOString()}
test('directory ZIP is reproducible and version-specific',()=>{
  assert.equal(candidate().sha256,build.sha256)
  assert.equal(status({...record,version:'1.0.0'},build),'version mismatch')
  assert.equal(status({...record,sha256:'bad'},build),'package mismatch')
})
test('submission and approval do not establish public access',()=>{
  for(const phase of ['draft','in_review','changes_requested','approved'])assert.equal(status({...record,phase},build),phase)
  for(const change of [{previewPrivate:false},{phase:'withdrawn'},{phase:'published'},{checkedAt:'invalid'},{checkedAt:'2000-01-01'}])
    assert.throws(()=>status({...record,...change},build))
})
test('public check needs a clean account, a listing and matching Studio destinations',async()=>{
  const live={...record,phase:'published',url:'https://chatgpt.com/plugins/plugin_fixture',cleanAccount:true}
  assert.equal(status(live,build),'published')
  assert.throws(()=>status({...live,cleanAccount:false},build))
  assert.throws(()=>status({...live,url:'https://example.org/plugins/plugin_fixture'},build))
  const html=s=>new Response(s,{headers:{'content-type':'text/html'}})
  const listing='<title>FrameLab | ChatGPT Plugins</title>'
  const web='let pluginId="plugin_fixture";<span class="release-version">v'+build.version+'</span>'
  const request=async url=>html(url===live.url?listing:web)
  await verifyPublic(live,request)
  await assert.rejects(()=>verifyPublic(live,async()=>html('<title>Sign in</title>')))
  await assert.rejects(()=>verifyPublic(live,async url=>html(url===live.url?listing.replace('FrameLab','FrameLab Preview'):web)))
  await assert.rejects(()=>verifyPublic(live,async url=>html(url===live.url?listing:web.replace('fixture','wrong'))))
})
