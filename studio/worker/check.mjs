import {serve,html} from './server.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Script,runInNewContext} from 'node:vm';
import {briefSections,defaults,namedVoices,choices,makeBrief,schema,presets,term} from './creative.mjs';
const mem=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())mem.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const stmt=mem.prepare(q);return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}}}}};
const read=f=>readFileSync('worker/'+f,'utf8');
const source=read('panel.html'), logic=read('creative.mjs'),assets={tabIcon:read('tab-icon.txt'),art:read('banner.txt'),sounds:read('voices.txt'),upload:read('upload.mjs'),clientId:'example',host:'https://test'};
async function rpc(method,params,owner='owner',web=false){
 const response=await serve(new Request('https://test/'+(web?'actions':'mcp'),{method:'POST',headers:{...owner?{'oai-authenticated-user-id':owner}:{},origin:'https://test','x-frame-request':'1'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),db,source,logic,assets);
 const data=await response.json();assert(!data.error,JSON.stringify(data.error));return data.result;
}
const call=(name,args={},who,web)=>rpc('tools/call',{name,arguments:args},who,web);
const ok=async(...args)=>{const r=await call(...args);assert(!r.isError,r.content[0].text);return r.structuredContent};
const bad=async(...args)=>assert((await call(...args)).isError);
assert((await rpc('server/discover')).capabilities.tools);
const tools=(await rpc('tools/list')).tools;
assert.deepEqual(tools.map(t=>t.name),['show_studio','production_context','save_preferences','reset_preferences','create_job','list_jobs','update_job','remove_job','list_templates','save_template','manage_template','approve_copy']);
assert.deepEqual(tools.at(-1)._meta.ui.visibility,['app']);
for(const t of tools)for(const k of ['readOnlyHint','openWorldHint','destructiveHint'])assert.equal(typeof t.annotations[k],'boolean');
const doc=(await rpc('resources/read',{uri:tools[0]._meta.ui.resourceUri})).contents[0];
assert(!doc.text.includes('googleapis.com'));
assert.equal(doc._meta.ui.domain,'https://studio.framelab.pouyan.ai');
assert.deepEqual(doc._meta.ui.csp,{connectDomains:[],resourceDomains:[]});
assert.deepEqual(doc._meta['openai/widgetCSP'].redirect_domains,[doc._meta.ui.domain]);
for(const t of tools){
  assert.equal(t.annotations.readOnlyHint,['show_studio','production_context','list_jobs','list_templates'].includes(t.name),t.name);
  assert.equal(t.annotations.destructiveHint,['save_preferences','reset_preferences','save_template','manage_template','update_job','remove_job','approve_copy'].includes(t.name),t.name);
  assert.equal(t.annotations.openWorldHint,false,t.name);
}
console.log('Verified widget domain, explicit external destination, and read, overwrite and delete annotations.');
const discovered=(await rpc('server/discover')).serverInfo,initialized=(await rpc('initialize',{})).serverInfo;
assert.deepEqual(discovered,initialized);
assert.equal(discovered.version,JSON.parse(readFileSync('package.json','utf8')).version)
assert(doc.text.includes('class="release-version">v'+discovered.version+'<'))
for(const method of ['production_context','show_studio'])
 assert.deepEqual((await ok(method,{})).release,{version:discovered.version,resourceUri:doc.uri})
assert.deepEqual(discovered.icons.map(i=>i.theme||'any'),['any','light','dark']);
for (const item of [...tools,...(await rpc('resources/list')).resources,doc])assert.deepEqual(item.icons,discovered.icons);
function checkPNG(path,size){
 const data=readFileSync('public'+path);
 assert.equal(data.subarray(1,4).toString(),'PNG');
 assert.equal(data.readUInt32BE(16)+'x'+data.readUInt32BE(20),size);
 assert.equal(data[25],6);
}
for(const icon of discovered.icons){
 const u=new URL(icon.src);
 assert.equal(u.origin,'https://framelab-pj.jahangiri-pouyan.chatgpt.site');
 assert.equal(icon.mimeType,'image/png');
 checkPNG(u.pathname,icon.sizes[0]);
}
for(const image of JSON.parse(readFileSync('public/site.webmanifest','utf8')).icons){
 if(image.type==='image/png')checkPNG(image.src,image.sizes)
}
assert(doc.text.includes('data:image/png;base64,'+assets.tabIcon));
assert(readFileSync('public/favicon.png').equals(Buffer.from(assets.tabIcon,'base64')));
console.log('Verified FrameLab icons on discovery, initialization, tools, panel, web manifest and browser tabs.');
for(const content of [doc.text,html(source,logic,true,assets)]){
 new Script(content.split('<script>')[1].split('</script>')[0]);assert(content.includes('function makeBrief'));assert(!/Pouyan|Rarefied|RGD-Part|__ART__/.test(content));assert(content.length>240000)
}
const page=html(source,logic,true,assets);
assert(page.includes('href="/media/slate.svg"') && page.includes('/media/manrope.woff2'));
assert(!doc.text.includes('href="/media/') && !page.includes('<!--WEB_HEAD-->'));
assert(readFileSync('public/media/slate.svg').equals(readFileSync('public/favicon.svg')));
for(const output of [doc.text,page]){
 assert(!output.includes('<select') && output.includes('role="combobox"') && output.includes('role="listbox"'));
 assert(output.includes('aria-activedescendant') && output.includes('aria-selected'));
}
// Every choice must round-trip through the same settings schema as the chat tool.
let total=0;
for(const [k,values] of Object.entries(presets)){
 if(k==='voice')assert(source.includes('data-voice='))
 else if(k==='mode'||k==='cadence')assert(source.includes("segments('pick-"+k+"'"),k+' choices missing in studio')
 else assert(source.includes("fld('"+k+"'"),k+' missing in studio');
 for(const value of values){
  assert(term(k,value).trim());
  assert.equal(choices({[k]:value})[k],value); total++;
 }
}
console.log('Checked the shared icon and',total,'options across',Object.keys(presets).length,'menus.');
const sample=JSON.parse(assets.sounds);for(const name in namedVoices)assert(Buffer.from(sample[name],'base64').length>28000);
assert.equal((await ok('show_studio',{tab:'voice'})).tab,'voice');
assert((await ok('save_preferences',{format:'short',scope:'opening',voice:'mira',title:'private title'})).saved);
assert.equal((await ok('show_studio')).preferences.title,'');
assert.equal((await ok('show_studio',{},'other')).preferences.format,'explainer');
assert((await ok('production_context')).brief.includes(namedVoices.mira.id));
assert((await ok('production_context')).brief.includes('9:16'));
await bad('save_preferences',{voice:'invalid'});await bad('save_preferences',{topic:'store'});await bad('save_preferences',{style:'custom'},null);
// Website handoffs are private and expire on the first revision.
await bad('create_job',{topic:'Video',intent:'build'})
await bad('create_job',{topic:'Video',intent:'invalid'},'owner',true)
const linked=(await ok('create_job',{topic:'Video',intent:'build',voice:'kai'},'owner',true)).job
assert.deepEqual((await ok('list_jobs',{id:linked.id},'other')).jobs,[])
const one=async()=>(await ok('list_jobs',{id:linked.id})).jobs[0]
assert.equal((await one()).intent,'build')
assert.equal((await one()).preferences.voice,'kai')
const revision=(await ok('update_job',{id:linked.id,updated:linked.updated,topic:'New video'})).job
assert.equal((await one()).intent,undefined)
await ok('remove_job',{id:revision.id,updated:revision.updated})
assert.equal(await one(),undefined)
await bad('save_preferences',{rate:1.555});await bad('save_preferences',{roles:'{}'});await bad('create_job');
await ok('reset_preferences');assert.equal((await ok('production_context')).preferences.voice,'natural');
const j=(await ok('create_job',{topic:'How to see sound',title:'Waves'})).job;
const ref=x=>({id:x.id,updated:x.updated});assert.equal((await ok('list_jobs',{},'other')).jobs.length,0);
await bad('update_job',{...ref(j),state:'ready'},'other');await bad('begin',ref(j),'owner',true);
const paused=(await ok('update_job',{...ref(j),state:'paused'})).job;
await bad('remove_job',ref(j));await bad('update_job',{...ref(j),state:'ready'});
const ready=(await ok('update_job',{...ref(paused),state:'ready'})).job;
await bad('begin',ref(ready));const transfer=(await ok('begin',ref(ready),'owner',true)).job;
await bad('remove_job',ref(transfer));await bad('begin',ref(ready),'owner',true);
let recorded=(await ok('finish',{...ref(transfer),video:'abcdefghijk'},'owner',true)).job;
assert.equal(recorded.state,'transferred');await bad('update_job',{...ref(recorded),state:'ready'});
await ok('remove_job',ref(recorded));assert.equal((await ok('list_jobs')).jobs.length,0);
const meta=runInNewContext(assets.upload+';metadata',{TextEncoder,clientID:''});
{

const requested=(await ok('create_job',{topic:'Night rain',intent:'build',requestCopy:'plan',titleStyle:'Custom',titleGuide:'A question',descriptionStyle:'Educational'},'owner',true)).job
assert.equal(requested.copy.status,'plan')
const pendingCopy=(await ok('update_job',{...ref(requested),requestCopy:'both'})).job
const titles=['Where does the light go?','Light in rain','A city reflected']
const proposal={...ref(pendingCopy),suggestions:{titles,description:'A night walk.'}}
await bad('update_job',proposal,'other')
await bad('update_job',{...proposal,state:'ready'})
await bad('update_job',{...proposal,suggestions:{...proposal.suggestions,titles:['A','A','B']}})
await bad('update_job',{...proposal,suggestions:{...proposal.suggestions,description:'é'.repeat(2501)}})
const delivered=(await ok('update_job',proposal)).job
assert.equal(delivered.copy.status,'review')
assert.equal(delivered.preferences.title,titles[0])
assert.equal(delivered.preferences.titleGuide,'A question')
assert(!delivered.intent)
await bad('update_job',proposal)
await bad('update_job',{...ref(delivered),state:'ready'})
await bad('show_studio',{draftId:delivered.id},'other')
assert.equal((await ok('show_studio',{draftId:delivered.id})).job.updated,delivered.updated)
const approved=(await ok('approve_copy',{...ref(delivered),title:titles[1],description:'Edited.'})).job
const marked=(await ok('update_job',{...ref(approved),state:'ready'})).job
assert.equal(marked.copy.status,'approved')
const revised=(await ok('update_job',{...ref(marked),description:'Changed after review'})).job
assert.equal(revised.copy.status,'review')
assert.equal(revised.state,'draft')
await bad('begin',ref(revised),'owner',true)
const rewrite=(await ok('update_job',{...ref(revised),requestCopy:'description'})).job
await bad('update_job',{...ref(rewrite),suggestions:{titles}})
const rewriteResult=(await ok('update_job',{...ref(rewrite),suggestions:{description:'New wording.'}})).job
assert.equal(rewriteResult.preferences.title,titles[1])
assert.equal(rewriteResult.copy.previous.description,'Changed after review')
const own=(await ok('update_job',{...ref(rewriteResult),titleStyle:'Write my own'})).job
await bad('update_job',{...ref(own),requestCopy:'both'})
const waiting=(await ok('update_job',{...ref(own),requestCopy:'description'})).job
const cancelled=(await ok('update_job',{...ref(waiting),requestCopy:'cancel'})).job
await bad('update_job',{...ref(waiting),suggestions:{description:'Stale.'}})
await ok('remove_job',ref(cancelled))
console.log('Passed YouTube writing, revision isolation, manual text, approval and regeneration.')

}
const s={...defaults,title:'Film',disclose:'Yes',kids:'No',visibility:'scheduled',releaseAt:'2031-09-10T14:00:00.000Z'};
assert.throws(()=>meta({...s,kids:'Choose before upload'}));assert.throws(()=>meta({...s,releaseAt:'2010-01-01T00:00:00Z'}));assert.equal(meta(s).status.publishAt,s.releaseAt);assert.equal(meta(s).status.privacyStatus,'private');assert.equal(meta({...s,visibility:'unlisted'}).status.publishAt,undefined);
assert.equal((await serve(new Request('https://test/actions',{method:'POST'}),db)).status,403);
let brief=makeBrief(choices({voice:'reed',roles:JSON.stringify([{active:true,name:'My role',task:'narrative'}]),mode:'Pick roles',direction:'original',resolution:'2160p'}),'Prototype');
for(const t of ['My role','2160p','original',namedVoices.reed.id])assert(brief.includes(t));
console.log('Verified resources, '+Object.keys(schema).length+' settings, '+tools.length+' tools, user isolation, job locks, YouTube metadata and voice selection.');
// Publisher config and viewer consent use separate flows. Never load a client ID from a visitor.
const testChannel={id:'abc',title:'Example',handle:'@example'}
const channelDesk={status:()=>({active:testChannel,connected:true})}
const uploadHtml=(clientID,signedIn,extra={})=>runInNewContext(assets.upload+';uploadView()',{
 window:{},channelDesk,clientID,current:null,esc:v=>v,$:s=>s==='#login'?{hidden:signedIn}:null,...extra
});
const fake='0123456789-example.apps.googleusercontent.com';
const readyDraft={current:{state:'ready'}}
assert.equal(uploadHtml(fake,false,readyDraft),'')
assert.equal(uploadHtml(fake,true),'')
for(const state of ['draft','paused','transferred','uncertain','uploading'])assert.equal(uploadHtml(fake,true,{current:{state}}),'')
assert.match(uploadHtml('',true,readyDraft),/upload manually/)
assert.doesNotMatch(uploadHtml('',true,readyDraft),/testID|client ID|id="connect"/)
assert.match(uploadHtml(fake,true,readyDraft),/Allow uploads to @example/)
assert.doesNotMatch(uploadHtml(fake,true,readyDraft),/Connect YouTube|studio\.youtube\.com/)
let requested,details,connectedMessage;
const google={accounts:{oauth2:{initTokenClient:options=>{details=options;return {requestAccessToken:r=>{requested=r}}},hasGrantedAllScopes:()=>true}}};
let identities=[testChannel]
const isolated={channelDesk,clientID:fake,window:{google},google,$:()=>({hidden:true}),esc:s=>s,current:null,render:()=>{},note:m=>connectedMessage=m,
 fetch:async(url,opts)=>{assert(url.endsWith('channels?part=snippet&mine=true'));assert.equal(opts.headers.Authorization,'Bearer test-only');return {ok:true,json:async()=>({items:identities})}}};
const sampleApi=runInNewContext(assets.upload+';({googleLogin,uploadView})',isolated);
sampleApi.googleLogin();assert.equal(requested.prompt,'select_account');assert.equal(details.client_id,fake);
assert.equal(details.scope.split(' ').length,2);
assert(details.scope.endsWith('/youtube.readonly')&&details.scope.includes('/youtube.upload '));
await details.callback({error:'access_denied'});assert.match(connectedMessage,/not granted/);
for(identities of [[{id:'different'}],[testChannel,{id:'second'}],[]]){
 await details.callback({access_token:'test-only',expires_in:3600})
 assert.match(connectedMessage,/Select only Example/)
 isolated.current={state:'ready'}
 assert.doesNotMatch(sampleApi.uploadView(),/Review upload/)
}
identities=[testChannel]
isolated.current=null
await details.callback({access_token:'test-only',expires_in:3600});assert.match(connectedMessage,/granted for Example/);
assert.doesNotMatch(sampleApi.uploadView(),/Review upload/);isolated.current={state:'ready'};assert.match(sampleApi.uploadView(),/Review upload/);
assert.match(doc.text,/Upload a new video in FrameLab/);assert.doesNotMatch(doc.text,/initTokenClient/);
console.log('Passed simulated Google selection, declined access, channel identity, and ready-job checks. No live uploads.');
const channelPage=html(source,logic,true,{...assets,upload:assets.upload+'\n;'+read('channel.mjs')});
new Script(channelPage.split('<script>')[1].split('</script>')[0]);
assert.match(channelPage,/youtube\.force-ssl/);
assert.doesNotMatch(doc.text,/youtube\.force-ssl/);
assert.equal((await ok('show_studio',{tab:'channel'})).studioUrl,'https://studio.framelab.pouyan.ai/#channel');
await import('./channel-check.mjs');

// Brief resolution stays local until the user explicitly requests a handoff.
const {briefConflicts,resolveBriefConflict}=await import('./creative.mjs');
const fixed=choices({length:'fiveMin',audience:'Researchers'});
const requestText='Explain orbital drag in French for 45 seconds.';
const problems=briefConflicts(fixed,requestText);
assert.deepEqual(problems.map(x=>x.k),['length','language']);
const shorter=resolveBriefConflict(fixed,requestText,problems[0],true);
assert.equal(shorter.preferences.duration,'45 seconds');
assert.equal(shorter.preferences.length,'custom');
assert.equal(shorter.preferences.audience,'Researchers');
const english=resolveBriefConflict(shorter.preferences,shorter.topic,problems[1],false);
assert.equal(english.topic,'Explain orbital drag in English for 45 seconds.');
assert.equal(briefConflicts(english.preferences,english.topic).length,0);
assert.match(makeBrief(fixed,requestText),/^Pause production/);
assert.doesNotMatch(makeBrief(fixed,requestText),/Produce and inspect/);
assert.match(makeBrief(choices({scope:'custom',customScope:'Printable checklist'}),'Orbital drag'),/Printable checklist/);
assert.equal(briefConflicts(fixed,'A 45-second opening, followed by the main story.').length,0);
assert.equal(briefConflicts(fixed,'An interview in English.')[0].k,'format');
assert.equal(briefConflicts(fixed,'Render at 24 fps.')[0].k,'fps');
assert.equal(briefConflicts(fixed,'Export at 4K.')[0].k,'resolution');
assert.deepEqual(briefConflicts(fixed,'Create a 45-second documentary.').map(x=>x.k),['length','format']);
assert.equal(briefConflicts(choices({length:'brief'}),'Create a 7-minute explainer.').length,0);
assert.equal(briefConflicts(choices({length:'brief'}),'Use a 6-second intro and 15-second ending.').length,0);
await ok('save_preferences',{direction:'This project only',language:'Japanese'},'brief-test');
const cleanDefaults=await ok('show_studio',{},'brief-test');
assert.equal(cleanDefaults.preferences.direction,'');
assert.equal(cleanDefaults.preferences.language,'Japanese');
const prior=await ok('create_job',{direction:'Retain my original direction',topic:'Draft'},'brief-test');
assert.equal(prior.job.preferences.direction,'Retain my original direction');
assert.equal((await ok('show_studio',{topic:'b'.repeat(4000)},'brief-test')).topic.length,4000);
await bad('show_studio',{topic:'b'.repeat(4001)},'brief-test');
assert.equal((await rpc('resources/read',{uri:'ui://framelab/workbench-v2.html'})).contents[0].uri,'ui://framelab/workbench-v2.html');
console.log('Passed Brief conflict resolution, missing directions, defaults, compatibility and project isolation.');

const bilingual=choices({language:'English and Persian',palette:'Indigo and gold',typography:'Book serif',music:'Ambient sounds only'})
assert.equal(briefConflicts(bilingual,'Narrate in Farsi.').length,0)
assert.equal(briefConflicts(bilingual,'Narrate in French.')[0].k,'language')
const directed=makeBrief(bilingual,'A night walk')
for(const term of ['English and Persian','Indigo and gold','Book serif','Ambient sounds only']){
 assert.equal(directed.split(term).length,2)
}
const grouped=briefSections(choices({voice:'mira',format:'short'}),'A drop of rain')
assert.deepEqual(grouped.map(r=>r.key),['idea','output','video','voice','audio','youtube'])
assert.match(grouped[2].value,/9:16/)
assert.match(grouped[3].value,/Mira/)
assert.deepEqual(briefSections(choices({scope:'concept'}),'Sketch').map(r=>r.key),['idea','output'])
assert.match(brief,/## Idea\nPrototype\noriginal\n\n## Output/)
assert.match(brief,/Do not upload or publish\./)
for(const path of ['v2-1','v2-2','v2-3','v2-4'])assert.equal((await rpc('resources/read',{uri:'ui://framelab/workbench-'+path+'.html'})).contents[0].text,doc.text)
// A legacy default is a single reusable template until the owner first writes.
{
 const who='series-owner'
 const op=(name,args={})=>ok(name,args,who)
 mem.prepare('INSERT INTO studio_defaults(owner,preferences) VALUES(?,?)').run(who,JSON.stringify({voice:'ellis',direction:'old topic'}))
 const legacy=await op('list_templates')
 assert.equal(legacy.templates.length,1)
 assert.equal((await op('show_studio')).preferences.voice,'ellis')
 const setup={format:'lecture',voice:'mira',fps:'24',framing:'16:9',palette:'Custom — #111111 70%, #FFFFFF 30%',tone:'Calm',accent:'Canadian',rate:1.15,descriptionStyle:'Educational',titleStyle:'Custom',titleGuide:'Short questions',cadence:'Weekly',zone:'America/Vancouver',when:'Friday · 10:00',roles:JSON.stringify([{name:'Lead',task:'Check references',active:true}]),mode:'Pick roles'}
 const sensitive={title:'Unique title',description:'Only here',direction:'Secret',channel:'Not transferred',releaseAt:'2032-05-05',disclose:'Yes',kids:'Yes',visibility:'public',notify:'Yes',tags:'series',playlist:'Course',releaseNote:'One-time note'}
 const first=await op('save_template',{revision:legacy.revision,name:'Course',settings:{...setup,...sensitive},makeDefault:true})
 const read=await op('list_templates',{id:first.id})
 for(const [k,v] of Object.entries(setup))assert.equal(read.template.settings[k],v,k)
 for(const k of Object.keys(sensitive))assert(!Object.hasOwn(read.template.settings,k))
 assert.equal((await op('production_context')).preferences.voice,'mira')
 assert.equal((await op('show_studio',{templateId:'defaults'})).preferences.voice,'ellis')
 assert.equal((await op('production_context',{templateId:first.id,voice:'reed'})).preferences.voice,'reed')
 assert.equal((await op('production_context',{templateId:first.id})).preferences.voice,'mira')
 for(const k of ['list_templates','show_studio','create_job','production_context'])
   await bad(k,k==='list_templates'?{id:first.id}:k==='create_job'?{topic:'New',templateId:first.id}:{templateId:first.id},'different')
 await bad('manage_template',{revision:legacy.revision,id:first.id,action:'delete'},who)
 await bad('save_template',{revision:first.revision,name:' course ',settings:setup},who)
 const saved=(await op('create_job',{templateId:first.id,topic:'Episode two',...sensitive})).job
 const second=await op('save_template',{name:'Edition',revision:first.revision,draftId:saved.id,releaseOptions:true})
 const b=(await op('show_studio',{templateId:second.id})).preferences
 for(const k of ['visibility','playlist','tags','notify'])assert.equal(b[k],sensitive[k])
 for(const k of ['title','description','direction','channel','releaseAt','disclose','kids','releaseNote'])assert.equal(b[k],defaults[k])
 assert.equal((await op('list_jobs')).jobs.length,1)
 const updated=await op('save_template',{revision:second.revision,id:first.id,name:'Course',settings:{voice:'iris',cadence:'Once',when:'2030-01-02'}})
 const fresh=await op('show_studio')
 assert.equal(fresh.preferences.voice,'iris')
 assert.equal(fresh.preferences.cadence,'Manual')
 assert.equal(fresh.preferences.when,'')
 const previous=(await op('list_jobs',{id:saved.id})).jobs[0]
 assert.equal(previous.preferences.voice,'mira')
 assert.equal(previous.topic,'Episode two')
 assert.equal(previous.state,'draft')
 await op('manage_template',{id:first.id,revision:updated.revision,action:'delete'})
 assert.equal((await op('show_studio')).preferences.voice,'natural')
 assert.equal((await op('list_templates')).templates.length,2)
 assert.equal((await op('list_jobs')).jobs.length,1)
 console.log('Passed template isolation, legacy defaults, explicit release options, stale updates, fresh approvals and independent projects.')
}
