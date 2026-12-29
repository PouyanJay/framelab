// Run only with the two authenticated checkouts returned by the Sites source helper.
// Verify the entire copy plan before writing anything. Never remove hosted files.
import { execFileSync } from 'node:child_process'
import { readFileSync, copyFileSync, existsSync, mkdirSync, lstatSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const root=fileURLToPath(new URL('..',import.meta.url))
const [studio,website]=process.argv.slice(2).map(p=>resolve(p))
assert(studio && website && studio!==website,'Expected Studio and website checkout paths')
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trimEnd()
const history=new Set(git(root,'rev-list','--objects','HEAD').split('\n').map(s=>s.split(' ')[0]))
const plan=[]
for(const [dir,prefix] of [[studio,'studio'],[website,'website']]){
  const config=JSON.parse(readFileSync(join(dir,'.openai/hosting.json'),'utf8'))
  assert(config.project_id && (prefix==='website'?config.static?.directory==='dist':config.capabilities?.includes('mcp')&&config.d1==='DB'))
  assert(!git(dir,'status','--porcelain'),'Resolve hosted checkout changes first')
  const dest=prefix==='website'?join(dir,'dist'):dir
  for(const file of git(root,'ls-files','-z',prefix+'/').split('\0').filter(Boolean)){
    const relative=file.slice(prefix.length+1)
    if(relative.startsWith('.openai/')||relative==='README.md')continue
    const src=join(root,file), out=join(dest,relative)
    assert(lstatSync(src).isFile())
    for(let part=out;part!==dir;part=dirname(part))
      if(existsSync(part))assert(!lstatSync(part).isSymbolicLink(),'Unexpected symlink in hosted checkout')
    if(existsSync(out)){
      if(readFileSync(src).equals(readFileSync(out)))continue
      assert(history.has(git(dir,'hash-object',out)),'Reconcile independent changes to '+file)
    }
    plan.push([src,out])
  }
}
for(const [src,out] of plan){
  mkdirSync(dirname(out),{recursive:true})
  copyFileSync(src,out)
  assert(readFileSync(src).equals(readFileSync(out)))
}
console.log('Staged '+plan.length+' files. Review both diffs before packaging.')
