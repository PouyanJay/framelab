import {serve,html} from './server.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Script} from 'node:vm';
const mem=new DatabaseSync(':memory:');
mem.exec(readFileSync('drizzle/0000_majestic_marvel_zombies.sql','utf8'));
const db={prepare(q){return {bind(...args){const stmt=mem.prepare(q);return {first(){return stmt.get(...args)},run(){return stmt.run(...args)}}}}}};
const source=readFileSync('worker/panel.html','utf8'), logic=readFileSync('worker/creative.mjs','utf8');
async function rpc(method,params,owner='owner'){
 const response=await serve(new Request('https://test/mcp',{method:'POST',headers:owner?{'oai-authenticated-user-id':owner}:{},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),db,source,logic);
 const data=await response.json();assert(!data.error,JSON.stringify(data.error));return data.result;
}
const call=(name,args,who)=>rpc('tools/call',{name,arguments:args},who);
assert((await rpc('server/discover')).capabilities.tools);
const tools=(await rpc('tools/list')).tools;
assert.deepEqual(tools.map(t=>t.name),['show_studio','production_context','save_preferences']);
const doc=(await rpc('resources/read',{uri:tools[0]._meta.ui.resourceUri})).contents[0];
for(const content of [doc.text,html(source,logic,true)]){new Script(content.split('<script>')[1].split('</script>')[0]);assert(content.includes('function makeBrief'))}
const init=(await call('production_context',{})).structuredContent;
assert.equal(init.preferences.style,'series');assert.equal(init.reference.continuity.length,0);
assert((await call('save_preferences',{format:'short',scope:'opening'})).structuredContent.saved);
assert.equal((await call('show_studio',{})).structuredContent.preferences.format,'short');
assert.equal((await call('show_studio',{},'other')).structuredContent.preferences.format,'lecture');
assert((await call('production_context',{})).structuredContent.brief.includes('10 seconds'));
assert((await call('save_preferences',{voice:'invalid'})).isError);
assert((await call('save_preferences',{topic:'store'})).isError);
assert((await call('save_preferences',{style:'custom'},null)).isError);
assert((await call('production_context',{format:'explainer',scope:'concept',style:'custom',topic:'Test the sound of a jet engine'})).structuredContent.brief.includes('Stop before production'));
console.log('FrameLab contracts, resources, profile isolation and prompt tests passed');
