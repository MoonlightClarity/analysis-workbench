// Who may use the page and the tool: only someone who holds the key kept in the data folder.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const COOKIE = 'analysis-workbench';
const same = (given, expected) => {
  const a = Buffer.from(String(given ?? '')), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** The key of this data folder, made on first use. Every copy of the server that shares the folder shares it. */
export async function readKey(dataDir) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, 'key');
  await writeFile(file, randomBytes(24).toString('hex'), { flag: 'wx', mode: 0o600 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
  // Another copy may have made the file a moment ago and still be filling it.
  for (let attempt = 0; attempt < 20; attempt++) {
    const key = (await readFile(file, 'utf8')).trim();
    if (/^[0-9a-f]{48}$/.test(key)) return key;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`The key in ${file} is damaged. Delete that file and start again; your analyses are kept.`);
}

/** Proves that a server holds the key, without sending the key to whatever is listening there. */
export const proof = (key, nonce) => createHmac('sha256', key).update(String(nonce)).digest('hex');

/** Returns true when the request has been answered here. */
export function createGuard(key, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  return (request, response) => {
    const say = (status, body, headers = {}) => { response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers }).end(body); return true; };
    // A website cannot reach this server by pointing its own name at this computer.
    if (!hosts.includes(request.headers.host ?? '')) return say(403, 'Wrong address.');
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://workbench.local');
    if (pathname === '/hello') return say(200, proof(key, searchParams.get('nonce')));
    if (pathname === '/open' && same(searchParams.get('key'), key)) {
      const analysis = searchParams.get('analysis') ?? '';
      return say(302, '', { location: '/dashboard' + (/^[0-9a-f-]{36}$/.test(analysis) ? '#' + analysis : ''), 'set-cookie': `${COOKIE}=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` });
    }
    const cookie = (request.headers.cookie ?? '').split(/;\s*/).find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    if (!same(request.headers.authorization, `Bearer ${key}`) && !same(cookie, key)) return say(401, 'Open Analysis Workbench with the address your Agent gives you.');
    // Pages of other programs on this computer count as the same site, so only this page itself may change anything.
    const site = request.headers['sec-fetch-site'];
    if (request.method !== 'GET' && site && site !== 'same-origin') return say(403, 'Requests from other sites are refused.');
    return false;
  };
}
