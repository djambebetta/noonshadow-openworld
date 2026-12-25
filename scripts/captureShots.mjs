// Zero-dependency Node 24 CDP screenshot capture & error verifier for NOONSHADOW
// Usage: node scripts/captureShots.mjs [outDir] [shotFilter...]
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = fileURLToPath(new URL('..', import.meta.url));
const gameDir = join(here, 'game');
const outDir = process.argv[2] || join(here, 'screenshots');
const only = process.argv.slice(3);

const SHOTS = [
  { name: '1-cover.jpg', query: '?shot=cover' },
  { name: '2-onfoot.jpg', query: '?shot=onfoot' },
  { name: '3-atlas.jpg', query: '?shot=atlas' },
  { name: '4-dusk.jpg', query: '?shot=dusk' },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const MAX_BYTES = 250 * 1024;

const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.\/)+/, '');
  if (p === '/' || p === '\\') p = '/index.html';
  try {
    const body = await readFile(join(gameDir, p));
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

// Launch headless Chrome with SwiftShader WebGL and CDP
const cdpPort = 9222 + Math.floor(Math.random() * 500);
const chrome = spawn('/usr/bin/google-chrome', [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--window-size=1280,800',
  `--remote-debugging-port=${cdpPort}`,
  '--user-data-dir=/tmp/ow-chrome-profile-' + process.pid,
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

// Wait for CDP endpoint
let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
    const list = await r.json();
    const target = list.find(t => t.type === 'page');
    if (target?.webSocketDebuggerUrl) { wsUrl = target.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise(r => setTimeout(r, 200));
}
if (!wsUrl) { chrome.kill(); server.close(); throw new Error('Chrome CDP failed to start'); }

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let msgId = 1;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error)));
    else res(m.result);
  } else if (m.method) {
    events.push(m);
  }
};
function send(method, params = {}) {
  const id = msgId++;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

await mkdir(outDir, { recursive: true });
let failed = false;

for (const shot of SHOTS) {
  if (only.length && !only.some(o => shot.query.includes(o) || shot.name.includes(o))) continue;
  events.length = 0;
  const t0 = Date.now();
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/${shot.query}` });

  // Wait for window.__shotReady === true (up to 60s)
  let ready = false;
  for (let i = 0; i < 300; i++) {
    try {
      const ev = await send('Runtime.evaluate', { expression: 'Boolean(window.__shotReady)', returnByValue: true });
      if (ev?.result?.value === true) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  await new Promise(r => setTimeout(r, 300));

  const errors = [];
  if (!ready) errors.push('timed out waiting for window.__shotReady');
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + (e.params?.exceptionDetails?.exception?.description || e.params?.exceptionDetails?.text || 'unknown'));
    } else if (e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error') {
      errors.push('console.error: ' + (e.params?.args || []).map(a => a.value ?? a.description).join(' '));
    } else if (e.method === 'Network.requestWillBeSent') {
      const u = e.params?.request?.url || '';
      if (u && !u.startsWith(`http://127.0.0.1:${port}`) && !u.startsWith('data:') && !u.startsWith('about:')) {
        errors.push('external network: ' + u);
      }
    }
  }

  let quality = 88, buf;
  for (; quality >= 40; quality -= 6) {
    const cap = await send('Page.captureScreenshot', { format: 'jpeg', quality });
    buf = Buffer.from(cap.data, 'base64');
    if (buf.length <= MAX_BYTES) break;
  }
  await writeFile(join(outDir, shot.name), buf);
  console.log(`${shot.name}: ${buf.length} bytes (q=${quality}) in ${Date.now() - t0}ms${errors.length ? ' ERRORS: ' + errors.join('; ') : ' OK'}`);
  if (errors.length) failed = true;
}

ws.close();
chrome.kill();
server.close();
if (failed) process.exit(1);
