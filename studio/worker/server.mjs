import { handoffPins } from './private-handoff.mjs'
import {choices,defaults,templateSnapshot,schema,makeBrief,reviseCopy} from './creative.mjs';
import { VERSION, workbenches } from './release.mjs'
const uri=workbenches[0]
export const studioOrigin='https://studio.framelab.pouyan.ai';
const panelMetadata={
  ui:{domain:studioOrigin,prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}},
  'openai/widgetCSP':{connect_domains:[],resource_domains:[],redirect_domains:[studioOrigin]},
  'openai/ui':{preferredDisplayMode:'inline',availableDisplayModes:['inline','fullscreen']},
  'openai/widgetDescription':'A configurable video brief, voice auditions, optional creative roles and release jobs.'
};
// Keep the icons on the origin serving the MCP endpoint. No account or token is required to fetch them.
const iconRoot='https://framelab-pj.jahangiri-pouyan.chatgpt.site/icon/';
const icons=[
 {src:iconRoot+'framelab-64.png',mimeType:'image/png',sizes:['64x64']},
 {src:iconRoot+'framelab-light.png',mimeType:'image/png',sizes:['128x128'],theme:'light'},
 {src:iconRoot+'framelab-dark.png',mimeType:'image/png',sizes:['128x128'],theme:'dark'}
];
const resource={uri,icons,name:'FrameLab',description:'Video settings, narrator previews, creative team and YouTube release drafts.',mimeType:'text/html;profile=mcp-app'};
const jobKey={type:'string',minLength:1,maxLength:80};
const tools=[];
function add(name,title,description,properties={},required=[],write=false,destructive=false,window=false){
 const _meta=window?{'openai/ui':{entrypoints:[{type:'global'}]},ui:{resourceUri:uri},'openai/outputTemplate':uri}:{ui:{visibility:['app','model']},'openai/widgetAccessible':true};
 tools.push({name,title,description,icons,inputSchema:{type:'object',properties,additionalProperties:false,...required.length?{required}:{}},annotations:{readOnlyHint:!write,openWorldHint:false,destructiveHint:destructive,idempotentHint:name!=='create_job'},_meta});
}
const topic={type:'string',maxLength:4000};
const tab={type:'string',enum:['brief','voice','video','agents','jobs','channel']};
const requestCopy={type:'string',enum:['plan','both','title','description','cancel'],description:'Only for an explicit writing request. Use suggestions to answer a pending request.'}
const suggestions={type:'object',additionalProperties:false,properties:{
 titles:{type:'array',minItems:3,maxItems:3,items:{type:'string',maxLength:100},description:'Three distinct YouTube titles, recommended first.'},
 description:{type:'string',maxLength:5000,description:'Final description grounded in the video. No invented chapters or links.'}
}}
add('show_studio','Open FrameLab','Open the studio. Voice, video and creative team open within Brief. Jobs opens Publish → New videos. Channel opens Publish → Existing videos. Use draftId to reopen an exact saved release in Publish. Only the creator can apply changes in Studio. For direct production requests skip the panel and use production_context.',{topic,tab,draftId:jobKey,templateId:jobKey,...schema},[],false,false,true);
add('production_context','Read creative settings','Read production targets and the selected narrator. Use arguments as temporary overrides. Carry out the user’s creative brief with available ChatGPT tools. No rendering, schedule or upload happens in this call.',{topic,templateId:jobKey,...schema});
add('save_preferences','Save defaults','Replace only the specified reusable settings on explicit request. Per-video metadata stays in the draft.',schema,[],true,true);
add('reset_preferences','Clear defaults','Clear my saved defaults only when explicitly requested. Does not change queued drafts.',{},[],true,true);
add('create_job','Queue a draft','Save a production or YouTube release job for later review when asked. No publication or background process starts. Supply topic or title.',{topic,templateId:jobKey,requestCopy,...schema},[],true);
add('list_jobs','List drafts','List this user’s saved release and production jobs. Returns only metadata and creative briefs, never videos or credentials. Give an id to open just one private draft.',{id:jobKey});
add('update_job','Edit release draft','Replace selected fields of an existing draft by ID. State is draft, ready or paused. Supply the current revision stamp. For requested YouTube suggestions send only id, updated and suggestions, then open show_studio with draftId for creator review. Never approve or upload.',{id:jobKey,updated:jobKey,requestCopy,suggestions,state:{type:'string',enum:['draft','ready','paused']},topic,...schema},['id','updated'],true,true);
add('remove_job','Remove release draft','Delete the selected FrameLab record on explicit request. Does not delete or unschedule anything on YouTube.',{id:jobKey,updated:jobKey},['id','updated'],true,true);
const templateName={type:'string',minLength:1,maxLength:60}
add('list_templates','Project templates','List my saved project templates and current revision. Supply id to also read the exact reusable settings for one template. Use its templateId in show_studio, production_context or create_job.',{id:jobKey})
add('save_template','Save project template','Save reusable settings on explicit request. Supply the revision from list_templates and either a draftId or settings. Only supply id to explicitly replace that template. Excludes video content and approval. Release options require explicit opt-in.',{
 name:templateName,revision:jobKey,id:jobKey,draftId:jobKey,settings:{type:'object',properties:schema,additionalProperties:false},
 releaseOptions:{type:'boolean'},makeDefault:{type:'boolean'}
},['name','revision'],true,true)
add('manage_template','Manage a template','Change a project template only on explicit request using the latest list_templates revision. Does not change saved projects.',{id:jobKey,revision:jobKey,action:{type:'string',enum:['rename','delete','default','unset']},name:templateName},['id','revision','action'],true,true)
add('approve_copy','Approve YouTube wording','Save the creator’s reviewed title and description for this draft only. No upload or scheduling.',{id:jobKey,updated:jobKey,topic,...schema},['id','updated','title','description'],true,true)
tools.at(-1)._meta.ui.visibility=['app']
export function html(source,logic,web,assets={}){
 const webHead=web?`
 <meta name="theme-color" content="#000000">
 <meta name="color-scheme" content="dark">
 <meta name="application-name" content="FrameLab">
 <meta name="apple-mobile-web-app-title" content="FrameLab">
 <meta name="description" content="Turn an idea into a finished video. Direct the visuals, choose the narrator, reuse your production templates and prepare for YouTube.">
 <meta property="og:description" content="Turn an idea into a finished video. Direct the visuals, choose the narrator, reuse your production templates and prepare for YouTube.">
 <meta property="og:site_name" content="FrameLab">
 <meta property="og:title" content="FrameLab · Your AI video studio">
 <meta property="og:image" content="https://studio.framelab.pouyan.ai/icon/framelab-512.png">
 <meta property="og:image:alt" content="FrameLab orange clapperboard">
 <link rel="manifest" href="/site.webmanifest">
 <link rel="icon" type="image/png" href="/favicon.png" sizes="64x64">
 <link rel="icon" type="image/svg+xml" href="/media/slate.svg" sizes="any">
 <link rel="apple-touch-icon" href="/media/slate-touch.png">
 <link rel="preload" as="font" href="/media/manrope.woff2" type="font/woff2" crossorigin>
 <style>@font-face{font-family:Manrope;src:url(/media/manrope.woff2) format("woff2");font-weight:200 800;font-display:swap}</style>`:assets.tabIcon?'<link rel="icon" type="image/png" href="data:image/png;base64,'+assets.tabIcon+'">':'';
 const pluginId=web&&/^plugin_[a-zA-Z0-9_-]{1,120}$/.test(assets.pluginId||'')?assets.pluginId:''
 const substitutions={ '/*PIN*/""':JSON.stringify(web?handoffPins[assets.host]||'':''), '/*PLUGIN*/""':JSON.stringify(pluginId), '<!--WEB_HEAD-->':webHead,'/*LOGIC*/':logic.replace(/^export /gm,''),'/*WEB*/false':String(web),'__ART__':assets.art||'','/*AUDIO*/{}':assets.sounds||'{}','/*CLIENT*/""':JSON.stringify(web?assets.clientId||'':''),'/*HOST*/""':JSON.stringify(assets.host||''),'/*UPLOAD*/':web?assets.upload||'':''};
 return source.replaceAll('__FRAMELAB_VERSION__', VERSION).replace(/<!--WEB_HEAD-->|\/\*LOGIC\*\/|\/\*WEB\*\/false|__ART__|\/\*AUDIO\*\/\{\}|\/\*CLIENT\*\/""|\/\*HOST\*\/""|\/\*PIN\*\/""|\/\*PLUGIN\*\/""|\/\*UPLOAD\*\//g,x=>substitutions[x]);
}
const answer=(structuredContent,text)=>({structuredContent,content:[{type:'text',text}]});
// Separate keys keep existing defaults readable on a rollback. Both storage
// providers implement the same conditional writes without a schema migration.
export const templateKey=owner=>'templates/v1/'+owner
const stale='Templates changed. Reopen Templates and try again.'
const defaultName='My defaults'
async function readTemplates(sql,owner){
 const key=templateKey(owner)
 const raw=(await sql('SELECT preferences FROM studio_defaults WHERE owner = ?',key).first())?.preferences
 const book=raw?JSON.parse(raw):{version:1,revision:'initial',defaultId:'',items:[]}
 if(book.version!==1||!Array.isArray(book.items))throw Error('Refresh FrameLab to read your templates.')
 if(!raw){
   const legacy=(await sql('SELECT preferences FROM studio_defaults WHERE owner = ?',owner).first())?.preferences
   if(legacy){
     book.items.push({id:'defaults',name:defaultName,settings:templateSnapshot(JSON.parse(legacy)),releaseOptions:false})
     book.defaultId='defaults'
   }
 }
 const get=id=>{
   const item=book.items.find(x=>x.id===id)
   if(!item)throw Error('This template is unavailable. Reopen Templates.')
   return item
 }
 const select=id=>id!==undefined?get(id):book.defaultId?get(book.defaultId):null
 const settings=id=>choices(select(id)?.settings)
 const persist=async()=>{
   book.revision=crypto.randomUUID()
   const json=JSON.stringify(book)
   const result=raw
     ?await sql('UPDATE studio_defaults SET preferences=? WHERE owner=? AND preferences=?',json,key,raw).run()
     :await sql('INSERT INTO studio_defaults(owner,preferences) VALUES(?,?) ON CONFLICT(owner) DO NOTHING',key,json).run()
   if(result.meta.changes!==1)throw Error(stale)
   // Retire the old snapshot only after its replacement is durable.
   if(!raw)await sql('DELETE FROM studio_defaults WHERE owner=?',owner).run()
 }
 const summary=t=>{
   const {format,customFormat,framing,fps,resolution,palette,voice,language}=t.settings
   return {id:t.id,name:t.name,releaseOptions:t.releaseOptions,format,customFormat,framing,fps,resolution,palette,voice,language}
 }
 const listing=()=>({revision:book.revision,defaultId:book.defaultId,templates:book.items.map(summary)})
 const put=(id,name,values,releaseOptions)=>{
   if(typeof name!=='string'||!name.trim()||name.trim().length>60||/[\x00-\x1f\x7f]/.test(name))throw Error('Enter a name of up to 60 characters.')
   name=name.trim().normalize('NFC')
   if(book.items.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a different template name.')
   if(!id&&book.items.length>=30)throw Error('Remove a template first. You can keep up to 30.')
   const t=id?get(id):{id:crypto.randomUUID()}
   if(!id)book.items.unshift(t)
   Object.assign(t,{name,settings:templateSnapshot(values,releaseOptions),releaseOptions})
   return t
 }
 return {get,select,settings,book,persist,listing,put}
}
async function templates(name,args,sql,owner){
 const {book,get,settings,persist,listing,put}=await readTemplates(sql,owner)
 if(name==='list_templates'){
   const result=listing()
   if(args.id!==undefined)result.template=get(args.id)
   return answer(result,JSON.stringify(result))
 }
 if(name==='reset_preferences'){
   book.defaultId=''
   book.items=book.items.filter(x=>x.id!=='defaults')
   await persist()
   return answer({preferences:defaults,saved:true},'Defaults cleared. Named templates and drafts are unchanged.')
 }
 if(name==='save_preferences'){
   if(!Object.keys(args).length)throw Error('Choose a setting to save.')
   const save=templateSnapshot(choices(args,settings()))
   book.items=book.items.filter(x=>x.id!=='defaults')
   let label=defaultName
   for(let n=2;book.items.some(t=>t.name.toLowerCase()===label.toLowerCase());n++)label=defaultName+' '+n
   const item=put(null,label,save,false)
   item.id=book.defaultId='defaults'
   await persist()
   return answer({preferences:settings(),saved:true},'Saved defaults. Named templates are unchanged.')
 }
 if(args.revision!==book.revision)throw Error(stale)
 const {id,action}=args
 let selected
 if(name==='save_template'){
   if(args.releaseOptions!==undefined&&typeof args.releaseOptions!=='boolean')throw Error('Check publishing options.')
   if(args.makeDefault!==undefined&&typeof args.makeDefault!=='boolean')throw Error('Check the default option.')
   let values=args.settings
   if(args.draftId!==undefined){
     if(values!==undefined||typeof args.draftId!=='string')throw Error('Choose one source for the template.')
     const row=await sql('SELECT payload FROM release_jobs WHERE owner=? AND id=?',owner,args.draftId).first()
     if(!row)throw Error('Draft unavailable.')
     values=JSON.parse(row.payload).preferences
   }
   if(!values||!Object.keys(values).length||id!==undefined&&(!id||typeof id!=='string'))throw Error('Choose settings or a draft first.')
   selected=put(id,args.name,values,args.releaseOptions===true)
   if(args.makeDefault)book.defaultId=selected.id
 }else{
   const t=get(id)
   if(action==='rename'){
     selected=put(t.id,args.name,t.settings,t.releaseOptions)
     if(t.id==='defaults'){
       t.id=crypto.randomUUID()
       if(book.defaultId==='defaults')book.defaultId=t.id
     }
   }
   else if(action==='default')book.defaultId=t.id
   else if(action==='unset'&&book.defaultId===id)book.defaultId=''
   else if(action==='delete'){
     book.items=book.items.filter(x=>x.id!==id)
     if(book.defaultId===id)book.defaultId=''
   }else throw Error('Choose a valid template action.')
 }
 await persist()
 return answer({...listing(),saved:true,id:selected?.id||id},'Template saved. Existing projects are unchanged.')
}

async function invoke(name,args,db,owner,web){
 const tool=tools.find(t=>t.name===name);
 const internal=web&&['begin','finish','failed','uncertain'].includes(name);
 if(!tool&&!internal)throw Error('Unknown tool');
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Expected an object');
 // Only the authenticated web flow can create a handoff. Subsequent edits
 // replace the payload and drop intent so an old link cannot start a different brief.
 let intent
 if(web&&['create_job','update_job'].includes(name)&&Object.hasOwn(args,'intent')){
  intent=args.intent
  if(typeof intent!=='string'||!/^(build|research|refine|schedule|youtube-(?:both|title|description)|role-(?:[0-9]|1[01]))$/.test(intent))throw Error('Unknown action.')
  args={...args};delete args.intent
 }
 if(tool&&(Object.keys(args).some(k=>!Object.hasOwn(tool.inputSchema.properties,k))||tool.inputSchema.required?.some(k=>!args[k])))throw Error('Check required fields.');
 if(!db||!owner)throw Error('Sign in to FrameLab to access settings and jobs.');
 const sql=(q,...v)=>db.prepare(q).bind(...v);
 if(typeof owner!=='string'||owner.startsWith(templateKey('')))throw Error('Invalid account.')
 if(['save_preferences','reset_preferences','list_templates','save_template','manage_template'].includes(name))
   return templates(name,args,sql,owner)
 if(args.templateId!==undefined&&(args.draftId!==undefined||typeof args.templateId!=='string'||!args.templateId))throw Error('Choose one project or template.')
 const {topic='',tab='brief',state,id,updated,draftId,templateId,requestCopy,suggestions,...patch}=args;
 if(typeof topic!=='string'||topic.length>4000||!['brief','voice','video','agents','jobs','channel'].includes(tab))throw Error('Invalid brief.');
 if(name==='show_studio'&&draftId!==undefined){
  const {structuredContent:{jobs}}=await invoke('list_jobs',{id:draftId},db,owner,web)
  if(jobs.length!==1)throw Error('Draft unavailable in this studio.')
  const job=jobs[0]
  return answer({preferences:job.preferences,topic:job.topic,tab:'jobs',job},'Open Publish to review the saved draft. Nothing has been uploaded.')
 }
 if(name==='list_jobs'){
  if(id!==undefined&&(typeof id!=='string'||!id||id.length>80))throw Error('Choose a draft.')
  const rows=id===undefined
   ?await sql('SELECT id,payload,state,updated,video FROM release_jobs WHERE owner = ? ORDER BY updated DESC LIMIT 50',owner).all()
   :await sql('SELECT id,payload,state,updated,video FROM release_jobs WHERE owner = ? AND id = ?',owner,id).all()
  const jobs=rows.results.map(({payload,...j})=>({...j,...JSON.parse(payload)}));
  return answer({jobs},JSON.stringify(jobs.map(j=>({id:j.id,updated:j.updated,title:j.preferences.title||j.topic||'Untitled brief',state:j.state,video:j.video,releaseAt:j.preferences.releaseAt}))));
 }
 if(name==='approve_copy'||name==='update_job'||name==='remove_job'||internal){
  if(typeof id!=='string'||typeof updated!=='string')throw Error('Choose a job.');
  const row=await sql('SELECT * FROM release_jobs WHERE id = ? AND owner = ? AND updated = ?',id,owner,updated).first();
  if(!row)throw Error('This job changed. Refresh jobs and try again.');
  if(name==='remove_job'){
    if(row.state==='uploading')throw Error('This upload is in progress.');
    const del=await sql('DELETE FROM release_jobs WHERE id = ? AND owner = ? AND updated = ?',id,owner,updated).run();
    if(!del.meta.changes)throw Error('Refresh jobs.');return answer({removed:true},'FrameLab record removed. YouTube is unchanged.');
  }
  const old=JSON.parse(row.payload);
  let target=state||row.state,video=null,data=old;
  if(name==='update_job'||name==='approve_copy'){
   if(!['ready','paused','draft'].includes(row.state)||!['ready','paused','draft'].includes(target))throw Error('This release is locked. Check YouTube Studio.');
   if(suggestions!==undefined&&(name!=='update_job'||intent||Object.keys(args).some(k=>!['id','updated','suggestions'].includes(k))))
    throw Error('Send suggestions separately from other edits.')
   const preferences=choices(patch,old.preferences)
   const copy=reviseCopy(old,preferences,{requestCopy,suggestions,approve:name==='approve_copy'})
   if(target==='ready'&&copy&&copy.status!=='approved'){
    if(state==='ready')throw Error('Approve the title and description first.')
    target='draft'
   }
   data={preferences,topic:args.topic??old.topic,copy,intent};
  }else if(name==='begin'){
   if(row.state!=='ready'||old.copy&&old.copy.status!=='approved')throw Error('Review this job before upload.');target='uploading';
  }else{
   if(row.state!=='uploading')throw Error('Check YouTube Studio for the actual upload state.');
   if(name==='finish'){
    if(!/^[a-zA-Z0-9_-]{11}$/.test(args.video))throw Error('Invalid video ID.');
    video=args.video;target='transferred';
   }else target=name==='failed'?'draft':'verify';
  }
  const stamp=new Date(Math.max(Date.now(),Date.parse(updated)+1)).toISOString();
  const change=await sql('UPDATE release_jobs SET payload=?,state=?,updated=?,video=? WHERE id=? AND owner=? AND updated=?',JSON.stringify(data),target,stamp,video,id,owner,updated).run();
  if(!change.meta.changes)throw Error('Refresh jobs before continuing.');
  return answer({job:{id,updated:stamp,state:target,video,...data}},'FrameLab record '+id+' is '+target+'. Revision '+stamp+(suggestions?' Suggestions saved. Call show_studio with tab jobs and draftId '+id+' for creator review.':''));
 }
 const library=await readTemplates(sql,owner)
 const selected=library.select(templateId)
 const template=selected?{id:selected.id,name:selected.name,releaseOptions:selected.releaseOptions}:null
 const preferences=choices(patch,library.settings(templateId))
 if(name==='create_job'){
  if(intent?.startsWith('role-')&&!JSON.parse(preferences.roles||'[]')[Number(intent.slice(5))])throw Error('Choose a role.')
  if(!intent&&!topic.trim()&&!preferences.title.trim()&&!requestCopy)throw Error('Add a topic or title first.');
  const copy=reviseCopy(null,preferences,{requestCopy})
  const id=crypto.randomUUID(),updated=new Date().toISOString();
  const key=await sql("INSERT INTO release_jobs (id,owner,payload,state,updated) SELECT ?,?,?,'draft',? WHERE (SELECT COUNT(*) FROM release_jobs WHERE owner=?)<50",id,owner,JSON.stringify({topic,preferences,intent,copy}),updated,owner).run();
  if(!key.meta.changes)throw Error('Remove an old record first. The limit is 50 jobs.');
  return answer({job:{id,topic,preferences,updated,state:'draft',copy,intent}},'Saved draft '+id+' at '+updated+'. No upload is scheduled.');
 }
 if(name==='show_studio' && tab==='channel')return answer({preferences,topic,tab,studioUrl:studioOrigin+'/#channel'},'Open Publish → Existing videos at '+studioOrigin+'/#channel to connect your own YouTube account, review and approve edits. No video has changed.');
 if(name==='show_studio')return answer({preferences,topic,tab,template},'FrameLab is ready. You can also describe anything you want to change in chat.');
 const brief=makeBrief(preferences,topic);
 return answer({preferences,topic,brief,template},brief);
}
export async function serve(request,DB,source,logic,assets={}){
 const url=new URL(request.url),web=url.pathname==='/actions';
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
 if(web&&(request.headers.get('origin')!==url.origin||request.headers.get('x-frame-request')!=='1'))return new Response(null,{status:403});
 let input;try{input=await request.json()}catch{return Response.json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}})}
 const {id,method,params={}}=input??{};
 const cacheable=['server/discover','tools/list','resources/list','resources/templates/list','resources/read'].includes(method);
 const result=r=>Response.json({jsonrpc:'2.0',id,result:cacheable?{...r,ttlMs:0,cacheScope:'private'}:r},{headers:{'Cache-Control':'no-store'}});
 const error=(code,message)=>Response.json({jsonrpc:'2.0',id:id??null,error:{code,message}});
 const fail=msg=>result({isError:true,content:[{type:'text',text:msg}]});
 const capabilities={tools:{},resources:{}};
 const serverInfo={name:'framelab',title:'FrameLab',description:'Your AI video studio',version:VERSION,icons,websiteUrl:'https://framelab.pouyan.ai/'};
 if(method==='server/discover')return result({supportedVersions:['2026-07-28'],serverInfo,capabilities});
 if(method==='initialize')return result({protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',serverInfo,capabilities});
 if(typeof method!=='string')return error(-32600,'Invalid request');
 if(method.startsWith('notifications/'))return new Response(null,{status:202});
 if(method==='ping')return result({});
 if(method==='tools/list')return result({tools});
 if(method==='resources/list')return result({resources:[resource]});
 if(method==='resources/templates/list')return result({resourceTemplates:[]});
 if(method==='resources/read'){
  if(![...workbenches,'ui://framelab/workbench-v2-4.html','ui://framelab/workbench-v2-3.html','ui://framelab/workbench-v2-2.html','ui://framelab/workbench-v2-1.html','ui://framelab/workbench-v2.html'].includes(params?.uri))return error(-32002,'Unknown resource');
  return result({contents:[{...resource,uri:params.uri,text:html(source,logic,false,assets),_meta:panelMetadata}]})
 }
 if(method!=='tools/call')return error(-32601,'Method not found');
 try{
   const data=await invoke(params?.name,params?.arguments??{},DB,request.headers.get('oai-authenticated-user-id'),web)
   if(['show_studio','production_context'].includes(params?.name))
     data.structuredContent.release={version:VERSION,resourceUri:assets.resourceUri||uri}
   return result(data)
 }
 catch(err){return fail(/D1_|SQLITE|TypeError|undefined|column|constraint/i.test(err.message)?'Settings service unavailable. Refresh and retry.':err.message)}
}
