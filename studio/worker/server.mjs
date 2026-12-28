import {choices,defaults,schema,reference,keys,options,makeBrief} from './creative.mjs';
const uri="ui://framelab/episode.html";
const resource={uri,name:'FrameLab',description:'Compose a video brief and send it to ChatGPT.',mimeType:'text/html;profile=mcp-app'};
const spec={type:'object',properties:{...schema,topic:{type:'string',maxLength:2000,description:'Optional episode idea or creative direction.'}},additionalProperties:false};
const tools=[
 {name:'show_studio',title:'Open FrameLab',description:'Open the interactive video brief inside ChatGPT. Use when the user opens FrameLab with no specific request or asks for settings. For a direct creative request use production_context and start work immediately.',inputSchema:spec,annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false},_meta:{ui:{resourceUri:uri},'openai/outputTemplate':uri,'openai/widgetAccessible':true}},
 {name:'production_context',title:'Read FrameLab direction',description:'Get the creator’s format preferences, teaching style, trusted filenames and continuity notes for a video, Short, lecture or YouTube packaging. Use as flexible guidance for your own creative work in ChatGPT. Does not generate video or publish it.',inputSchema:spec,annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'save_preferences',title:'Save FrameLab defaults',description:'Change format, style, length, scope or narrator defaults for the current user on explicit request. Never saves a topic or conversation.',inputSchema:{type:'object',properties:schema,additionalProperties:false,minProperties:1},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},_meta:{ui:{visibility:['app','model']},'openai/widgetAccessible':true}}];
export function html(source,logic,web){
 return source.replace('/*LOGIC*/',()=>logic.replace(/^export /gm,'')).replace('/*WEB*/false',web?'true':'false')
}
const answer=(data,summary)=>({content:[{type:'text',text:summary}],structuredContent:data});
export async function serve(request,DB,source,logic){
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
 let input;try{input=await request.json()}catch{return Response.json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}})}
 const {id,method,params={}}=input??{};
 const result=r=>Response.json({jsonrpc:'2.0',id,result:r},{headers:{'Cache-Control':'no-store'}});
 const error=(code,message)=>Response.json({jsonrpc:'2.0',id:id??null,error:{code,message}});
 const fail=msg=>result({isError:true,content:[{type:'text',text:msg}]});
 const capabilities={tools:{},resources:{}};
 const serverInfo={name:'framelab',title:'FrameLab',version:'1.0.0'};
 if(method==='server/discover')return result({supportedVersions:['2026-07-28'],serverInfo,capabilities});
 if(method==='initialize')return result({protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',serverInfo,capabilities});
 if(typeof method!=='string')return error(-32600,'Invalid request');
 if(method.startsWith('notifications/'))return new Response(null,{status:202});
 if(method==='ping')return result({});
 if(method==='tools/list')return result({tools});
 if(method==='resources/list')return result({resources:[resource]});
 if(method==='resources/templates/list')return result({resourceTemplates:[]});
 if(method==='resources/read'){
  if(params?.uri!==uri)return error(-32002,'Unknown resource');
  return result({contents:[{...resource,text:html(source,logic,false),_meta:{ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}},'openai/ui':{preferredDisplayMode:'inline',availableDisplayModes:['inline','fullscreen']},'openai/widgetDescription':'A compact video brief for a lecture, explainer or Short. The creator can choose an original topic or leave it to ChatGPT.'}}]})
 }
 if(method!=='tools/call')return error(-32601,'Method not found');
 const name=params?.name,args=params?.arguments??{};
 if(!tools.some(t=>t.name===name))return error(-32602,'Unknown tool');
 const save=name==='save_preferences';
 if(typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!keys.includes(k)&&(save||k!=='topic'))||('topic'in args&&(typeof args.topic!=='string'||args.topic.length>2000))||(save&&!Object.keys(args).length))return fail('Invalid FrameLab options.');
 const owner=request.headers.get('oai-authenticated-user-id');
 let base=defaults;
 if(owner&&DB){
  try{const row=await DB.prepare('SELECT preferences FROM studio_defaults WHERE owner = ?').bind(owner).first();if(row)base=choices(JSON.parse(row.preferences))}
  catch{return fail('Saved preferences could not be read. Try again or use the directions in the conversation.')}
 }
 let preferences;
 try{preferences=choices(args,base)}catch{return fail('Choose a valid format, style, length, scope and voice.')}
 if(save){
  if(!owner||!DB)return fail('Saving requires a connected FrameLab account.');
  try{await DB.prepare('INSERT INTO studio_defaults(owner,preferences) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET preferences=excluded.preferences').bind(owner,JSON.stringify(preferences)).run()}
  catch{return fail('Could not save the requested settings.')}
  return result(answer({preferences,saved:true},'Saved FrameLab defaults for future briefs.'));
 }
 const topic=args.topic?.trim()||'';
 if(name==='show_studio')return result(answer({preferences,topic},'FrameLab is ready. In a text-only chat, describe your video or say “surprise me” to start.'));
 const profile={preferences,topic,reference,brief:makeBrief(preferences,topic),labels:options};
 return result(answer(profile,JSON.stringify({preferences,reference,scope:options.scope[preferences.scope],guidance:'The actual request takes priority. Use these as creative references, not a required process. Use available ChatGPT tools to create the requested deliverable.'})));
}
