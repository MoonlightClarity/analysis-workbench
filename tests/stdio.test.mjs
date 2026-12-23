import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { pluginRoot } from './helpers.mjs';

/** Start the server the way a coding app does. */
function session(t, dataDir) {
  const child = spawn(process.execPath, [join(pluginRoot, 'server/stdio.mjs')], { env: { ...process.env, ANALYSIS_WORKBENCH_DATA: dataDir }, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map(), ended = new Promise(resolve => child.on('exit', resolve));
  let id = 0, errors = '';
  child.stderr.on('data', data => { errors += data; });
  createInterface({ input: child.stdout }).on('line', line => { const reply = JSON.parse(line); waiting.get(reply.id)?.(reply); waiting.delete(reply.id); });
  const rpc = (method, params) => new Promise(resolve => { waiting.set(++id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const agent = async (action, input = {}) => (await rpc('tools/call', { name: 'analysis', arguments: { action, ...input } })).result;
  const close = () => { child.stdin.end(); return ended; };
  t.after(() => { child.kill(); return ended; });
  return { rpc, agent, close, kill: () => { child.kill('SIGKILL'); return ended; }, errors: () => errors };
}
const folder = async t => { const dir = await mkdtemp(join(tmpdir(), 'analysis-workbench-')); t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); return dir; };
const link = result => new URL(/http:\S+/.exec(result.content.at(-1).text)[0]);
const titles = result => result.content[0].text;

test('it answers over stdio and gives the user a link that opens the page', async t => {
  const one = session(t, await folder(t));
  const { result } = await one.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.match(result.instructions, /http:\/\/127\.0\.0\.1:\d+\/open\?key=/);
  assert.deepEqual((await one.rpc('tools/list')).result.tools.map(tool => tool.name), ['analysis']);
  const made = await one.agent('create', { title: 'Linked' }), { workspace } = JSON.parse(made.content[0].text);
  const opened = await fetch(link(made), { redirect: 'manual' });
  assert.equal(opened.status, 302);
  assert.equal(opened.headers.get('location'), '/dashboard#' + workspace);
  const cookie = opened.headers.get('set-cookie').split(';')[0];
  assert.match(await (await fetch(new URL('/dashboard', link(made)), { headers: { cookie } })).text(), /Analysis Workbench/);
  assert.equal(await one.close(), 0);
  assert.equal(one.errors(), '');
});

test('nothing is shown or changed without the key, from another address, or for another program', async t => {
  const dir = await folder(t), one = session(t, dir), page = link(await one.agent('list'));
  const status = (path, options = {}) => new Promise((resolve, reject) => request({ host: '127.0.0.1', port: page.port, path, ...options }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject).end(options.body));
  const key = (await readFile(join(dir, 'key'), 'utf8')).trim(), authorization = 'Bearer ' + key;
  assert.equal(page.searchParams.get('key'), key);
  for (const path of ['/dashboard', '/api/analysis', '/mcp/analysis-workbench', '/open?key=wrong']) assert.equal(await status(path), 401, path);
  assert.equal(await status('/api/analysis', { headers: { authorization } }), 200);
  assert.equal(await status('/api/analysis', { headers: { authorization, host: 'evil.example:' + page.port } }), 403);
  for (const site of ['cross-site', 'same-site']) assert.equal(await status('/api/analysis', { method: 'POST', body: '{"title":"No"}', headers: { authorization, 'sec-fetch-site': site } }), 403, site);
});

test('two sessions share one set of analyses, and the second takes over at the same address', async t => {
  const dir = await folder(t), first = session(t, dir);
  const address = link(await first.agent('list')).origin;
  const second = session(t, dir);
  assert.equal(link(await second.agent('create', { title: 'From the second' })).origin, address);
  assert.match(titles(await first.agent('list')), /From the second/);
  await first.kill();
  const after = await second.agent('list');
  assert.match(titles(after), /From the second/);
  assert.equal(link(after).origin, address);
});

test('sessions started at the same moment still agree on one server', async t => {
  const dir = await folder(t), all = Array.from({ length: 5 }, () => session(t, dir));
  const addresses = await Promise.all(all.map(async (one, i) => link(await one.agent('create', { title: 'Session ' + i })).origin));
  assert.equal(new Set(addresses).size, 1);
  for (let i = 0; i < 5; i++) assert.match(titles(await all[0].agent('list')), new RegExp('Session ' + i));
});
