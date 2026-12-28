export const presets={
 format:['explainer','lecture','short','documentary','tutorial','interview','trailer','custom'],
 style:['custom','series','cinematic','animation','minimal','screen','mixed'],
 length:['auto','short','brief','medium','hour','deep','custom'],
 scope:['film','opening','concept','script','storyboard','package','revision'],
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
 visibility:['private','unlisted','public','scheduled'],
 kids:['Choose before upload','Yes','No'],disclose:['Choose before upload','Yes','No'],
 category:['27 Education','28 Science & Technology','22 People & Blogs','24 Entertainment','26 Howto & Style','1 Film & Animation','20 Gaming','10 Music','17 Sports','19 Travel & Events','23 Comedy','2 Autos & Vehicles','15 Pets & Animals','25 News & Politics','29 Nonprofits & Activism'],
 notify:['No','Yes']
};
export const labels={explainer:'Explainer',lecture:'Lecture',short:'Short',film:'Full video',opening:'Opening preview',concept:'Concept only',script:'Script',storyboard:'Storyboard',package:'YouTube packaging',revision:'Revise existing video',custom:'Custom',series:'Science series',cinematic:'Cinematic',animation:'Animation',minimal:'Minimal',screen:'Screen recording',mixed:'Mixed media',auto:'Let the story decide',brief:'5–10 minutes',medium:'15–30 minutes',hour:'About one hour',deep:'About two hours',match:'Match previous narrator',natural:'Choose for me',silent:'No narration',private:'Private',public:'Public',unlisted:'Unlisted',scheduled:'Schedule public release'};
export const ranges={rate:[0.6,1.6,.05,1],pitch:[-6,6,.5,0],gain:[-18,6,1,0],pause:[0,2,.05,.35],emotion:[0,100,1,50],loudness:[-30,-10,1,-16],audioRate:[64,512,16,192],bitrate:[0,300,1,0],passes:[0,5,1,1],retries:[0,5,1,2]};
export const texts={direction:1400,customFormat:100,duration:64,audience:240,language:60,voiceNote:1000,pronounce:600,accent:120,customVoice:180,tone:120,renderNote:1000,palette:180,typography:160,music:240,styleNote:800,deliver:450,teamNote:1200,roles:6000,zone:80,when:100,channel:130,title:100,description:5000,tags:400,releaseAt:40,playlist:130,releaseNote:600};
export const namedVoices={"ellis":{"name":"Ellis","id":"voice_vc_e73ffe29789c_1991c593580b4498bd48c787eb8fb68c"},"mira":{"name":"Mira","id":"voice_vc_e73ffe29789c_e16ed06f9f774feaa7985205e650d0d6"},"reed":{"name":"Reed","id":"voice_vc_e73ffe29789c_106ea2dfe16240f69327b650461479ff"}};
export const addVoices=()=>{for(const [k,v]of Object.entries(namedVoices)){presets.voice.push(k);labels[k]=v.name}};
addVoices();
export const schema=Object.fromEntries([...Object.entries(presets).map(([k,v])=>[k,{type:'string',enum:v}]),...Object.entries(texts).map(([k,n])=>[k,{type:'string',maxLength:n}]),...Object.entries(ranges).map(([k,[a,b]])=>[k,{type:'number',minimum:a,maximum:b}])]);
export const defaults={...Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.enum?.[0]??ranges[k]?.[3]??''])),resolution:'1080p',fps:'60',quality:'Highest',mix:'Stereo',sampleRate:'48 kHz',language:'English',voice:'natural',zone:'UTC'};
export const keys=Object.keys(schema);
export function choices(input={},base=defaults){
 const out={...base};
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
export const jobFields=['channel','title','description','tags','playlist','releaseAt','releaseNote','when','kids','disclose','visibility','notify'];
export function compact(p){return Object.fromEntries(Object.entries(p).filter(([k,v])=>!jobFields.includes(k)&&v!==''))}
export function makeBrief(p,topic){
 const deliverable={film:'Produce and inspect a playable video and its YouTube title, cover and description.',concept:'Pitch the concept and payoff only.',script:'Deliver the script only.',storyboard:'Create the storyboard.',package:'Prepare packaging for the supplied video. Use actual timings for chapters.',opening:'Render an opening preview.',revision:'Revise the supplied work and preserve unaffected parts.'}[p.scope];
 const lines=['FrameLab · '+(p.customFormat&&p.format==='custom'?p.customFormat:term('format',p.format)),topic?.trim()||'Choose a compelling original topic for this audience.',deliverable];
 const list=(label,vs)=>{const words=vs.filter(Boolean);if(words.length)lines.push(label+' — '+words.join(' · '))};
 list('Direction',[p.language,p.audience,p.length==='custom'?p.duration:p.length==='auto'?'':term('length',p.length),p.style==='custom'?'':term('style',p.style),p.styleNote,p.deliver]);
 if(!['concept','package'].includes(p.scope)){
  list('Picture',[p.framing==='Auto'?(p.format==='short'?'9:16':'16:9'):p.framing,p.resolution,p.fps+' fps',p.quality,p.codec==='Auto'?'':p.codec,p.bitrate?p.bitrate+' Mbps':'',p.colors==='Auto'?'':p.colors,p.captions,p.palette,p.typography,p.renderNote]);
  const who=namedVoices[p.voice];list('Narration',p.voice==='silent'?['Silent narration track']:[who?who.name+' (Sound voice '+who.id+')':p.voice==='custom'?p.customVoice:labels[p.voice],p.tone,p.accent,p.rate+'× speed',p.pitch+' semitones',p.pause+' s pauses','expression '+p.emotion+'/100',p.pronounce,p.voiceNote]);
  list('Mix',[p.gain+' dB voice gain',p.loudness+' LUFS',p.audioRate+' kbps',p.sampleRate,p.mix,p.music]);
 }
 if(p.mode!=='Creative lead'&&p.roles)list('Requested roles',JSON.parse(p.roles).filter(r=>r.active).map(r=>r.name+' — '+r.task));
 list('Creative lead',[p.teamNote,p.passes!==1?p.passes+' review passes':'',p.retries!==2?p.retries+' retries for recoverable production failures':'']);
 if(p.direction)lines.push('My additional directions take precedence over preset creative choices. '+p.direction);
 lines.push('Choose how to make this work. Check quality and disclose unsupported targets. Return for review. Do not upload or publish.');
 return lines.join('\n');
}
