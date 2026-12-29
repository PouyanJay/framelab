import test from 'node:test'
import assert from 'node:assert/strict'
import {reconcile,order,backoff} from './reconcile.mjs'
const sha=n=>n.toString(16).repeat(40)
const artifact=number=>({number,hash:'sha256:'+'a'.repeat(64)})
const build=n=>({tree:sha(n),version:'3.6.'+(2-n),studio:artifact(n),website:artifact(n)})
function fixture(){
  let now=1000
  const f={p:{schema:1,active:'primary',base:sha(3),primary:build(2),standby:build(1)},
    refs:{main:sha(4),verified:sha(3)},status:{vercel:'current'},writes:[],commits:[],marks:0,
    tick:ms=>now+=ms}
  f.io={
    owner:'a',head:f.refs.main,tree:sha(2),version:'3.6.0',now:()=>now,sleep:async ms=>f.tick(ms),
    load:async()=>structuredClone(f.p),save:async p=>{f.p=structuredClone(p)},
    refs:async()=>({...f.refs}),owns:async()=>true,tests:async()=>true,preflight:async()=>{},
    observe:async k=>({status:f.status[k]||'ready'}),
    publish:async k=>{
      assert.equal(f.p.phase,'publishing-'+k)
      f.writes.push([k,now]);f.status[k]='current';return 'accepted'
    },
    confirmFailure:async(k,b,o)=>o.status==='transient',
    validateTree:async()=>{},checkChild:async()=>{},
    commit:async(b,kind)=>{f.commits.push([b.tree,kind]);return sha(5)},
    advance:async to=>{f.refs.main=to},
    verify:async()=>assert(order.every(k=>f.status[k]==='current')),
    mark:async(from,to)=>{assert.equal(f.refs.verified,from);f.marks++;f.refs.verified=to}
  }
  return f
}
test('verified reruns only read, including drift checks',async()=>{
  const f=fixture()
  assert.equal(await reconcile(f.io),'verified')
  assert.equal(await reconcile(f.io),'verified')
  f.status.preview='unknown'
  await assert.rejects(reconcile(f.io))
  assert.equal(f.marks,1)
  assert.equal(f.writes.length,4)
})
test('two definite rejections, backoff and success',async()=>{
  const f=fixture(),base=f.io.publish,t=[]
  f.io.publish=async k=>{
    if(k==='studio'){t.push(f.io.now());if(t.length<3)return 'rejected'}
    return base(k)
  }
  assert.equal(await reconcile(f.io),'verified')
  assert.deepEqual(t,[1000,1000+backoff(1),1000+backoff(1)+backoff(2)])
  assert.equal(f.p.counts.studio,3)
})
test('lost acknowledgment skips the deployed Site on resume',async()=>{
  const f=fixture(),base=f.io.publish
  f.io.publish=async k=>{await base(k);return 'uncertain'}
  assert.equal(await reconcile(f.io),'uncertain-studio')
  f.io.publish=base
  assert.equal(await reconcile(f.io),'verified')
  assert.deepEqual(f.writes.map(([k])=>k),order.slice(1))
})
test('workspace crash after private upload, lease expiry and fresh owner',async()=>{
  const f=fixture(),base=f.io.publish
  f.io.publish=async k=>{await base(k);if(k==='framelab')throw Error('offline')}
  await assert.rejects(reconcile(f.io),/offline/)
  f.io.owner='b'
  await assert.rejects(reconcile(f.io),/active/)
  f.tick(730000)
  assert.equal(await reconcile(f.io),'verified')
  assert.equal(f.p.counts.framelab,1)
})
test('a confirmed partial failure restores once, including a lost ref response',async()=>{
  const f=fixture(),base=f.io.publish
  f.io.publish=async k=>{
    if(k!=='website')return base(k)
    f.status.website='transient';return 'rejected'
  }
  f.io.advance=async to=>{f.refs.main=to;throw Error('connection lost')}
  await assert.rejects(reconcile(f.io),/connection lost/)
  assert.equal(f.p.counts.website,3)
  assert.equal(f.marks,0)
  assert.deepEqual(f.commits,[[sha(1),'restore']])
  Object.assign(f.io,{owner:'b',head:sha(5),tree:sha(1),version:'3.6.1'})
  f.status={vercel:'current'}
  assert.equal(await reconcile(f.io),'exhausted-website')
  assert.equal(f.commits.length,1)
  assert.equal(f.p.active,'standby')
  f.status.website='current'
  assert.equal(await reconcile(f.io),'verified')
  assert.equal(f.refs.verified,sha(5))
})
test('Vercel failure retries exactly the same tree, never force resets',async()=>{
  const f=fixture()
  f.status.vercel='transient'
  assert.equal(await reconcile(f.io),'retry')
  assert.deepEqual(f.commits,[[sha(2),'retry']])
  assert.equal(f.writes.length,0)
  f.io.head=f.refs.main;f.status.vercel='current'
  assert.equal(await reconcile(f.io),'verified')
  assert.equal(f.p.counts.vercel,1)
})
for(const status of ['unknown','pending','blocked'])test(status+' status cannot authorize rollback',async()=>{
  const f=fixture()
  f.status.website=status
  assert.match(await reconcile(f.io),/-website$/)
  assert.equal(f.marks+f.commits.length,0)
  assert.equal(f.writes.length,1)
})
test('another push, changed approval, unexpected tree, or journal conflict aborts',async()=>{
  for(const change of [
    f=>f.refs.main=sha(7),f=>f.refs.verified=sha(8),f=>f.io.tree=sha(7),
    f=>f.io.owns=async()=>false,f=>f.p.standby.version='3.5.0',f=>f.io.save=async()=>{throw Error('CAS')}
  ]){
    const f=fixture();change(f)
    await assert.rejects(reconcile(f.io))
    assert.equal(f.writes.length+f.marks,0)
  }
})
test('tests or authenticated proof missing keeps the gate closed',async()=>{
  const f=fixture()
  f.io.tests=async()=>false
  assert.equal(await reconcile(f.io),'awaiting-tests')
  assert.equal(f.writes.length,0)
  f.io.tests=async()=>true
  f.io.verify=async()=>{throw Error('panel version drift')}
  await assert.rejects(reconcile(f.io),/drift/)
  assert.equal(f.marks,0)
})
test('no compensation on ambiguous exhaustion or unsafe standby',async()=>{
  const f=fixture()
  f.p.counts={website:3}
  assert.equal(await reconcile(f.io),'exhausted-website')
  f.status.website='transient'
  f.io.validateTree=async()=>{throw Error('unsafe')}
  await assert.rejects(reconcile(f.io),/unsafe/)
  assert.equal(f.commits.length,0)
})
test('a newer main arriving during publication stops all subsequent writes',async()=>{
  const f=fixture(),base=f.io.publish
  f.io.publish=async k=>{await base(k);f.refs.main=sha(6)}
  await assert.rejects(reconcile(f.io),/Superseded/)
  assert.equal(f.writes.length,1)
  assert.equal(f.marks,0)
})
