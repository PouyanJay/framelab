// Supply only {primary, standby}, each with {studio, website} number/hash pairs.
// The only persistent state is this allow-listed metadata on the release state branch.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {checkPlan} from './reconcile.mjs'
const [base,primary,standby]=process.argv.slice(2)
const proof=JSON.parse(execFileSync(process.execPath,['tools/release/check-tree.mjs',base,primary,standby]))
const pair=JSON.parse(readFileSync(0,'utf8'))
const ref=({number,hash})=>({number,hash})
const build=(key,version)=>({
  tree:proof[key],version,studio:ref(pair[key].studio),website:ref(pair[key].website)
})
const plan={schema:1,base,primary:build('primary',proof.version),
  standby:build('standby',proof.recovery),active:'primary',phase:'staged'}
checkPlan(plan)
console.log(JSON.stringify(plan,null,2))
