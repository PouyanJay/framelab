// Only included in the top-level, same-origin workspace. No model-callable upload.
let token='',expiry=0,channel=null,loadingGIS;
const googleAPI='https://www.googleapis.com/',infoURL='https://framelab.pouyan.ai';
function metadata(s,now=Date.now()){
 if(!s.title.trim()||s.title.length>100||/[<>]/.test(s.title+s.description)||new TextEncoder().encode(s.description).length>5000)throw Error('Check the video title and description. Angle brackets are not supported.');
 if(!['Yes','No'].includes(s.kids)||!['Yes','No'].includes(s.disclose))throw Error('Choose audience and synthetic content disclosures first.');
 const snippet={title:s.title.trim(),description:s.description,categoryId:s.category.split(' ')[0],tags:s.tags.split(',').map(t=>t.trim()).filter(Boolean)};
 const status={privacyStatus:s.visibility==='scheduled'?'private':s.visibility,selfDeclaredMadeForKids:s.kids==='Yes',containsSyntheticMedia:s.disclose==='Yes'};
 if(s.visibility==='scheduled'){
  let date=new Date(s.releaseAt);
  if(!/(Z|[+-]\d\d:\d\d)$/.test(s.releaseAt)||!(date.getTime()>now))throw Error('Choose a future release date and time.');
  status.publishAt=date.toISOString();
 }
 return {snippet,status}
}
const publicClient = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(clientID);
function uploadView(){
 // A saved draft is the prerequisite for an upload. Always allow an active session to disconnect.
 if(!$('#login').hidden)return ''
 const good=token&&channel&&expiry>Date.now()+60000
 const connected=good?'<div class="row upload-account"><span>Upload channel · <strong>'+esc(channel.handle||channel.title||channel.id)+'</strong></span><button id="disconnect" class="flat">Disconnect</button></div>':''
 if(current?.state!=='ready')return connected
 const heading='<h3>Upload a new video</h3>'
 if(!publicClient)return '<div class="box">'+heading+'<p>Direct upload is unavailable here. Open YouTube Studio to upload manually.</p><a class="link" href="https://studio.youtube.com/" target="_blank" rel="noopener noreferrer">YouTube Studio ↗</a></div>'
 const action=good
  ?connected+'<label>Final video file<input type="file" id="file" accept="video/*"></label><button class="primary" id="inspect">Review upload</button>'
  :'<p>Choose the destination and grant upload access. You’ll review the file and channel before sending.</p><button class="primary" id="connect">Choose upload channel</button>'
 return '<div class="box">'+heading+action+
  '<p class="yt-links"><a target="_blank" rel="noopener" href="'+infoURL+'/privacy/">Privacy</a> · <a target="_blank" rel="noopener" href="'+infoURL+'/terms/">Terms</a></p></div>'
}
function googleLogin(){
 if(!$('#login').hidden)throw Error('Sign in with ChatGPT to manage your jobs.');
 if(!publicClient)throw Error('Google sign-in is awaiting publisher setup.');
 const cid=clientID;
 if(!window.google?.accounts?.oauth2){
  if(loadingGIS)return;
  loadingGIS=true;const el=document.createElement('script');el.src='https://accounts.google.com/gsi/client';
  el.onload=()=>{loadingGIS=false;note('Google is ready. Select Choose upload channel to continue.')};
  el.onerror=()=>{loadingGIS=false;note('Could not load Google sign-in. Check browser settings.')};document.head.append(el);note('Loading Google sign-in…');return;
 }
 const auth=google.accounts.oauth2.initTokenClient({client_id:cid,scope:'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',include_granted_scopes:false,
 error_callback:()=>note('Google sign-in closed. Check popup permissions.'),
 callback:async r=>{
 try{
 if(r.error){note('YouTube was not connected. Your draft is still available.');return}
 if(!r.access_token||!google.accounts.oauth2.hasGrantedAllScopes(r,'https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.upload'))throw Error('Channel and upload permissions are needed.');
 let channels=await fetch(googleAPI+'youtube/v3/channels?part=snippet&mine=true',{headers:{Authorization:'Bearer '+r.access_token},redirect:'error'});
 const items=(await channels.json()).items;if(!channels.ok||items?.length!==1)throw Error('Select one Google account with an active YouTube channel.');
 const item=items[0];if(!item.id||!item.snippet?.title||!(Number(r.expires_in)>60))throw Error('Check the selected channel and reconnect.');channel={id:item.id,title:item.snippet.title,handle:item.snippet.customUrl||''};token=r.access_token;expiry=Date.now()+Number(r.expires_in)*1000;
 render();note('Connected to '+channel.title);
 }catch(e){note(e.message)}
 }});
 auth.requestAccessToken({prompt:'select_account'});
}
function bindUpload(){
 if($('#connect')&&publicClient&&!window.google?.accounts?.oauth2&&!loadingGIS&&$('#login').hidden){
  const b=$('#connect');loadingGIS=true;if(b)b.disabled=true;const tag=document.createElement('script');
  tag.src='https://accounts.google.com/gsi/client';tag.onload=tag.onerror=()=>{loadingGIS=false;if($('#connect'))$('#connect').disabled=false};document.head.append(tag)
 }
 $('#connect')?.addEventListener('click',guard(googleLogin));
 $('#disconnect')?.addEventListener('click',()=>{
  const t=token;token='';expiry=0;channel=null;if(typeof channelDesk!=='undefined')channelDesk.clear();render();
  note('Disconnected in this browser.');
  google.accounts.oauth2.revoke(t,r=>note(r.successful?'Google access revoked.':'Check your Google Account permissions to finish revoking access.'));
 });
 $('#inspect')?.addEventListener('click',guard(reviewUpload));
}
function reviewUpload(){
 const file=$('#file')?.files[0];if(!file?.size||!file.type.startsWith('video/'))throw Error('Choose a video file.');
 if(!current||current.state!=='ready'||!channel||!token||expiry<Date.now())throw Error('Reconnect and choose a ready job.');
 if(dirty)throw Error('Save edits before uploading. Then select the file again.');
 const s=current.preferences,body=metadata(s);
 if(s.channel.trim()&&![channel.title,channel.handle,channel.id].some(x=>x&&x.toLowerCase()===s.channel.trim().toLowerCase()))throw Error('The draft channel differs from your Google selection. Verify the exact channel name, ID or handle.');
 const snap={id:current.id,updated:current.updated};
 const modal=$('#review');
 modal.innerHTML='<h2>Confirm YouTube upload</h2><p></p><pre></pre><p>By submitting, you certify that you have the rights to this material and agree to the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms of Service</a> and <a href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noopener">Community Guidelines</a>. Respect copyright and other privacy rights.</p><div class="row"><button id="cancel">Cancel</button><button class="primary" id="approve"></button></div><output role="status"></output>';
 modal.querySelector('p').textContent=file.name+' · '+(file.size/1048576).toFixed(1)+' MB → '+channel.title+' '+(channel.handle||channel.id);
 modal.querySelector('pre').textContent=[s.title,s.description,s.tags,s.category,'Visibility · '+s.visibility+(body.status.publishAt?' · '+new Date(s.releaseAt).toLocaleString()+' ('+body.status.publishAt+')':''),'For kids · '+s.kids,'Altered or synthetic · '+s.disclose,'Notify subscribers · '+s.notify,'Use Channel for thumbnail edits and YouTube Studio for playlists and captions.'].filter(Boolean).join('\n');
 $('#approve').textContent={public:'Publish publicly',scheduled:'Upload & schedule',private:'Upload privately',unlisted:'Upload unlisted'}[s.visibility];
 $('#cancel').onclick=()=>modal.close();modal.oncancel=null;
 $('#approve').onclick=async()=>{
 const out=modal.querySelector('output');$('#approve').disabled=true;$('#cancel').disabled=true;modal.oncancel=e=>e.preventDefault();
 let locked,sending=false,video;
 try{
 if(expiry<=Date.now()+60000)throw Error('Reconnect Google before uploading.');
 metadata(s);locked=(await call('begin',snap)).job;out.textContent='Starting upload…';
 const resp=await fetch(googleAPI+'upload/youtube/v3/videos?part=snippet,status&uploadType=resumable&notifySubscribers='+(s.notify==='Yes'),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':file.type,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify(body)});
 const u=resp.headers.get('location');if(!resp.ok||!u||new URL(u).origin!=='https://www.googleapis.com')throw Error('YouTube did not start the upload. Check your channel permissions and quota.');
 sending=true;
 const result=await new Promise((resolve,reject)=>{
 const x=new XMLHttpRequest();x.open('PUT',u);x.setRequestHeader('Content-Type',file.type);
 x.upload.onprogress=e=>{out.textContent='Sending '+Math.floor(e.loaded/file.size*100)+'% · Keep this window open.'};
 x.onload=()=>{if(x.status>=200&&x.status<300){try{return resolve(JSON.parse(x.responseText))}catch{}}reject(Error('No confirmed result.'))};
 x.onerror=x.onabort=()=>reject(Error('Connection interrupted.'));x.send(file);
 });
 video=result.id;await call('finish',{id:locked.id,updated:locked.updated,video});current=null;dirty=false;
 note('YouTube accepted video '+video+'. Check processing and visibility in YouTube Studio.');modal.close();
 }catch(e){
 if(locked)try{await call(sending?'uncertain':'failed',{id:locked.id,updated:locked.updated})}catch{}
 note(sending?'Check YouTube Studio before retrying. '+(video?'Video ID '+video:'The transfer result is uncertain.'):e.message);modal.close();
 }finally{await refreshJobs().catch(()=>{});render()}
 };
 modal.showModal()
}
