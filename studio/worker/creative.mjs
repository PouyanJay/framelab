export const presets={
 format:['explainer','lecture','short','documentary','tutorial','interview','trailer','custom'],
 style:['custom','threeD','bespoke','series','cinematic','animation','minimal','screen','mixed'],
 length:['auto','thirtySec','fortyFiveSec','short','fiveMin','tenMin','brief','medium','hour','deep','custom'],
 scope:['film','opening','concept','script','storyboard','package','revision','custom'],
 voice:['match','natural','silent','custom'],
 framing:['Auto','16:9','9:16','1:1','4:5','2.39:1','Custom'],
 resolution:['720p','1080p','1440p','2160p','4320p','Custom'],
 fps:['23.976','24','25','29.97','30','50','59.94','60','120','Custom'],
 codec:['Auto','H.264','HEVC','AV1','ProRes','VP9','Custom'],
 quality:['Draft','Balanced','Highest','Custom'],
 captions:['Timed SRT','WebVTT','On screen','On screen + SRT','None','Custom'],
 sampleRate:['44.1 kHz','48 kHz','96 kHz'],mix:['Mono','Stereo','5.1'],
 colors:['Auto','Rec.709','Display P3','HDR10','Custom'],
 mode:['Creative lead','Pick roles','Custom team'],
 cadence:['Manual','Once','Daily','Weekdays','Weekly','Monthly','Custom'],
 titleStyle:['Choose for me','Curiosity-driven','Search optimized','Bold and provocative','Cinematic','Educational','Minimal','Custom','Write my own'],
 descriptionStyle:['Choose for me','Search optimized','Storytelling','Educational','Professional','Chapters and resources','Minimal','Custom','Write my own'],
 visibility:['private','unlisted','public','scheduled'],
 kids:['Choose before upload','Yes','No'],disclose:['Choose before upload','Yes','No'],
 category:['27 Education','28 Science & Technology','22 People & Blogs','24 Entertainment','26 Howto & Style','1 Film & Animation','20 Gaming','10 Music','17 Sports','19 Travel & Events','23 Comedy','2 Autos & Vehicles','15 Pets & Animals','25 News & Politics','29 Nonprofits & Activism'],
 notify:['No','Yes']
};
export const labels={thirtySec:'30 seconds',fortyFiveSec:'45 seconds',fiveMin:'5 minutes',tenMin:'10 minutes',threeD:'3D animation',bespoke:'Custom',explainer:'Explainer',lecture:'Lecture',short:'Short',film:'Full video',opening:'Opening preview',concept:'Concept only',script:'Script',storyboard:'Storyboard',package:'YouTube packaging',revision:'Revise existing video',custom:'Custom',series:'Science series',cinematic:'Cinematic',animation:'Animation',minimal:'Minimal',screen:'Screen recording',mixed:'Mixed media',auto:'Let the story decide',brief:'5–10 minutes',medium:'15–30 minutes',hour:'About one hour',deep:'About two hours',match:'Match previous narrator',natural:'Choose for me',silent:'No narration',private:'Private',public:'Public',unlisted:'Unlisted',scheduled:'Schedule public release'};
export const ranges={rate:[0.6,1.6,.05,1],pitch:[-6,6,.5,0],gain:[-18,6,1,0],pause:[0,2,.05,.35],emotion:[0,100,1,50],loudness:[-30,-10,1,-16],audioRate:[64,512,16,192],bitrate:[0,300,1,0],passes:[0,5,1,1],retries:[0,5,1,2]};
export const texts={titleGuide:600,descriptionGuide:600,customScope:220,direction:1400,customFormat:100,duration:64,audience:240,language:60,voiceNote:1000,pronounce:600,accent:120,customVoice:180,tone:120,renderNote:1000,palette:180,typography:160,music:240,styleNote:800,deliver:450,teamNote:1200,roles:6000,zone:80,when:100,channel:130,title:100,description:5000,tags:400,releaseAt:40,playlist:130,releaseNote:600};
export const namedVoices={"ellis":{"name":"Ellis","id":"voice_vc_e73ffe29789c_1991c593580b4498bd48c787eb8fb68c","tag":"Understated"},"mira":{"name":"Mira","id":"voice_vc_e73ffe29789c_e16ed06f9f774feaa7985205e650d0d6","tag":"Clear"},"reed":{"name":"Reed","id":"voice_vc_e73ffe29789c_106ea2dfe16240f69327b650461479ff","tag":"Energetic"},"iris":{"name":"Iris","id":"voice_vc_e73ffe29789c_a0bef9d1e30c43f694f45af398591da5","tag":"Observant"},"miles":{"name":"Miles","id":"voice_vc_e73ffe29789c_e567eec187a04550bcf0e12570531898","tag":"Grounded"},"nika":{"name":"Nika","id":"voice_vc_e73ffe29789c_5754fcb667d24ef883ee41e10a227d30","tag":"Playful"},"theo":{"name":"Theo","id":"voice_vc_e73ffe29789c_9e73c94278f9462bb86a6d1a5495c5c9","tag":"Precise"},"luna":{"name":"Luna","id":"voice_vc_e73ffe29789c_6bcdf314144542578ff5e6fd8b219369","tag":"Soothing"},"kai":{"name":"Kai","id":"voice_vc_e73ffe29789c_0bfc58975c1045b89ed6b5ac0b1298fb","tag":"Warm"}};
export const addVoices=()=>{for(const [k,v]of Object.entries(namedVoices)){presets.voice.push(k);labels[k]=v.name}};
addVoices();
export const schema=Object.fromEntries([...Object.entries(presets).map(([k,v])=>[k,{type:'string',enum:v}]),...Object.entries(texts).map(([k,n])=>[k,{type:'string',maxLength:n}]),...Object.entries(ranges).map(([k,[a,b]])=>[k,{type:'number',minimum:a,maximum:b}])]);
export const defaults={...Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.enum?.[0]??ranges[k]?.[3]??''])),resolution:'1080p',fps:'60',quality:'Highest',mix:'Stereo',sampleRate:'48 kHz',language:'English',voice:'natural',zone:'UTC'};
export const keys=Object.keys(schema);
export function choices(input={},base=defaults){
 const out={...defaults,...base};
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Expected settings');
 for(const [k,v]of Object.entries(input)){
   if(!Object.hasOwn(schema,k))throw Error('Unknown field '+k);
   const s=schema[k];if(typeof v!==s.type||s.enum&&!s.enum.includes(v)||s.maxLength&&v.length>s.maxLength||s.type==='number'&&(!Number.isFinite(v)||v<s.minimum||v>s.maximum||Math.abs((v-s.minimum)/ranges[k][2]-Math.round((v-s.minimum)/ranges[k][2]))>0.001))throw Error('Check '+k);
   out[k]=v;
 }

 if(out.roles){let rs;try{rs=JSON.parse(out.roles)}catch{}if(!Array.isArray(rs)||rs.length>12||rs.some(x=>!x||typeof x.name!=='string'||!x.name.trim()||typeof x.task!=='string'||typeof x.active!=='boolean'))throw Error('Check team roles')}
 return out;
}
export function term(k,v){if(k==='style'&&v==='custom')return 'Adapt to subject';if(k==='length'&&v==='short')return 'Under 60 seconds';return labels[v]||v[0]?.toUpperCase()+v.slice(1)}
export const roleSamples=[['Researcher','Find credible sources and test the key claims.'],['Writer','Make the opening earn attention and simplify difficult ideas.'],['Visual director','Design original demonstrations and check legibility.'],['Sound editor','Check pronunciation, mix and timing.'],['Reviewer','Check the actual cut, calculations and captions.'],['Channel editor','Prepare honest YouTube metadata and release notes.']];
export const copyFields=['title','description','titleStyle','descriptionStyle','titleGuide','descriptionGuide']
export const jobFields=[...copyFields,'channel','tags','playlist','releaseAt','releaseNote','when','kids','disclose','visibility','notify'];
// This explicit list is shared by Studio and the server. A new job field must
// be reviewed before it can cross into a reusable project template.
export const repeatableKeys=[
 'format','customFormat','scope','customScope','length','duration','language','audience','deliver',
 'style','styleNote','palette','typography','framing','resolution','fps','codec','quality','colors',
 'captions','bitrate','renderNote','voice','customVoice','voiceNote','accent','tone','pronounce',
 'rate','pitch','gain','pause','emotion','music','sampleRate','mix','loudness','audioRate',
 'mode','roles','teamNote','passes','retries','cadence','zone','titleStyle','descriptionStyle',
 'titleGuide','descriptionGuide','category'
]
export function templateSnapshot(input,releaseOptions=false){
 const src=choices(input)
 const out=Object.fromEntries(repeatableKeys.map(key=>[key,src[key]]))
 if(['Once','Manual'].includes(src.cadence))out.cadence='Manual'
 else out.when=src.when
 if(releaseOptions){
   for(const k of ['tags','playlist','notify','visibility'])out[k]=src[k]
 }
 return out
}

export function compact(p){return Object.fromEntries(Object.entries(p).filter(([k,v])=>!jobFields.includes(k)&&k!=='direction'&&v!==''))}
// Compare only single, explicit instructions. Leave ambiguous creative intent to the conversation.
export function briefConflicts(p,topic=''){
 const items=[]
 function add(k,label,re,resolve,setting){
  const hits=[...topic.matchAll(re)].filter(m=>!/(?:\b(?:not|no|avoid|without|instead of|rather than)\s+(?:an? )?)$/i.test(topic.slice(0,m.index)))
  if(hits.length!==1||!setting)return
  const match=hits[0],word=match[1],value=resolve(word,match)
  if(!value)return
  items.push({k,label,word,setting,at:match.index+match[0].lastIndexOf(word),value})
 }
 const labelsForLength={thirtySec:'30 seconds',fortyFiveSec:'45 seconds',fiveMin:'5 minutes',tenMin:'10 minutes',short:'under 60 seconds',brief:'5–10 minutes',medium:'15–30 minutes',hour:'about one hour',deep:'about two hours',custom:p.duration?.trim()}
 const interval={thirtySec:[30,30],fortyFiveSec:[45,45],fiveMin:[300,300],tenMin:[600,600],short:[0,59.999],brief:[300,600],medium:[900,1800],hour:[3300,3900],deep:[6600,7800]}
 const duration=/\b(\d+(?:\.\d+)?)\s*[-‐‑]?\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i
 const seconds=m=>Number(m[1])*({s:1,m:60,h:3600})[m[2][0].toLowerCase()]
 const current=p.duration?.trim().match(duration)
 const span=interval[p.length]||(current&&current[0]===p.duration.trim()?[seconds(current),seconds(current)]:null)
 if(span)add('length','length',/\b((?:\d+(?:\.\d+)?)\s*[-‐‑]?\s*(?:seconds?|secs?|s|minutes?|mins?|hours?|hrs?))\b/gi,(word,m)=>{
  if(/(?:[0-9]\s*[-–—]\s*|[0-9]\s+to\s*)$/i.test(topic.slice(0,m.index)))return
  if(/\b(?:opening|intro|outro|scene|pause|clip|at|first|last|every|per|from|between|after|before|under|over|within|up to|at least|no longer than)\s*$/i.test(topic.slice(0,m.index))||/^(?:\s*(?:intro|opening|scene|outro|pause|clip|each|per|of footage|later)\b)/i.test(topic.slice(m.index+m[0].length)))return
  const n=seconds(word.match(duration))
  if(n>0&&(n<span[0]||n>span[1]))return {length:'custom',duration:word.replace(/[-‐‑]/,' ')}
 },labelsForLength[p.length])
 const normalized=x=>x.toLowerCase().trim()
 add('format','format',/\b(?:a |an |make |create |format\s*[:=]\s*|produce |as |turn .{0,40} into (?:an? )?)(?:\d+[- ‐‑](?:second|minute|hour)s? )?((?:youtube )?short|explainer|lecture|documentary|tutorial|interview|trailer)\b/gi,
  word=>{const format=normalized(word).replace(/^youtube /,'');return format!==p.format?{format}:null},p.format==='custom'?p.customFormat:term('format',p.format))
 add('language','language',/\b(?:in |language\s*[:=]\s*|speak |narrate in |use )((?:English|Mandarin|Chinese|Spanish|French|German|Italian|Japanese|Portuguese|Korean|Persian|Farsi|Arabic|Hindi|Dutch|Russian|Turkish|Swedish|Bengali|Urdu|Punjabi|Vietnamese|Polish))\b(?!\s+(?:subtitles|captions|history|words|literature|translation|titles|and|or|accents?)\b)/gi,
  w=>{
   const language=x=>normalized(x).replace('farsi','persian').split(' (')[0]
   const matches=p.language.split(/\s*(?:,|\/|&|\+|\band\b)\s*/i).some(lang=>language(lang)===language(w))
   return matches?null:{language:w[0].toUpperCase()+w.slice(1).toLowerCase()}
  },p.language)
 add('audience','audience',/\bfor (?:an audience of )?(curious beginners|beginners|advanced learners|experts|researchers|professionals|high school students|university students|children|general audiences?)\b/gi,
  w=>!normalized(p.audience).includes(normalized(w))?{audience:w[0].toUpperCase()+w.slice(1)}:null,p.audience)
 add('style','visual style',/\b(3d animation|screen recording|mixed media|cinematic|minimal)\b/gi,w=>{
   const style=({'3d animation':'threeD','screen recording':'screen','mixed media':'mixed'})[normalized(w)]||normalized(w)
   return style!==p.style?{style,styleNote:''}:null
 },['custom','bespoke'].includes(p.style)?'':term('style',p.style))
 add('fps','frame rate',/\b(23\.976\s*fps|24\s*fps|25\s*fps|29\.97\s*fps|30\s*fps|50\s*fps|59\.94\s*fps|60\s*fps|120\s*fps)\b/gi,w=>parseFloat(w)!==Number(p.fps)?{fps:String(parseFloat(w))}:null,p.fps==='Custom'?'':p.fps+' fps')
 add('resolution','resolution',/\b(720p|1080p|1440p|2160p|4320p|4k|8k)\b/gi,w=>{
   const resolution=({'4k':'2160p','8k':'4320p'})[normalized(w)]||normalized(w)
   return resolution!==p.resolution?{resolution}:null
 },p.resolution==='Custom'?'':p.resolution)
 add('scope','deliverable',/\b(script only|storyboard only|concept only|full video)\b/gi,w=>{
   const scope=({'script only':'script','storyboard only':'storyboard','concept only':'concept','full video':'film'})[normalized(w)]
   return p.scope!==scope?{scope}:null
 },p.scope==='custom'?p.customScope:term('scope',p.scope))
 return items
}
export function resolveBriefConflict(p,topic,x,useWords){
 if(topic.slice(x.at,x.at+x.word.length)!==x.word)throw Error('The prompt changed. Review the choices again.')
 if(useWords)return {preferences:choices(x.value,p),topic}
 let replacement=x.setting
 if(x.k==='format'&&x.word[0]===x.word[0].toLowerCase())replacement=replacement.toLowerCase()
 const result=topic.slice(0,x.at)+replacement+topic.slice(x.at+x.word.length)
 if(result.length>4000)throw Error('Shorten the prompt first.')
 return {preferences:p,topic:result}
}

// Preview and handoff share these rows. Only the production text needs service voice IDs.
export function wantsCopy(p){
 return ['film','package'].includes(p.scope)||p.deliver?.includes('YouTube description')||
   ['title','description'].some(k=>p[k+'Style']&&p[k+'Style']!=='Choose for me')
}
export function copyDirection(p,k){
 const style=p[k+'Style']||'Choose for me'
 if(style==='Custom')return 'Custom — '+(p[k+'Guide']||'').trim()
 if(style==='Write my own')return 'Keep my wording — '+(p[k]||'')
 return style
}
export function copyIssue(p){
 for(const k of ['title','description']){
  const style=p[k+'Style']
  if(style==='Custom'&&!p[k+'Guide']?.trim())return k+'Guide'
  if(style==='Write my own'&&!p[k]?.trim())return k
 }
 return ''
}
export function copyTarget(p){
 const auto=k=>p[k+'Style']!=='Write my own'
 return auto('title')?(auto('description')?'both':'title'):(auto('description')?'description':'')
}
export function copyValid(k,value){
 return typeof value==='string'&&!!value.trim()&&!/[<>]/.test(value)&&
  (k==='title'?value.length<=100&&!/[\r\n]/.test(value):new TextEncoder().encode(value).length<=5000)
}

// Proposals never mark a release ready. Each response must match the exact
// saved revision, including requests to rewrite a single field.
export function reviseCopy(old,p,{requestCopy,suggestions,approve=false}={}){
 const prior=old?.copy
 const changed=copyFields.some(k=>p[k]!==old?.preferences?.[k])
 if(approve){
  if(prior?.request||copyIssue(p)||!copyValid('title',p.title)||!copyValid('description',p.description))
   throw Error('Review a valid title and description before approving.')
  return {...prior,status:'approved'}
 }
 if(suggestions!==undefined){
  const request=prior?.request
  if(!request||changed||!suggestions||Array.isArray(suggestions)||typeof suggestions!=='object')
   throw Error('No matching request. Reopen the draft.')
  const title=request!=='description',description=request!=='title'
  const fields=Object.keys(suggestions)
  if(fields.length!==Number(title)+Number(description)||title!==fields.includes('titles')||description!==fields.includes('description'))
   throw Error('Return only the requested YouTube fields.')
  const {titles,description:body}=suggestions
  if(title&&(!Array.isArray(titles)||titles.length!==3||!titles.every(t=>copyValid('title',t))||
    new Set(titles.map(t=>t.trim().toLowerCase())).size!==3))throw Error('Provide three distinct titles of up to 100 characters.')
  if(description&&!copyValid('description',body))throw Error('Provide a description of up to 5,000 UTF-8 bytes.')
  const previous={}
  if(title){
   if(p.title)previous.title=p.title
   p.title=titles[0]
  }
  if(description){
   if(p.description)previous.description=p.description
   p.description=body
  }
  return {status:'review',titles:title?titles:prior.titles||[],previous:{...prior.previous,...previous}}
 }
 if(requestCopy==='cancel'){
  if(!prior?.request)throw Error('No active request.')
  const {request,...rest}=prior
  return {...rest,status:p.title||p.description?'review':'plan'}
 }
 if(requestCopy!==undefined&&!['plan','both','title','description'].includes(requestCopy))throw Error('Invalid writing request.')
 if(requestCopy&&requestCopy!=='plan'){
  const target=copyTarget(p)
  if(copyIssue(p)||(target!=='both'&&target!==requestCopy))throw Error('Complete your writing choices first.')
  return {...prior,status:'pending',request:requestCopy}
 }
 if(prior?.request)throw Error('Wait for the suggestions or cancel this request first.')
 if(!changed&&prior)return prior
 if(!prior&&!requestCopy&&(!old||!changed))return undefined
 return {...prior,status:p.title||p.description?'review':'plan'}
}
export function briefSections(p,topic){
 const join=(...items)=>items.filter(Boolean).join(' · ')
 const deliverable={custom:p.customScope?.trim()||'Clarify the desired deliverable first.',film:'Produce and inspect a playable video and its YouTube title, cover and description.',concept:'Pitch the concept and payoff only.',script:'Deliver the script only.',storyboard:'Create the storyboard.',package:'Prepare packaging for the supplied video. Use actual timings for chapters.',opening:'Render an opening preview.',revision:'Revise the supplied work and preserve unaffected parts.'}[p.scope]
 const format=p.format==='custom'?p.customFormat:term('format',p.format)
 const length=p.length==='custom'?p.duration:p.length==='auto'?'':term('length',p.length)
 const rows=[
  {key:'idea',label:'Idea',value:topic?.trim()||'Choose a compelling original topic for this audience.',detail:p.direction},
  {key:'output',label:'Output',value:join(format,length,p.language),detail:[deliverable,p.audience&&'For '+p.audience,p.deliver].filter(Boolean).join('\n')}
 ]
 const style=['custom','bespoke'].includes(p.style)?p.styleNote:join(term('style',p.style),p.styleNote)
 if(style||p.palette||p.typography)rows.push({key:'visual',label:'Visual direction',value:join(style,p.palette,p.typography)})
 if(!['concept','package'].includes(p.scope)){
  const ratio=p.framing==='Auto'?(p.format==='short'?'9:16':'16:9'):p.framing
  rows.push({key:'video',label:'Video',value:join(ratio,p.resolution,p.fps+' fps'),
   detail:join(p.quality,p.codec==='Auto'?'':p.codec,p.bitrate?p.bitrate+' Mbps':'',p.colors==='Auto'?'':p.colors,p.captions==='None'?'No captions':p.captions,p.renderNote)})
  const narrator=namedVoices[p.voice],silent=p.voice==='silent'
  rows.push({key:'voice',label:'Voice',value:silent?'Silent narration track':join(narrator?.name||(p.voice==='custom'?p.customVoice||'Custom narrator':labels[p.voice]),p.rate+'× speed',p.tone,p.accent),
   detail:silent?'':join(p.pitch+' semitones',p.gain+' dB voice gain',p.pause+' s pauses','Expression '+p.emotion+'/100',p.pronounce,p.voiceNote),voiceId:narrator?.id})
  rows.push({key:'audio',label:'Sound',value:join(p.mix,p.sampleRate,p.loudness+' LUFS'),detail:join(p.audioRate+' kbps',p.music)})
 }
 const activeRoles=p.mode!=='Creative lead'&&p.roles?JSON.parse(p.roles).filter(r=>r.active).map(r=>r.name+' — '+r.task):[]
 const direction=join(p.teamNote,p.passes!==1?p.passes+' review passes':'',p.retries!==2?p.retries+' retries for recoverable production failures':'')
 if(activeRoles.length||direction)rows.push({key:'agents',label:'Creative team',value:activeRoles.join('\n')||direction,detail:activeRoles.length?direction:''})
 if(wantsCopy(p))rows.push({key:'youtube',label:'YouTube',value:'Title · '+copyDirection(p,'title'),detail:'Description · '+copyDirection(p,'description')})
 return rows
}
export function makeBrief(p,topic,{discuss=false}={}){
 const conflicts=briefConflicts(p,[topic,p.direction].filter(Boolean).join('\n\n'))
 if(conflicts.length&&!discuss)return 'Pause production. Ask me to resolve these choices first.\n'+conflicts.map(x=>x.label+' — '+x.word+' or '+x.setting+'?').join('\n')+'\nOriginal request — '+[topic,p.direction].filter(Boolean).join('\n')
 const sections=briefSections(p,topic).map(row=>[
  '## '+row.label,row.value,row.detail,row.voiceId&&'Sound voice '+row.voiceId
 ].filter(Boolean).join('\n'))
 if(!discuss)sections.push('If the request and settings conflict materially, ask one concise question before producing anything. Otherwise proceed.\nChoose how to make this work. Check quality and disclose unsupported targets. Return for review. Do not upload or publish.')
 return sections.join('\n\n')
}
