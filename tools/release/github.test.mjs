import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {reconcileRelease,releaseNotes} from './github.mjs'

const head='a'.repeat(40),other='b'.repeat(40),tag='v3.8.0'
const notes=readFileSync(new URL('../../releases/v3.8.0.md',import.meta.url),'utf8')
const url='https://github.com/PouyanJay/framelab/releases/tag/'+tag
function fixture(){
  const refs={'heads/main':head,'heads/verified-release':head}
  const state={writes:[],refs}
  const api=async(path,method='GET',body)=>{
    if(method==='GET'){
      if(path==='releases/tags/'+tag)return state.release
      assert(path.startsWith('git/ref/'))
      const sha=refs[path.slice(8)]
      return sha?{object:{type:'commit',sha}}:null
    }
    state.writes.push(path)
    if(path==='git/refs'){
      assert.equal(method,'POST')
      assert.deepEqual(body,{ref:'refs/tags/'+tag,sha:head})
      assert(!refs['tags/'+tag])
      refs['tags/'+tag]=head
      if(state.supersede)refs['heads/main']=other
    }else if(path==='releases'){
      assert.equal(method,'POST')
      assert.equal(body.target_commitish,head)
      assert.equal(body.make_latest,'true')
      state.release={...body,id:8,html_url:url,published_at:'2026-12-29'}
    }else{
      assert.equal(path,'releases/8')
      assert.equal(method,'PATCH')
      state.release={...state.release,...body}
    }
    if(state.lost===path)throw Error('Lost response')
  }
  state.run=(mode='--publish',opts={})=>reconcileRelease({api,head,version:'3.8.0',mode,notes,compatible:()=>false,...opts})
  return state
}
test('first release has curated notes and future versions use automatic generation',async()=>{
  const f=fixture()
  assert.equal(await f.run(),url)
  assert.match(f.release.name,/Branding & Public Distribution/)
  assert.match(f.release.body,/awaiting review/)
  assert.equal(f.release.generate_release_notes,false)
  assert.equal(releaseNotes('v3.9.0').generate_release_notes,true)
  assert.throws(()=>releaseNotes('v4.0.0',notes))
  await f.run()
  await f.run('--check')
  assert.deepEqual(f.writes,['git/refs','releases'])
})
test('lost tag or release acknowledgement never creates a duplicate',async()=>{
  for(const path of ['git/refs','releases']){
    const f=fixture()
    f.lost=path
    await assert.rejects(f.run(),/Lost response/)
    await f.run()
    assert.deepEqual(f.writes,['git/refs','releases'])
  }
})
test('only verified current main can publish, never rewrite an unrelated tag',async()=>{
  for(const ref of ['heads/main','heads/verified-release','tags/'+tag]){
    const f=fixture()
    f.refs[ref]=other
    await assert.rejects(f.run())
    assert.deepEqual(f.writes,[])
  }
  const f=fixture()
  f.supersede=true
  await assert.rejects(f.run(),/Stale/)
  assert.deepEqual(f.writes,['git/refs'])
})
test('monitor is read only and detects missing notes, drafts and prereleases',async()=>{
  const f=fixture()
  await assert.rejects(f.run('--check'))
  assert.deepEqual(f.writes,[])
  await f.run()
  const saved=f.release
  for(const change of [{body:' '},{draft:true},{prerelease:true},{published_at:null},{tag_name:'v1.0.0'}]){
    f.release={...saved,...change}
    await assert.rejects(f.run('--check'))
  }
  assert.deepEqual(f.writes,['git/refs','releases'])
})
test('directory confirmation preserves edits and appends once even after a lost response',async()=>{
  const f=fixture()
  await f.run()
  f.release.body+='\nManual edit'
  f.lost='releases/8'
  await assert.rejects(f.run('--confirm-directory'),/Lost response/)
  await f.run('--confirm-directory')
  assert.match(f.release.body,/Manual edit/)
  assert.match(f.release.body,/directory access has been verified/)
  assert.deepEqual(f.writes,['git/refs','releases','releases/8'])
})
test('tooling-only follow-ups reuse a release but cannot create one on an old tag',async()=>{
  const f=fixture(),compatible=()=>true
  f.refs['tags/'+tag]=other
  await assert.rejects(f.run('--publish',{compatible}))
  delete f.refs['tags/'+tag]
  await f.run()
  f.refs['tags/'+tag]=other
  assert.equal(await f.run('--publish',{compatible}),url)
  assert.deepEqual(f.writes,['git/refs','releases'])
})
