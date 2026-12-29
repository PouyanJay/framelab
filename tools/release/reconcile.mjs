// Pure orchestration. The adapter reads real provider state, including after a lost ACK.
// Only a confirmed failure may start compensation. Unknown state is never a failure.
export const sites=['studio','website']
export const apps=['framelab','preview']
export const order=['vercel',...sites,...apps]
const attempts=3
const leaseMs=12*60*1000
export function checkPlan(p) {
  const sha=v=>typeof v==='string' && /^[0-9a-f]{40}$/.test(v)
  const bad=()=>{throw Error('Invalid release plan')}
  if(p?.schema!==1||!sha(p.base)||!['primary','standby'].includes(p.active))bad()
  for(const build of [p.primary,p.standby]){
    if(!sha(build?.tree)||!/^\d+\.\d+\.\d+$/.test(build.version))bad()
    for(const key of sites){
      const s=build[key]
      if(!Number.isSafeInteger(s?.number)||s.number<1||!/^sha256:[a-f0-9]{64}$/.test(s.hash))bad()
    }
  }
  const [major,minor,patch]=p.primary.version.split('.')
  if(p.standby.version!==[major,minor,+patch+1].join('.')||p.primary.tree===p.standby.tree)bad()
  for(const k of sites)if(p.primary[k].number<=p.standby[k].number)bad()
  if(p.head&&!sha(p.head))bad()
  if(p.active==='standby'&&!p.head)bad()
  if(p.halt&&!order.includes(p.halt))bad()
  if(p.rejected&&!order.includes(p.rejected))bad()
  if(p.lease && (!Number.isSafeInteger(p.lease.until)||typeof p.lease.owner!=='string'))bad()
  if(p.transition && (!order.includes(p.transition.key)||!sha(p.transition.to)||p.transition.from!==p.head||!sha(p.head)||
     !['retry','restore'].includes(p.transition.kind)||p.transition.to===p.head))bad()
  if(p.nextAt!==undefined&&!Number.isSafeInteger(p.nextAt))bad()
  for(const [key,n] of Object.entries(p.counts||{}))
    if(!order.includes(key)||!Number.isInteger(n)||n<0||n>attempts)bad()
}
export const backoff=n=>[5000,20000,60000][Math.min(n-1,2)]
export class Stop extends Error {}
export async function reconcile(io) {
  const {head,tree,version,owner}=io
  const p=await io.load()
  checkPlan(p)
  const requireSafe=(value,message)=>{if(!value)throw new Stop(message)}
  const guard=async()=>{
    const refs=await io.refs()
    requireSafe(refs.main===head,'Superseded release')
    requireSafe(refs.verified===p.base||refs.verified===head,'Verified base moved')
    return refs
  }
  const refs=await guard()
  if(p.transition){
    // A ref write may have succeeded immediately before a disconnect.
    const t=p.transition
    if(head===t.to){
      requireSafe(t.from===p.head && (t.kind==='restore'||t.kind==='retry'),'Unexpected transition')
      if(t.kind==='restore'){
        requireSafe(p.active==='primary','Repeated rollback')
        p.active='standby'
        p.counts={}
        delete p.halt
        delete p.rejected
      }
      p.head=head
      delete p.transition
      delete p.lease
    }else requireSafe(head===p.head && t.from===head,'Ambiguous ref change')
  }
  const target=p[p.active]
  requireSafe(target.tree===tree && target.version===version,'Unstaged checkout or version')
  requireSafe(!p.head||p.head===head,'Unrelated commit')
  if(refs.verified===head){
    // A completed run must not silently heal later unrelated drift.
    await io.verify(target)
    requireSafe((await guard()).verified===head,'Verification marker moved')
    if(!p.transition && p.phase!=='verified'){
      p.phase='verified'
      delete p.lease
      await io.save(p)
    }
    return 'verified'
  }
  requireSafe(!p.lease||p.lease.until<=io.now()||p.lease.owner===owner,'Another publisher is active')
  p.head=head
  p.counts??={}
  const save=async phase=>{
    p.phase=phase
    p.lease={owner,until:io.now()+leaseMs}
    await io.save(p)
  }
  const fence=async()=>{
    const {verified}=await guard()
    requireSafe(verified===p.base && p.lease.until>io.now() && await io.owns(),'Publication lease lost')
  }
  const move=async (kind,key)=>{
    // The replacement is a child of the failed SHA. No resets, deletions or force pushes.
    await fence()
    const next=kind==='restore'?p.standby:target
    await io.validateTree(next,kind)
    if(!p.transition){
      const to=await io.commit(next,kind)
      requireSafe(/^[a-f0-9]{40}$/.test(to),'Missing recovery commit')
      p.transition={kind,from:head,to,key}
      await save('moving')
    }
    await io.checkChild(p.transition.to,next.tree,head)
    await fence()
    await io.advance(p.transition.to)
    return kind
  }
  const wait=async reason=>{
    p.phase=reason
    delete p.lease
    await io.save(p)
    return reason
  }
  await save('checking')
  if(p.transition){
    requireSafe(p.transition.kind!=='restore'||p.active==='primary','Repeated rollback')
    await io.preflight(target)
    const {kind,key}=p.transition
    requireSafe(order.includes(key),'Unknown interrupted operation')
    const readback=await io.observe(key,target)
    if(readback.status==='current'){
      delete p.transition
      return wait('recheck')
    }
    if(kind==='restore'?!await io.confirmFailure(key,target,readback):readback.status!=='transient')
      return wait('unconfirmed-transition')
    return move(kind,key)
  }
  if(!await io.tests())return wait('awaiting-tests')
  await io.preflight(target)
  let partial=false
  for(const key of order){
    let polls=0
    for(;;){
      const observed=await io.observe(key,target)
      const status=observed.status
      if(status==='current'){partial=true;break}
      if(status==='pending'){
        if(++polls>10)return wait('pending-'+key)
        await io.sleep(5000)
        continue
      }
      if(status==='unknown')return wait('uncertain-'+key)
      if(p.halt===key)return wait('blocked-'+key)
      if(!['ready','transient','failed'].includes(status))return wait('blocked-'+key)
      const n=p.counts[key]||0
      if(n>=attempts||status==='failed'){
        if(partial && p.active==='primary' && await io.confirmFailure(key,target,observed))
          return move('restore',key)
        return wait('exhausted-'+key)
      }
      // Persist an attempt BEFORE dispatch. Interrupted writes are reconciled on entry.
      if(n){
        const delay=Math.max(0,p.nextAt-io.now())
        if(delay){await io.sleep(delay);continue}
      }
      delete p.rejected
      p.counts[key]=n+1
      p.nextAt=io.now()+backoff(n+1)
      await save('publishing-'+key)
      await fence()
      if(key==='vercel')return move('retry',key)
      const result=await io.publish(key,target,observed)
      if(result==='rejected'){
        p.rejected=key
        await save('retry-'+key)
      }
      if(result==='blocked'){p.halt=key;return wait('blocked-'+key)}
      if(result==='uncertain')return wait('uncertain-'+key)
      await io.sleep(1200)
    }
  }
  await save('verifying')
  await io.verify(target)
  await fence()
  await io.mark(p.base,head)
  requireSafe((await guard()).verified===head,'Unconfirmed verification marker')
  return wait('verified')
}
