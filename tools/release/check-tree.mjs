// Verify a rescue tree against the last attested runtime, independent of the journal.
// Usage: node tools/release/check-tree.mjs BASE PRIMARY_COMMIT STANDBY_COMMIT
import {execFileSync} from 'node:child_process'
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const [base,primary,standby]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
for(const id of [base,primary,standby])assert.match(id,/^[a-f0-9]{40}$/)
git('merge-base','--is-ancestor',base,primary)
const file=(rev,path)=>JSON.parse(git('show',rev+':'+path))
const a=file(primary,'package.json').version,b=file(standby,'package.json').version
const [major,minor,patch]=a.split('.')
assert.equal(b,[major,minor,Number(patch)+1].join('.'))
const code=['studio','website','plugin','package.json','connector','api','vercel.json']
const work=mkdtempSync(join(tmpdir(),'framelab-proof-'))
try {
  // Keep both aliases, including the failed version. No candidate data/schema migration.
  const changed=git('diff','--name-only',base,primary,'--',...code).split('\n')
  assert(!changed.some(s=>/(^|\/)(?:drizzle|migrations|db)(\/|$)|\.sql$/.test(s)),'Needs manual migration review')
  const archive=execFileSync('git',['archive',base,...code],{maxBuffer:64*1024*1024})
  execFileSync('tar',['-xf','-','-C',work],{input:archive})
  // Run the trusted, reviewed version writer from this checkout on the isolated copy.
  const writer=readFileSync('tools/set-version.mjs','utf8')
  execFileSync('mkdir',[join(work,'tools')])
  writeFileSync(join(work,'tools/set-version.mjs'),writer)
  for(const v of [a,b])execFileSync(process.execPath,[join(work,'tools/set-version.mjs'),v])
  const index=join(work,'.proof-index')
  const run=(...args)=>execFileSync('git',['--work-tree='+work,...args],
    {env:{...process.env,GIT_INDEX_FILE:index},encoding:'utf8'}).trim()
  run('read-tree',primary)
  run('add','-f','-A','--',...code)
  const expected=run('write-tree')
  assert.equal(git('rev-parse',standby+'^{tree}'),expected,'Recovery changes more than the approved runtime')
  console.log(JSON.stringify({base,primary:git('rev-parse',primary+'^{tree}'),standby:expected,version:a,recovery:b}))
}finally{rmSync(work,{force:true,recursive:true})}
