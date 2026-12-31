// This is an upload candidate, never evidence of approval or publication.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {directoryInputs} from '../../connector/directory.mjs'
import {VERSION,ORIGIN,RESOURCE} from '../../connector/config.mjs'
import {handoffPins} from '../../studio/worker/private-handoff.mjs'
import {checkBrand} from '../branding.mjs'

const {zipSync,unzipSync,strToU8,strFromU8} = createRequire(new URL('../../connector/package.json',import.meta.url))('fflate')
const sha = value => createHash('sha256').update(value).digest('hex')
const encode = value => strToU8(JSON.stringify(value,null,2)+'\n')
export function candidate(){
  checkBrand()
  const {listing,assets,skill,config}=directoryInputs()
  const ext=listing.extensions['com.openai']
  const {review,publication,interface:info}=ext
  assert.equal(listing.version,VERSION)
  assert.equal(info.displayName,'FrameLab')
  assert.equal(info.category,'Creativity')
  assert.equal(info.shortDescription,'Your AI video studio')
  assert(!listing.apps&&!ext.apps)
  assert.deepEqual(Object.keys(config.mcpServers),['framelab'])
  const server=config.mcpServers.framelab
  assert.equal(server.url,RESOURCE)
  assert.equal(server.extensions['com.openai'].auth.client.mode,'dcr')
  for(const field of ['websiteURL','privacyPolicyURL','supportURL','termsOfServiceURL']){
    const u=new URL(info[field])
    assert([ORIGIN,'https://framelab.pouyan.ai'].includes(u.origin)&&!u.username&&!u.password&&!u.search)
  }
  // Stable reviewer URL. Verify playback and relevance again before every submission.
  review.demo_recording_url=ORIGIN+'/demo.html'
  assert(publication.release_notes.trim())
  for(const c of review.test_cases.positive)assert(c.description&&c.prompt&&c.tools_triggered&&c.expected_behavior)
  for(const c of review.test_cases.negative)assert(c.description&&c.prompt)
  const files={...assets,'plugin.json':encode(listing),'mcp.json':encode(config),'skills/framelab/SKILL.md':strToU8(skill)}
  const zip=zipSync(files,{mtime:new Date(2020,0,1),level:6})
  const unpack=unzipSync(zip)
  assert.equal(Object.keys(unpack).length,10)
  for(const [name,bytes] of Object.entries(unpack)){
    assert(/^(plugin\.json|mcp\.json|skills\/framelab\/(SKILL\.md|agents\/openai\.yaml)|(skills\/framelab\/)?assets\/(framelab(-dark|-512|-64)?\.png|hugeicons-license\.txt))$/.test(name))
    assert(Buffer.from(bytes).equals(files[name]))
    if(!name.endsWith('.png'))assert.doesNotMatch(strFromU8(bytes),/plugin_asdk|chatgpt\.site|Rarefied Gas|client_secret|PRIVATE KEY|\.app\.json|FrameLab Preview/i)
  }
  return {version:VERSION,zip,sha256:sha(zip)}
}

const phases=['preparing','draft','in_review','changes_requested','approved','published','unavailable']
export function status(record,build,now=Date.now()){
  assert(record?.schema===1&&phases.includes(record.phase),'Missing or invalid directory evidence')
  const checked=Date.parse(record.checkedAt)
  assert(checked<=now+60000 && now-checked<=24*3600000,'Directory observation stale. Recheck the authenticated dashboard.')
  assert(/^\d+\.\d+\.\d+$/.test(record.version),'Invalid observed version')
  assert(record.previewPrivate===true,'FrameLab Preview privacy unverified')
  assert(record.phase!=='unavailable','Directory unavailable or listing withdrawn')
  if(record.version!==build.version)return 'version mismatch'
  if(record.sha256!==build.sha256)return 'package mismatch'
  if(record.phase!=='published')return record.phase
  assert(record.cleanAccount===true,'Independent access test missing')
  assert(/^https:\/\/chatgpt\.com\/plugins\/plugin_[a-zA-Z0-9_-]+$/.test(record.url),'Public listing URL missing')
  assert(!Object.values(handoffPins).includes(sha(record.url.split('/').at(-1))),'Private destination refused')
  return 'published'
}
export async function verifyPublic(record,request=fetch){
  const get=async url=>{
    const res=await request(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
    assert(res.ok&&res.headers.get('content-type')?.includes('text/html'),'Public page unavailable')
    return res.text()
  }
  const listing=await get(record.url)
  assert(/<title[^>]*>[^<]*FrameLab\b(?! Preview)/i.test(listing),'Listing could not be verified without an owner session')
  const id=record.url.split('/').at(-1)
  for(const host of Object.keys(handoffPins)){
    const html=await get(host+'/')
    assert(html.includes('let pluginId="'+id+'"'),'Public handoff unavailable or wrong destination on '+host)
    assert(html.includes('class="release-version">v'+VERSION+'<'),'Public Studio version drift')
  }
}
function report(message){
  console.log(message)
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const build=candidate()
  const file='FrameLab-'+build.version+'-directory-draft.zip'
  mkdirSync('build',{recursive:true})
  writeFileSync('build/'+file,build.zip)
  report('Directory candidate '+file+' • SHA-256 '+build.sha256)
  if(process.argv.includes('--check')){
    const record=JSON.parse(readFileSync(process.argv[process.argv.indexOf('--check')+1],'utf8'))
    const phase=status(record,build)
    report('Directory '+record.version+' • '+record.phase+' • target '+build.version+' • '+phase)
    const monitor=process.argv.includes('--monitor') && !process.argv.includes('--require-public')
    if(phase==='published'){
      await verifyPublic(record)
      report('Public listing and both Studio destinations verified.')
    }else if(monitor && phase==='in_review'){
      const message='FrameLab '+build.version+' is in review. Public availability remains unverified.'
      console.log('::warning::'+message)
      report(message)
    }else{
      report('Public release blocked ('+phase+'). Check the dashboard and release evidence.')
      if(monitor||process.argv.includes('--require-public')||record.phase==='published'||record.phase==='changes_requested')process.exitCode=1
    }
    // Every successful attempt emits its own result, including retries.
    if(monitor && !process.exitCode && process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT,'published='+(phase==='published')+'\n')
  }
}
