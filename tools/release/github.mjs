// Run after runtime verification. Directory approval has its own independent gate.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,appendFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const repo='PouyanJay/framelab'
const marker='<!-- framelab-directory-verified -->'
const publicNote=marker+'\n\n**Update:** Public ChatGPT directory access has been verified for this version.'
const sha=/^[a-f0-9]{40}$/

// A tooling-only follow-up must not move a published tag. Fail closed on other changes.
export function sameRuntime(from,to){
  assert.match(from,sha)
  assert.match(to,sha)
  git('merge-base','--is-ancestor',from,to)
  const paths=git('diff','--no-renames','--name-only','-z',from,to).split('\0').filter(Boolean)
  return paths.every(p=>/^(?:\.github\/workflows\/|tools\/|releases\/|AGENTS\.md$)/.test(p))
}

export function releaseNotes(tag,curated){
  const name='FrameLab '+tag
  if(!curated)return {name,body:'[Open FrameLab Studio](https://studio.framelab.pouyan.ai/)\n\nThis release tracks the verified Studio deployment. ChatGPT directory publication is tracked separately.',generate_release_notes:true}
  const [title,...lines]=curated.trim().split('\n')
  const body=lines.join('\n').trim()
  assert(title==='# '+name||title.startsWith('# '+name+' — '),'Release notes title does not match version')
  assert(body.length>0&&!body.includes(marker),'Invalid release notes')
  return {name:title.slice(2),body,generate_release_notes:false}
}

export async function reconcileRelease({version,head,mode,api,notes,compatible=sameRuntime}){
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert.match(head,sha)
  assert(['--publish','--check','--confirm-directory'].includes(mode))
  const tag='v'+version
  const ref=async id=>(await api('git/ref/'+id))?.object?.sha
  const guard=async()=>{
    const [main,verified]=await Promise.all([ref('heads/main'),ref('heads/verified-release')])
    assert(main===head&&verified===head,'Stale checkout or pending runtime verification')
  }
  const inspect=async()=>{
    const [tagRef,release]=await Promise.all([api('git/ref/tags/'+tag),api('releases/tags/'+tag)])
    if(tagRef){
      const o=tagRef.object
      assert(o?.type==='commit' && (o.sha===head||compatible(o.sha,head)),'Unexpected tag target')
    }
    if(release){
      assert(tagRef&&release.tag_name===tag&&!release.draft&&!release.prerelease&&release.published_at,'Unpublished or conflicting release')
      assert(release.body?.trim()&&release.name?.trim(),'Release notes missing')
      assert.equal(release.html_url,'https://github.com/'+repo+'/releases/tag/'+tag)
    }
    return {tagRef,release}
  }
  await guard()
  let {tagRef,release}=await inspect()
  if(!release&&mode==='--publish'){
    const copy=releaseNotes(tag,notes)
    if(!tagRef){
      await guard()
      // Atomic create only. Never patch, delete or force an existing ref.
      await api('git/refs','POST',{ref:'refs/tags/'+tag,sha:head})
    }
    const current=await inspect()
    assert.equal(current.tagRef?.object?.sha,head,'Refusing to publish a tag on another commit')
    if(!current.release){
      await guard()
      await api('releases','POST',{tag_name:tag,target_commitish:head,...copy,draft:false,prerelease:false,make_latest:'true'})
    }
    release=(await inspect()).release
  }
  assert(release,'Verified runtime is missing its GitHub release')
  if(mode==='--confirm-directory'&&!release.body.includes(marker)){
    await guard()
    assert(Number.isSafeInteger(release.id))
    const previous=release.body
    const current=(await inspect()).release
    assert(current.id===release.id&&current.body===previous,'Release was edited concurrently')
    await api('releases/'+release.id,'PATCH',{body:previous+'\n\n'+publicNote})
    release=(await inspect()).release
    assert(release?.body?.includes(publicNote),'Public release note was not saved')
  }
  await guard()
  return release.html_url
}

async function api(path,method='GET',payload){
  const r=await fetch('https://api.github.com/repos/'+repo+'/'+path,{
    method,redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+process.env.GH_TOKEN,
      'Content-Type':'application/json','User-Agent':'framelab-release'},
    body:payload?JSON.stringify(payload):undefined
  })
  if(r.status===404&&method==='GET')return null
  if(!r.ok)throw Error(method+' '+path+' returned '+r.status)
  return r.json()
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {GITHUB_REPOSITORY,GITHUB_SHA,GITHUB_REF,GH_TOKEN,GITHUB_STEP_SUMMARY}=process.env
  assert.equal(GITHUB_REPOSITORY,repo)
  assert(GH_TOKEN && (GITHUB_REF==='refs/heads/main'||(process.argv[2]==='--check'&&GITHUB_REF==='refs/heads/verified-release')),'Unexpected release ref')
  const head=git('rev-parse','HEAD')
  assert.equal(head,GITHUB_SHA)
  const {version}=JSON.parse(readFileSync('package.json','utf8'))
  const file='releases/v'+version+'.md'
  const notes=existsSync(file)?readFileSync(file,'utf8'):null
  const mode=process.argv[2]
  // Re-read refs and release state after any lost acknowledgement.
  const delays=mode==='--check'?[0,15000,45000,60000]:[0,5000,20000]
  for(const delay of delays){
    if(delay)await sleep(delay)
    try{
      const url=await reconcileRelease({version,head,mode,api,notes})
      const summary='Verified GitHub release and notes: '+url
      console.log(summary)
      if(GITHUB_STEP_SUMMARY)appendFileSync(GITHUB_STEP_SUMMARY,summary+'\n')
      break
    }catch(e){
      if(delay===delays.at(-1))throw e
      console.warn('Rechecking GitHub release:',e.message)
    }
  }
}
