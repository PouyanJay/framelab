export const defaults={format:"lecture",style:"series",length:"auto",scope:"film",voice:"match"};
export const options={
 format:{lecture:"Lecture",explainer:"Explainer",short:"Short"},
 style:{series:"Science",custom:"Adapt to the subject"},
 length:{auto:"Let the story decide",short:"Under 60 seconds",brief:"5–10 minutes",medium:"15–30 minutes",hour:"About an hour",deep:"About two hours"},
 scope:{film:"Full video",opening:"Opening preview",concept:"Concept only",package:"YouTube packaging"},
 voice:{match:"Match the series",natural:"Choose a fitting voice",silent:"No narration"}
};
export const keys=Object.keys(defaults);
export const schema=Object.fromEntries(keys.map(k=>[k,{type:"string",enum:Object.keys(options[k])}]));
export const reference={continuity:[],examples:[]};
export function choices(input={},base=defaults){
 const out={...base};
 for(const key of keys){
   if(!Object.hasOwn(input,key))continue;
   if(typeof input[key]!=='string'||!Object.hasOwn(options[key],input[key]))throw Error('Invalid '+key);
   out[key]=input[key];
 }
 if(out.format==='short'&&!['auto','short'].includes(out.length))out.length='auto';
 return out;
}
export function makeBrief(p,topic){
 const noun={lecture:'a lecture',explainer:'a standalone explainer',short:'a vertical YouTube Short'}[p.format];
 const act={film:'Create and inspect the finished video, with timed captions where useful, a title, description and cover for review.',opening:'Render the opening '+(p.format==='short'?'10':'90')+' seconds for review.',concept:'Pitch the strongest idea and describe the opening image and payoff. Stop before production.',package:'Use the supplied video or script to produce a title, description and cover. Include chapters only if verified. Leave the video untouched.'}[p.scope];
 const subject=topic.trim()? 'My brief: '+topic.trim() : p.scope==='package'?'Use the current episode.':p.style==='series'?'Find an unanswered question for this audience.':'Find an original, visually compelling science or engineering question for my audience.';
 const tone=p.style==='series'?'Use the Science series as a reference.':'Keep the clarity of my science series and invent a visual language that suits this topic.';
 const voice=p.scope==='concept'||p.scope==='package'?'':{match:'Keep the established narrator. If that voice is unavailable, flag it before generating speech and continue other work.',natural:'Choose a voice that fits the subject.',silent:'Tell the story without narration.'}[p.voice];
 return ['FrameLab, develop '+noun+'.',subject,act,tone,p.length==='auto'?'':options.length[p.length]+'.',voice,'Choose your own approach. Check the science. Do not upload or publish.'].filter(Boolean).join(' ');
}
