// Introduces players to a room that runs in its creator's browser. Once two browsers have found each other, the match goes straight between them and this server does nothing.
// If they can't reach each other, their messages are passed along here instead.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { findCode, MAX_ROOMS } from '../src/rooms.js';
const KEEP = 60000, FRIENDS = 24; // how long a room is kept when its creator's line to this server drops

export class Relay {
  constructor(hub) { this.hub = hub; this.hosts = new Map(); hub.taken = c => this.hosts.has(c); }
  connect(sock) {
    const line = Object.assign(new EventEmitter(), { send: t => sock.send(t), close: c => sock.close(c) }), say = m => sock.send(JSON.stringify(m)); this.hub.connect(line); let host = null, room = null, k = null, rate = 0, at = Date.now();
    sock.on('message', text => {
      if (!host && !room && !/"t":"(host|join)"/.test(text)) return line.emit('message', text);
      let m; try { m = JSON.parse(text); } catch { return; } if (!m || typeof m !== 'object') return;
      const n = Date.now(); rate = Math.max(0, rate - (n - at) * (host ? .6 : .15)) + 1; at = n; if (rate > (host ? 900 : 240)) return sock.close(1008);
      if (host) { // the creator's browser talks to one friend
        if (m.t === 'end') { this.end(host); return; } const p = host.peers.get(m.k); if (!p) return;
        if (m.t === 'sig') p.say({ t: 'sig', d: m.d }); else if (m.t === 'r' && typeof m.s === 'string') p.say({ t: 'r', s: m.s }); else if (m.t === 'bye') p.sock.close(1000); return;
      }
      if (room) { if (m.t === 'sig') room.say?.({ t: 'sig', k, d: m.d }); else if (m.t === 'r' && typeof m.s === 'string') room.say?.({ t: 'r', k, s: m.s }); return; }
      if (m.t === 'host') {
        const old = this.hosts.get(m.code), mine = old && old.key === m.key; if (!mine && this.hosts.size >= MAX_ROOMS) return say({ t: 'no', why: 'This server is full. Try again in a minute.' });
        const code = mine || (typeof m.code === 'string' && /^[A-Za-z0-9]{6}$/.test(m.code) && !old && !this.hub.rooms.has(m.code)) ? m.code : this.hub.code();
        host = mine ? old : { code, key: randomUUID(), peers: new Map() }; clearTimeout(host.timer); const was = host.sock; host.sock = sock; host.say = say; if (was && was !== sock) was.close(1000); sock.max = 65536; this.hosts.set(code, host); return say({ t: 'hosting', code, key: host.key });
      }
      const h = findCode(this.hosts, String(m.code || '')); if (!h) return line.emit('message', text);
      if (!h.say) return say({ t: 'no', why: 'The person who made this room is not connected right now.', later: true }); if (h.peers.size >= FRIENDS) return say({ t: 'no', why: 'That room is full. Eight players is the limit.' });
      room = h; k = randomUUID().slice(0, 8); h.peers.set(k, { sock, say }); say({ t: 'direct' });
    });
    sock.on('close', () => {
      line.emit('close'); if (room) { room.peers.delete(k); room.say?.({ t: 'bye', k }); }
      if (host && host.sock === sock) { host.sock = host.say = null; for (const p of [...host.peers.values()]) p.sock.close(1001); host.timer = setTimeout(() => this.end(host), KEEP); host.timer.unref?.(); }
    });
  }
  end(h) { clearTimeout(h.timer); if (this.hosts.get(h.code) === h) this.hosts.delete(h.code); for (const p of [...h.peers.values()]) p.sock.close(1000); }
}
