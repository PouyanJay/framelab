/**
 * Exercise the production service with isolated SQLite data. The chat host,
 * voice playback and Google sign-in are deliberately outside this test.
 * Run from any directory with Node 22.13 or newer.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { namedVoices } from "../studio/worker/creative.mjs";
import { serve } from "../studio/worker/server.mjs";

const file = (path) => new URL("../" + path, import.meta.url);
const read = (path) => readFileSync(file(path), "utf8");
const pkg = JSON.parse(read("plugin/plugin.json"));
const plugin = pkg.extensions["com.openai"];
const cases = plugin.review.test_cases;
const connection = JSON.parse(read("plugin/mcp.json")).mcpServers.framelab;
assert.equal(cases.positive.length, 5);
assert.equal(cases.negative.length, 3);
assert(!pkg.apps && !plugin.apps);
assert.equal(connection.extensions["com.openai"].auth.type, "oauth");
assert.equal(new URL(connection.url).protocol, "https:");

for (const field of ["logo", "logoDark", "composerIcon", "composerIconDark"]) {
  const asset = plugin.interface[field];
  assert.match(asset, /^\.\/assets\/[a-z0-9-]+\.png$/);
  const img = readFileSync(file("plugin/" + asset));
  assert.equal(img.toString("ascii", 1, 4), "PNG");
  assert.equal(img.readUInt32BE(16), img.readUInt32BE(20));
  assert(img.readUInt32BE(16) >= 256 && img.length < 5 * 1024 ** 2);
}
for (const path of ["", "support/", "privacy/", "terms/"]) {
  const page = read("website/" + path + "index.html");
  assert(page.includes("FrameLab"));
  for (const [, asset] of page.matchAll(/(?:src|href)="\/(?!\/)([^"#?]*)/g)) {
    if (!asset || asset.endsWith("/")) continue;
    assert(readFileSync(file("website/" + asset)).length > 0);
  }
}

const db = new DatabaseSync(":memory:");
const migrations = readdirSync(file("studio/drizzle/")).filter(f => f.endsWith(".sql")).sort();
for (const name of migrations) db.exec(read("studio/drizzle/" + name));

// Expose just the D1 operations used in worker/server.mjs.
const binding = {
  prepare(query) {
    const stmt = db.prepare(query);
    return {
      bind(...values) {
        return {
          first: () => stmt.get(...values),
          all: () => ({ results: stmt.all(...values) }),
          run: () => ({ meta: { changes: stmt.run(...values).changes } }),
        };
      },
    };
  },
};
const panel = read("studio/worker/panel.html");
const logic = read("studio/worker/creative.mjs");
const assets = { sounds: read("studio/worker/voices.txt"), art: read("studio/worker/banner.txt") };
async function rpc(method, params, owner = "demo") {
  const req = new Request("https://test.invalid/mcp", {
    method: "POST",
    headers: owner ? { "oai-authenticated-user-id": owner } : {},
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await (await serve(req, binding, panel, logic, assets)).json();
  assert(!data.error, JSON.stringify(data.error));
  return data.result;
}
const calls = [];
async function invoke(name, args = {}, owner) {
  calls.push(name);
  const result = await rpc("tools/call", { name, arguments: args }, owner);
  assert(!result.isError, result.content[0].text);
  return result.structuredContent;
}
function verifyCase(number) {
  const expected = cases.positive[number - 1].tools_triggered.split(/,\s*/);
  assert.deepEqual(calls, expected);
  console.log("PASS", number, calls.join(" → "));
  calls.length = 0;
}
const ref = ({ id, updated }) => ({ id, updated });
const init = await rpc("server/discover");
assert.equal(init.serverInfo.version, pkg.version);
const tools = (await rpc("tools/list")).tools;
assert.equal(tools.length, panel.includes('id="templates"') ? 12 : 9);
for (const { name } of tools) {
  const result = await rpc("tools/call", { name, arguments: {} }, null);
  assert(result.isError);
}

const studio = await invoke("show_studio", { topic: "A city in the rain", tab: "voice" });
assert.equal(studio.tab, "voice");
assert.match(studio.topic, /rain/);
const sounds = JSON.parse(assets.sounds);
assert.deepEqual(Object.keys(sounds).sort(), Object.keys(namedVoices).sort());
assert.equal(new Set(Object.values(sounds)).size, 9);
const resource = tools.find(t => t.name === "show_studio")._meta.ui.resourceUri;
const widget = (await rpc("resources/read", { uri: resource })).contents[0];
for (const sound of Object.values(sounds)) assert(widget.text.includes(sound));
verifyCase(1);

const result = await invoke("production_context", {
  topic: "A paper plane", format: "short", voice: "silent", framing: "9:16", fps: "60",
});
for (const text of ["9:16", "60 fps", "Silent narration"]) assert(result.brief.includes(text));
verifyCase(2);

const defaults = { resolution: "1440p", fps: "24", rate: 0.6 };
assert((await invoke("save_preferences", defaults)).saved);
const back = (await invoke("production_context")).preferences;
for (const [key, value] of Object.entries(defaults)) assert.equal(back[key], value);
assert.notEqual(back.voice, "silent");
verifyCase(3);

const draft = (await invoke("create_job", {
  title: "Rain on Glass", topic: "How rain bends light", visibility: "private",
})).job;
const jobs = (await invoke("list_jobs")).jobs;
assert.equal(jobs.length, 1);
assert.equal(jobs[0].id, draft.id);
assert.equal(jobs[0].preferences.visibility, "private");
assert.equal(jobs[0].state, "draft");
assert.equal(jobs[0].video, null);
verifyCase(4);

const test = (await invoke("create_job", { title: "Test flight" })).job;
calls.length = 0; // The fixture is separate from the actions under test.
const matches = (await invoke("list_jobs")).jobs.filter(job => job.preferences.title === "Test flight");
assert.equal(matches.length, 1);
assert.equal(matches[0].id, test.id);
const paused = (await invoke("update_job", { ...ref(matches[0]), state: "paused" })).job;
assert.equal(paused.state, "paused");
assert.notEqual(paused.updated, test.updated);
assert((await invoke("remove_job", ref(paused))).removed);
const after = (await invoke("list_jobs")).jobs;
assert.equal(after.length, 1);
assert.equal(after[0].id, draft.id);
verifyCase(5);

assert.equal((await invoke("list_jobs", {}, "second-user")).jobs.length, 0);
assert.equal((await invoke("production_context", {}, "second-user")).preferences.resolution, "1080p");
const denied = await rpc("tools/call", {
  name: "update_job", arguments: { ...ref(draft), state: "paused" },
}, "second-user");
assert(denied.isError);
assert.equal((await invoke("list_jobs")).jobs[0].state, "draft");
db.close();
console.log("PASS account isolation, public assets and package consistency");
console.log("Run voice playback and all eight conversation cases in the target host before review.");
