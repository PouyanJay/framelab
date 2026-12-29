// Update all checked-in copies together. No network calls or publication.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const value = process.argv[2]
const valid = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
assert.match(value || '', valid, 'Use npm run release:version -- MAJOR.MINOR.PATCH')
const read = file => readFileSync(file,'utf8')
const changes = new Map()
function advance(old) {
  assert.match(old,valid)
  const next = value.split('.').map(Number)
  const prev = old.split('.').map(Number)
  assert(next.every(Number.isSafeInteger) && next.every(n => n < 1e9))
  const i = next.findIndex((n,i)=>n !== prev[i])
  assert(i < 0 || next[i] > prev[i], 'Refusing downgrade from '+old)
}
for (const file of ['package.json','connector/package.json','studio/package.json','plugin/plugin.json',
                    'connector/package-lock.json','studio/package-lock.json']) {
  const json = JSON.parse(read(file))
  advance(json.version)
  json.version = value
  if (json.lockfileVersion) json.packages[''].version = value
  changes.set(file,JSON.stringify(json,null,2)+'\n')
}
const source = 'studio/worker/release.mjs'
const versions = JSON.parse(read(source).match(/const releases = (\[.*\])/)[1])
advance(versions[0])
if (versions[0] !== value) versions.unshift(value)
changes.set(source,read(source).replace(/const releases = \[.*\]/,'const releases = '+JSON.stringify(versions)))
for (const file of ['website/index.html','website/support/index.html','website/privacy/index.html','website/terms/index.html']) {
  const marker='<meta name="framelab-studio-version" content="'+value+'">'
  const template=read(file).replace(/<meta name="framelab-studio-version" content="[^"]+">/g,'')
  assert(template.includes('<head>'))
  changes.set(file,template.replace('<head>','<head>'+marker))
}
for (const [file,data] of changes) if (read(file)!==data) writeFileSync(file,data)
console.log('FrameLab '+value+' • run node tools/release-check.mjs before publishing')
