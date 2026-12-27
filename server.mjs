// Mole's server: hands out the game's files and runs the online rooms. No dependencies, no database.
//   npm start            play with everybody on the same Wi-Fi
//   PORT=8080 npm start  another port (hosting services set this themselves)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { accept } from './net/ws.mjs';
import { Rooms, INTRO, run } from './net/rooms.mjs';
import { Relay } from './net/relay.mjs';
import { stayAwake } from './net/awake.mjs';

const root = fileURLToPath(new URL('.', import.meta.url)), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// The address friends on the same Wi-Fi can open. Real Wi-Fi and cable come before virtual adapters.
export function lanAddress(nets = networkInterfaces()) {
  const l = []; for (const [name, a] of Object.entries(nets)) for (const n of a || []) if ((n.family === 'IPv4' || n.family === 4) && !n.internal && !n.address.startsWith('169.254.')) l.push([/wi-?fi|wlan|wireless/i.test(name) ? 0 : /virtual|vethernet|vmware|vbox|docker|wsl|tailscale|zerotier|vpn|loopback/i.test(name) ? 3 : /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(n.address) ? 1 : 2, n.address]); return l.sort((a, b) => a[0] - b[0])[0]?.[1] || null;
}
export function startServer({ port = Number(process.env.PORT) || 5177, host = process.env.HOST || '0.0.0.0', lag = 0, intro = INTRO, site = process.env.RENDER_EXTERNAL_URL } = {}) { // site: the public address, which Render fills in by itself
  const hub = new Rooms({ intro, log: (...a) => console.log(...a) }), socks = new Set();
  const http = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path === '/awake') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end('awake'); }
      if (path === '/where') { const ip = site ? null : lanAddress(); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ lan: ip ? `http://${ip}:${http.address().port}` : null, direct: !!site })); }
      if (path === '/') path = '/index.html';
      const file = normalize(join(root, path)), rel = file.slice(root.length).split(sep), type = types[extname(file)];
      // Only the page, its style and the src folder. Never dotfiles, never the server's own code, never outside this folder.
      if (!file.startsWith(root) || !type || rel.some(p => p.startsWith('.')) || !(rel[0] === 'src' || (rel.length === 1 && ['index.html', 'style.css'].includes(rel[0])))) throw 0;
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      res.end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
  http.on('upgrade', (req, socket) => {
    socket.on('error', () => {}); if (new URL(req.url, 'http://x').pathname !== '/play' || socks.size > 400) return socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
    const s = accept(req, socket); if (!s) return; socks.add(s); s.on('close', () => socks.delete(s));
    if (lag) { const send = s.send.bind(s), emit = s.emit.bind(s); s.send = t => setTimeout(send, lag, t); s.emit = (k, ...a) => k === 'message' ? setTimeout(emit, lag, k, ...a) : emit(k, ...a); } // tests only: pretend the network is far away
    relay.connect(s);
  });
  const stop = run(hub), relay = new Relay(hub);
  const rest = stayAwake(site, hub), beat = setInterval(() => { const n = Date.now(); for (const s of socks) n - s.seen > 40000 ? s.close(1001) : s.ping(); }, 12000);
  return new Promise((ok, no) => { http.once('error', no); http.listen(port, host, () => ok({ http, hub, relay, port: http.address().port, close() { stop(); clearInterval(beat); rest(); for (const s of socks) s.close(1001); http.close(); } })); });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) startServer().then(s => {
  const site = process.env.RENDER_EXTERNAL_URL; if (site) return console.log(`Mole is running for everybody at ${site}`);
  const ip = lanAddress(); console.log(`Mole is running.\n  On this computer:      http://localhost:${s.port}`); if (ip) console.log(`  Friends on your Wi-Fi: http://${ip}:${s.port}`);
}, e => { console.error(e.code === 'EADDRINUSE' ? 'Mole is already running on this port. Close the other one first.' : e.message); process.exitCode = 1; });
