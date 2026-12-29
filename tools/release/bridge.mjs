export async function runRelease(tools,{cwd,projects,plugins,apply=false,progress=()=>{}}){
  // Reviewed host-side adapter. All private identifiers remain in authenticated memory.
  const repo='PouyanJay/framelab',branch='framelab-release-state',path='state.json'
  const repoArgs={repository_full_name:repo},readArgs={repo_full_name:repo}
  const assert=ok=>{if(!ok)throw Error('Unconfirmed operation')}
  assert(/^\/[A-Za-z0-9_./-]+$/.test(cwd))
  const invoke=async(name,args)=>{
    const r=await tools['mcp__codex_apps__'+name](args)
    if(r.isError){
      const hint=r.content?.[0]?.text||''
      if(/\b(429|502|503|504)\b|temporarily unavailable|rate.limit/i.test(hint))throw Error('transient')
      throw Error('unknown')
    }
    if(name.startsWith('plugin_creator_')){
      const t=r.structuredContent?.content?.[0]?.text||r.content?.[0]?.text
      try{return JSON.parse(t)}catch{return r.structuredContent}
    }
    assert(r.structuredContent)
    return r.structuredContent
  }
  const gh=(name,args)=>invoke('github_'+name,args)
  const site=(name,args)=>invoke('sites_'+name,args)
  const entries=async fn=>Object.fromEntries(await Promise.all(['framelab','preview'].map(async key=>[
    key==='framelab'?'studio':key,await fn(key)])))
  const pkg=async key=>{
    const plugin_id=plugins[key]
    const skill='skills/'+(key==='preview'?'framelab-preview':'framelab')+'/SKILL.md'
    const r=await invoke('plugin_creator_get_plugin_files',{plugin_id,read_paths:['plugin.json','.codex-plugin/plugin.json','.app.json',skill]})
    assert(r.plugin?.plugin_id===plugin_id&&r.plugin.scope==='USER'&&r.plugin.discoverability==='PRIVATE'&&!r.next_offset)
    const yaml=skill.replace('SKILL.md','agents/openai.yaml')
    if(r.files.some(f=>f.path===yaml)){
      const metadata=await invoke('plugin_creator_get_plugin_files',{plugin_id,read_paths:[yaml]})
      assert(metadata.plugin?.current_release_id===r.plugin.current_release_id && typeof metadata.contents[yaml]==='string')
      r.contents[yaml]=metadata.contents[yaml]
    }
    return {package:r}
  }
  const live=async key=>{
    const part=async(name,args)=>{
      const r=await invoke((key==='preview'?'framelab_preview_':'framelab_')+name,args)
      const o=r.preferences?r:r.structuredContent
      const {release,tab,preferences:{titleStyle,descriptionStyle}}=o
      return {release,tab,preferences:{titleStyle,descriptionStyle}}
    }
    const [context,panel,brief]=await Promise.all([part('production_context',{scope:'film',language:'English'}),
      part('show_studio',{tab:'jobs'}),part('show_studio',{tab:'brief'})])
    return {context,panel,brief}
  }
  const siteState=async({key,number,latest,hash})=>{
    const project_id=projects[key],studio=key==='studio'
    const [current,versions]=await Promise.all([
      site('get_site',{project_id,include_mcp_connection:studio}),
      site('list_site_versions',{project_id,limit:10})])
    const v=versions.items.find(x=>x.version_number===number)
    const publicUrl='https://'+(studio?'studio.':'')+'framelab.pouyan.ai'
    assert(current.current_user_role==='owner'&&current.status==='active'&&current.access_mode==='public'&&
      current.current_live_url===publicUrl&&current.latest_version_number===latest&&
      (!studio||current.mcp_connection?.plugin_id===plugins.framelab)&&
      v?.project_id===project_id&&v.archive_storage?.content_hash===hash&&v.id)
    let status='ready'
    if(v.deployment_id){
      const d=await site('get_deployment_status',{project_id,deployment_id:v.deployment_id})
      assert(d.version_id===v.id&&d.project_id===project_id)
      if(['pending','building','publishing'].includes(d.status))status='pending'
      else if(d.status==='succeeded'&&(!studio||d.has_mcp))status='current'
      else if(d.status==='failed')status=/access|permission|auth|binding|quota|credential/i.test(d.failure_message||'')?'blocked':'transient'
      else status='unknown'
    }
    return {valid:true,status,version_id:v.id}
  }
  const ref=async commit_sha=>(await gh('fetch_commit',{...readArgs,commit_sha})).commit.sha
  const read={
    load:async()=>{const {sha,content}=await gh('fetch_file',{...repoArgs,ref:branch,path});return {sha,content}},
    refs:async()=>{const [main,verified]=await Promise.all([ref('main'),ref('verified-release')]);return {main,verified}},
    tests:async({head})=>{
      const r=await gh('fetch_commit_workflow_runs',{...readArgs,commit_sha:head,event:'push'})
      const run=r.workflow_runs.find(w=>w.name==='FrameLab release checks')
      if(!run)return false
      const j=await gh('fetch_workflow_run_jobs',{...readArgs,run_id:run.id})
      return j.jobs.some(x=>x.name==='test'&&x.conclusion==='success')
    },
    vercel:async({head})=>{
      const r=await gh('get_commit_combined_status',{...readArgs,commit_sha:head})
      return r.statuses.find(s=>s.context==='Vercel')?.state||'unknown'
    },
    site:siteState,packages:()=>entries(pkg),live:()=>entries(live)
  }
  const move=async(branch_name,{from,to})=>{
    const r=await gh('update_ref',{...repoArgs,branch_name,sha:to,expected_sha:from,force:false})
    assert(r.success)
    return true
  }
  const mutate={
    save:async({state,blob})=>{
      const content=JSON.stringify(state,null,2)+'\n'
      assert(!/plugin_asdk|appgprj_|appgver_|secret|password|token|http:|https:/i.test(content))
      progress(state.phase)
      return (await gh('update_file',{...repoArgs,path,branch,content,sha:blob,message:'Checkpoint FrameLab '+state.phase})).content_sha
    },
    commit:async({head,tree,kind,version})=>(await gh('create_commit',{...repoArgs,parent_sha:head,tree_sha:tree,
      message:(kind==='restore'?'Restore verified runtime as ':'Retry deployment of ')+version})).sha,
    advance:a=>move('main',a),mark:a=>move('verified-release',a),
    deploy:async a=>{
      const s=await siteState(a)
      if(!['ready','transient'].includes(s.status))return 'uncertain'
      try{
        const d=await site('deploy_site_version',{project_id:projects[a.key],version_id:s.version_id})
        return d.id&&d.version_id===s.version_id?'accepted':'uncertain'
      }catch(e){return e.message==='transient'?'rejected':'uncertain'}
    },
    update:async({key,expected,archive,version})=>{
      assert(/^\/tmp\/framelab-overlay-[A-Za-z0-9]+\/(studio|preview)\.zip$/.test(archive))
      if((await pkg(key)).package.plugin.current_release_id!==expected)return {status:'uncertain'}
      try{
        const r=await invoke('plugin_creator_update_plugin',{plugin_id:plugins[key],expected_release_id:expected,archive})
        const p=r.result||r
        if(p.status==='updated'&&p.plugin_id===plugins[key]&&p.version===version&&p.current_release_id)
          return {status:'accepted',release:p.current_release_id}
        return {status:'uncertain'}
      }catch(e){return {status:e.message==='transient'?'rejected':'uncertain'}}
    }
  }
  // No arbitrary shell or connector names from the checkout. Never echo stdin.
  const allowed=apply?{...read,...mutate}:read
  const proc=await tools.exec_command({cmd:'stty -echo -icanon && cd '+cwd+
    ' && export GIT_SSL_CAINFO="$SSL_CERT_FILE" NODE_EXTRA_CA_CERTS="$SSL_CERT_FILE" && node tools/release/publish.mjs'+
    (apply?' --apply':''),tty:true,yield_time_ms:550})
  let r=proc
  for(let count=0;count<450;count++){
    while(!r.output.trim()&&r.session_id)r=await tools.write_stdin({session_id:r.session_id,chars:'',yield_time_ms:5000})
    if(!r.output.trim())throw Error('Publisher did not report completion')
    let req
    try{req=JSON.parse(r.output.trim())}catch{throw Error('Unexpected runner response')}
    if(req.done)return req
    assert(Object.hasOwn(allowed,req.op))
    let reply={ok:false}
    try{reply={ok:true,data:await allowed[req.op](req.args)}}catch{progress('unconfirmed '+req.op)}
    r=await tools.write_stdin({session_id:r.session_id,chars:JSON.stringify(reply)+'\n',yield_time_ms:270})
  }
  throw Error('Run limit reached')
}
