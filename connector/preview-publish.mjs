// Included only in studio-preview.html. No Google SDK, API requests, file selection or persistent storage.
const channelDesk = (() => {
  const examples = [
    { title: 'Field Notes', handle: '@fieldnotes-example', video: 'The path of a raindrop' },
    { title: 'Motion Lab', handle: '@motionlab-example', video: 'Light through a prism' },
  ].map((channel, i) => ({ ...channel, id: 'sample-' + i }))
  let choices = [], active = null
  return {
    enabled: true,
    status: () => ({ choices, active, connected: !!choices.length }),
    prepare() {},
    connect() { choices = examples },
    choose(index) { active = choices[index] },
    disconnect() { choices = []; active = null },
    view() {
      return '<div class="yt-stack"><div class="yt-intro"><h2>' + glyph('video') + 'Existing videos</h2>' +
        (active ? '<p>Sample channel · ' + active.title + '</p></div><div class="plan-row">' + glyph('play') + active.video + '</div>'
          : '<p>Choose a sample channel above to preview its videos.</p></div>') + '</div>'
    },
    bind() {},
  }
})()
function uploadView() {
  return current?.state === 'ready' ? '<p>Uploads are off in this preview.</p>' : ''
}
function bindUpload() {}
const samples = new Map()
async function previewCall(name,args={}){
 if(name==='show_studio')return {preferences:{},tab:'brief'}
 if(name==='list_jobs')return {jobs:[...samples.values()].filter(j=>!args.id||args.id===j.id).reverse()}
 if(name==='remove_job')return samples.delete(args.id)
 if(['create_job','update_job','approve_copy'].includes(name)){
  const {topic,id=crypto.randomUUID(),state,updated,requestCopy,suggestions,...patch}=args
  const old=samples.get(id)
  if(name!=='create_job'&&(!old||old.updated!==updated))throw Error('Refresh your draft.')
  const preferences=choices(patch,old?.preferences||defaults)
  const copy=reviseCopy(old,preferences,{requestCopy,suggestions,approve:name==='approve_copy'})
  const job={topic:topic??old?.topic??'',id,state:state||old?.state||'draft',preferences,copy,updated:new Date(Math.max(Date.now(),(Date.parse(updated)||0)+1)).toISOString()}
  if(job.state==='ready'&&copy?.status!=='approved')job.state='draft'
  samples.set(id,job)
  return {job}
 }
 throw Error('Unavailable in the design preview.')
}
async function previewWriting(){
 const request=copyRequest()
 const task=await prepareCopy(request)
 if(request){
  const sample={}
  if(request!=='description')sample.titles=task.preferences.title?
   ['Rain, Light and a Hidden City','An Evening in Reflection','Through the Glass']:
   ['What a Raindrop Reveals','A City Inside a Raindrop','How Rain Changes the Light']
  if(request!=='title')sample.description=task.preferences.description?
   'An example rewrite. Follow the changing light across a rain-soaked street.':
   'Watch the city change as a single drop catches the light. This example demonstrates review and editing.'
  await previewCall('update_job',{id:task.id,updated:task.updated,suggestions:sample})
 }
 loadJob(samples.get(task.id));intent='build';tab='jobs';reviewing=false;sheet.close();render();await refreshJobs()
 note('Example wording only. Nothing was sent.')
}
