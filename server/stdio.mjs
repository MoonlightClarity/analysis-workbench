// What the coding app starts. It speaks MCP over stdin and stdout, and serves the page on this computer only.
// Several apps or sessions can run at once: the first one serves, the others pass their calls on to it, and when it
// stops one of them takes over at the same address. So there is one set of analyses, and one page that shows them.
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createGuard, proof, readKey } from './access.mjs';
import { start } from './server.mjs';

const HOST = '127.0.0.1';
const PORTS = [47613, 38613, 29613, 20613]; // far apart, because Windows reserves ports in blocks
const pluginRoot = fileURLToPath(new URL('..', import.meta.url));
const dataDir = process.env.ANALYSIS_WORKBENCH_DATA || join(homedir(), '.analysis-workbench');
const logger = { info() {}, error: (event, details) => process.stderr.write(`${event} ${JSON.stringify(details ?? {})}\n`) };

const stopping = new AbortController();
let key = '', app = null, connecting = null;

/** Whether the server on this port is another copy that uses the same data folder. */
async function isOurs(port) {
  const nonce = randomUUID();
  const answer = await fetch(`http://${HOST}:${port}/hello?nonce=${nonce}`, { signal: AbortSignal.timeout(1000), redirect: 'error' })
    .then(response => response.text()).catch(() => '');
  return answer === proof(key, nonce);
}

async function connect() {
  key ||= await readKey(dataDir);
  for (const port of PORTS) if (await isOurs(port)) return follow(port);
  for (const port of PORTS) {
    try {
      app = await start({ pluginRoot, dataDir, listen: { host: HOST, port }, logger, signal: stopping.signal, guard: createGuard(key, port) });
      return port;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' && error.code !== 'EACCES') throw error;
      if (await isOurs(port)) return follow(port); // another copy was a moment faster
    }
  }
  throw new Error(`Ports ${PORTS.join(', ')} are all in use by other programs. Free one of them and start again.`);
}

/** Use the copy on this port, and take its place when it stops, so an open page keeps working. */
function follow(port) {
  (async () => {
    try {
      const response = await fetch(`http://${HOST}:${port}/api/events`, { headers: { authorization: `Bearer ${key}` }, signal: stopping.signal });
      for await (const _ of response.body); // eslint-disable-line no-empty
    } catch { /* it stopped */ }
    connecting = null;
    if (!stopping.signal.aborted) connection().catch(error => logger.error('analysis.connect.failed', { message: error.message }));
  })();
  return port;
}

const connection = () => connecting ??= connect().catch(error => { connecting = null; throw error; });

async function ask(message, again = true) {
  const port = await connection();
  let response;
  try {
    response = await fetch(`http://${HOST}:${port}/mcp/analysis-workbench`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(message), signal: stopping.signal });
  } catch (error) {
    // Refused means nothing was sent, so it is safe to send again. Anything else may have been carried out already.
    if (error?.cause?.code !== 'ECONNREFUSED' || !again) throw new Error('The connection was lost during this call. Use open to see whether it was saved before sending it again.');
    connecting = null;
    return ask(message, false);
  }
  return response.status === 202 ? undefined : withPage(message, await response.json(), port);
}

/** Tells the Agent where the user can watch. */
function withPage(message, reply, port) {
  const page = analysis => `http://${HOST}:${port}/open?key=${key}${analysis ? '&analysis=' + analysis : ''}`;
  if (message.method === 'initialize' && reply.result) reply.result.instructions += ` The user watches and edits at ${page()} on this computer; give them that link when an analysis starts.`;
  if (message.method === 'tools/call' && reply.result && !reply.result.isError && ['list', 'create'].includes(message.params?.arguments?.action)) {
    let made;
    try { made = JSON.parse(reply.result.content[0].text).workspace; } catch { /* list has none */ }
    reply.result.content.push({ type: 'text', text: `The user can watch and edit ${made ? 'this analysis' : 'the analyses'} at ${page(made)}` });
  }
  return reply;
}

const send = value => { if (value) process.stdout.write(JSON.stringify(value) + '\n'); };

async function receive(line) {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'The message is not valid JSON.' } }); }
  try {
    send(await ask(message));
  } catch (error) {
    if (stopping.signal.aborted || message?.id === undefined) return;
    send({ jsonrpc: '2.0', id: message.id, ...(message.method === 'tools/call' ? { result: { isError: true, content: [{ type: 'text', text: error.message }] } } : { error: { code: -32603, message: error.message } }) });
  }
}

const open = new Set();
const input = createInterface({ input: process.stdin });
input.on('line', line => { const work = receive(line).finally(() => open.delete(work)); open.add(work); });

let ending = false;
async function stop() {
  if (ending) return;
  ending = true;
  await Promise.race([Promise.allSettled(open), new Promise(resolve => setTimeout(resolve, 1500))]);
  stopping.abort();
  await app?.dispose();
  process.exit(0);
}
input.on('close', stop);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);
process.stdout.on('error', stop);

connection().catch(error => logger.error('analysis.connect.failed', { message: error.message }));
