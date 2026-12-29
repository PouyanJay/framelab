// Authenticated release runner. Only the narrow operations in bridge.mjs are available.
// Never log tool output, package contents, server errors or account identifiers.
import {reconcile,checkPlan,Stop,sites,apps} from './reconcile.mjs'
import {createInterface} from 'node:readline'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
const input=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator]()
const write=o=>process.stdout.write(JSON.stringify(o)+'\n')
const requireSafe=(ok,msg)=>{if(!ok)throw new Stop(msg)}
const cmd=(file,args,data)=>execFileSync(file,args,{encoding:'utf8',stdio:['pipe','pipe','pipe'],
  input:data?JSON.stringify(data)+'\n':undefined,timeout:170000,maxBuffer:4*1024*1024}).trim()
const git=(...args)=>cmd('git',args)
const local=(args,data)=>cmd(process.execPath,args,data)
const apply=process.argv[2]==='--apply'
let listingDifferences,step='checkout',blob,plan,baseVersion,dir
const call=async(op,args={})=>{
  step=op
  write({op,args})
  const line=await input.next()
  requireSafe(!line.done,'Transport ended')
  const r=JSON.parse(line.value)
  requireSafe(r.ok===true,'Provider read or conditional write failed at '+op)
  return r.data
}
const head=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}')
const version=JSON.parse(readFileSync('package.json','utf8')).version
const expect={}
const labels={framelab:'studio',preview:'preview'}
function prepare(packages,build){
  step='private overlay validation'
  for(const key of apps){
    const v=packages[labels[key]].package.plugin.version
    requireSafe([baseVersion,plan.primary.version,build.version].includes(v),'Unexpected installed version')
  }
  if(dir)rmSync(dir,{recursive:true,force:true})
  dir=mkdtempSync(join(tmpdir(),'framelab-overlay-'))
  local(['tools/managed-release.mjs','prepare',dir],packages)
}
async function observe(key,target){
  if(key==='vercel'){
    const state=await call('vercel',{head})
    return {status:({success:'current',pending:'pending',failure:'transient',error:'transient'})[state]||'unknown'}
  }
  if(sites.includes(key)){
    const r=await call('site',{key,number:target[key].number,latest:plan.primary[key].number,hash:target[key].hash})
    requireSafe(r.valid===true,'Hosted source, access or binding changed on '+key)
    return r
  }
  const data=await call('packages')
  prepare(data,target)
  const pkg=data[labels[key]].package.plugin
  return {status:pkg.version===version?'current':'ready',expected:pkg.current_release_id}
}
const io={
  owner:randomUUID(),head,tree,version,now:Date.now,sleep,
  async load(){
    requireSafe(!git('status','--porcelain'),'Use a clean checkout')
    const file=await call('load')
    blob=file.sha
    plan=JSON.parse(file.content)
    checkPlan(plan)
    baseVersion=JSON.parse(git('show',plan.base+':package.json')).version
    return plan
  },
  async save(state){
    requireSafe(apply,'Read-only run. Pending release requires --apply')
    const r=await call('save',{blob,state})
    requireSafe(/^[a-f0-9]{40}$/.test(r),'Journal was modified')
    blob=r
  },
  async owns(){return (await call('load')).sha===blob},
  refs:()=>call('refs'),
  tests:()=>call('tests',{head}),
  async preflight(build){
    requireSafe(!git('merge-base','--is-ancestor',plan.base,head),'Unexpected history')
    await io.validateTree(build)
    for(const k of sites)await observe(k,build)
    prepare(await call('packages'),build)
  },
  observe,
  async publish(key,build,seen){
    requireSafe(apply,'Read-only')
    if(sites.includes(key)){
      return call('deploy',{key,number:build[key].number,latest:plan.primary[key].number,hash:build[key].hash})
    }
    const r=await call('update',{key,expected:seen.expected,archive:join(dir,labels[key]+'.zip'),version})
    if(r.release)expect[key]=r.release
    return r.status
  },
  async confirmFailure(key,build,seen){
    // Never compensate for outages with no proof, stale approvals or unknown writes.
    if(seen.status!=='transient' && !(seen.status==='ready'&&plan.rejected===key))return false
    const current=await observe(key,build)
    if(current.status!==seen.status)return false
    for(const k of sites)if(['unknown','pending','blocked'].includes((await observe(k,build)).status))return false
    prepare(await call('packages'),build)
    return true
  },
  async validateTree(next){
    step='recovery tree proof'
    const standby=git('rev-parse','refs/remotes/origin/standby/v'+plan.primary.version)
    const primary=git('rev-parse',standby+'^')
    const proof=JSON.parse(local(['tools/release/check-tree.mjs',plan.base,primary,standby]))
    requireSafe(proof.primary===plan.primary.tree && proof.standby===plan.standby.tree &&
      proof.version===plan.primary.version && proof.recovery===plan.standby.version &&
      [proof.primary,proof.standby].includes(next.tree),'Unapproved recovery plan')
  },
  commit:(next,kind)=>call('commit',{head,tree:next.tree,kind,version:next.version}),
  checkChild(to,expected,parent){
    step='recovery ancestry'
    cmd('git',['fetch','--no-tags','origin',to])
    requireSafe(git('show','-s','--format=%P %T',to)===parent+' '+expected,'Recovery commit did not match')
  },
  advance:to=>call('advance',{from:head,to}),
  mark:(from,to)=>call('mark',{from,to}),
  async verify(build){
    // The public endpoints may still be propagating. Re-read all proofs on retry.
    for(let n=0;n<3;n++){
      try{
        for(const k of ['vercel',...sites])requireSafe((await observe(k,build)).status==='current','Deployment unconfirmed on '+k)
        step='public versions and assets'
        local(['tools/release-check.mjs','--live'])
        const packages=await call('packages'),live=await call('live')
        for(const k of apps){
          const part=packages[labels[k]]
          part.expectedRelease=expect[k]||part.package.plugin.current_release_id
          Object.assign(part,live[labels[k]])
          requireSafe(part.brief?.release?.version===version&&part.brief.tab==='brief','Missing Brief')
        }
        step='authenticated versions'
        const report=local(['tools/managed-release.mjs','verify'],packages)
        listingDifferences=JSON.parse(report.split('App listing differences ').at(-1))
        return
      }catch(e){if(n===2)throw e;await sleep([5000,20000][n])}
    }
  }
}
try{
  const result=await reconcile(io)
  write({done:true,result,version,head,listingDifferences,attempts:plan.counts})
}catch(e){
  write({done:true,error:e instanceof Stop?e.message:'Unverified at '+step,version,head})
  process.exitCode=1
}finally{
  if(dir)rmSync(dir,{recursive:true,force:true})
  process.stdin.destroy()
}
