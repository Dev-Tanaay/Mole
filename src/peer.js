// Straight lines between browsers. Both classes look like a WebSocket to the rest of the game.
//  - HostPort: you made the room, it runs on your computer (host.js) and friends connect to you.
//  - PlayerPort: you join. If the room runs in a friend's browser, dial it; if that fails within a few seconds, the server passes messages along.
export const ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] }, FULL = 262144;
const url = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/play`, parse = t => { try { return JSON.parse(t); } catch { return {}; } };
export const canHost = () => typeof RTCPeerConnection === 'function' && typeof Worker === 'function';
const thread = () => new Worker(new URL('./host.js', import.meta.url), { type: 'module' });

function connection(RTC, tell, lost) { // one direct line, whoever starts it
  const pc = new RTC(ICE), early = []; let t = 0, over = false; const end = () => { if (!over) { over = true; clearTimeout(t); lost(); } };
  pc.onicecandidate = e => { if (e.candidate) tell({ c: e.candidate.toJSON?.() ?? e.candidate }); };
  pc.onconnectionstatechange = () => { clearTimeout(t); const s = pc.connectionState; if (s === 'failed' || s === 'closed') end(); else if (s === 'disconnected') t = setTimeout(end, 6000); };
  return { pc, close() { over = true; clearTimeout(t); pc.close(); }, async hear(d) {
    try { if (d?.sdp) { await pc.setRemoteDescription(d); if (d.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); tell({ type: 'answer', sdp: pc.localDescription.sdp }); } for (const c of early.splice(0)) await pc.addIceCandidate(c); } else if (d?.c) { if (pc.remoteDescription) await pc.addIceCandidate(d.c); else if (early.length < 60) early.push(d.c); } } catch {} // a bad address is not the end, others may work
  } };
}

export class PlayerPort {
  constructor({ ws = new WebSocket(url()), RTC = globalThis.RTCPeerConnection, wait = 5000 } = {}) {
    this.ws = ws; this.via = 'server'; this.queue = []; this.join = null; ws.onopen = () => this.onopen?.(); ws.onclose = () => { if (this.via !== 'direct') this.end(); };
    ws.onmessage = e => { if (this.via === 'direct') return; if (this.via === 'server') { if (e.data !== '{"t":"direct"}') return this.onmessage?.(e); return this.dial(RTC, wait); } const m = parse(e.data); if (m.t === 'sig') this.line?.hear(m.d); else if (m.t === 'r') this.onmessage?.({ data: m.s }); else if (m.t === 'no') this.onmessage?.(e); };
    this.bye = () => this.close(); globalThis.addEventListener?.('pagehide', this.bye);
  }
  get readyState() { return this.dead ? 3 : this.via === 'direct' ? 1 : this.ws.readyState; }
  async dial(RTC, wait) {
    this.via = 'dialing'; const pass = t => { if (this.via !== 'dialing') return; this.via = t; clearTimeout(this.timer); if (this.join) this.send(this.join); for (const q of this.queue.splice(0)) this.send(q); };
    const relay = () => { if (this.via !== 'dialing') return; this.line?.close(); this.line = null; pass('relay'); }; if (!RTC) return relay(); this.timer = setTimeout(relay, wait);
    try {
      const l = this.line = connection(RTC, d => this.ws.readyState === 1 && this.ws.send(JSON.stringify({ t: 'sig', d })), () => this.via === 'direct' ? this.end() : relay()), dc = this.dc = l.pc.createDataChannel('mole');
      dc.onopen = () => { if (this.via === 'dialing') pass('direct'); }; dc.onmessage = e => { if (this.ws.readyState === 1) this.ws.close(); this.onmessage?.(e); }; // the server is let go only once the room has answered
      dc.onclose = () => { if (this.via === 'direct') this.end(); };
      const o = await l.pc.createOffer(); await l.pc.setLocalDescription(o); this.ws.send(JSON.stringify({ t: 'sig', d: { type: 'offer', sdp: l.pc.localDescription.sdp } }));
    } catch { relay(); }
  }
  send(t) { if (this.via === 'server') { if (/"t":"join"/.test(t)) this.join = t; this.ws.send(t); } else if (this.via === 'dialing') { if (!/"t":"p"/.test(t)) this.queue.push(t); } else if (this.via === 'relay') this.ws.send(JSON.stringify({ t: 'r', s: t })); else if (this.dc.readyState === 'open') { if (this.dc.bufferedAmount > FULL) this.close(); else this.dc.send(t); } }
  end() { if (this.dead) return; this.dead = true; clearTimeout(this.timer); globalThis.removeEventListener?.('pagehide', this.bye); this.line?.close(); this.ws.close(); this.onclose?.(); }
  close() { this.end(); }
}

export class HostPort {
  constructor({ connect = () => new WebSocket(url()), RTC = globalThis.RTCPeerConnection, spawn = thread, again = 2500 } = {}) {
    Object.assign(this, { connect, RTC, spawn, again }); this.hosting = true; this.readyState = 0; this.friends = new Map(); this.dial(); this.bye = () => this.close(); globalThis.addEventListener?.('pagehide', this.bye);
  }
  dial() { // the line to the server is only needed for friends who still have to find us: if it drops, the match goes on
    const ws = this.ws = this.connect(); ws.onopen = () => ws.send(JSON.stringify({ t: 'host', code: this.code, key: this.key }));
    ws.onclose = () => { if (this.ws !== ws || this.dead) return; for (const [k, f] of this.friends) if (f.via !== 'direct' && f.dc?.readyState !== 'open') this.drop(k); if (!this.code) return this.close(); this.retry = setTimeout(() => this.dial(), this.again); };
    ws.onmessage = e => {
      const m = parse(e.data), k = m.k; if (m.t === 'no' && !this.code) { this.onmessage?.(e); return this.close(); }
      if (m.t === 'hosting') { this.key = m.key; if (!this.code) { this.code = m.code; this.start(); } return; } if (typeof k !== 'string') return;
      if (m.t === 'bye') { const f = this.friends.get(k); if (f && f.via !== 'direct' && f.dc?.readyState !== 'open') this.drop(k); return; } const f = this.friend(k);
      if (m.t === 'sig') { f.line ??= this.answer(k, f); f.line?.hear(m.d); } else if (m.t === 'r' && typeof m.s === 'string') { f.via = 'relay'; this.room.postMessage([k, m.s]); }
    };
  }
  friend(k) { let f = this.friends.get(k); if (!f) this.friends.set(k, f = { via: null }); return f; }
  answer(k, f) {
    if (!this.RTC) return null; const l = connection(this.RTC, d => this.tell({ t: 'sig', k, d }), () => { if (f.via !== 'relay') this.drop(k); });
    l.pc.ondatachannel = ({ channel: dc }) => { if (f.dc) return; f.dc = dc; dc.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > 4096) return this.drop(k); f.via = 'direct'; this.room.postMessage([k, e.data]); }; dc.onclose = () => { if (f.via === 'direct') this.drop(k); }; }; return l;
  }
  start() {
    const w = this.room = this.spawn(); w.onerror = () => this.close(); w.onmessage = ({ data: [k, t] }) => {
      if (k === 'ready') { this.readyState = 1; return this.onopen?.(); } if (k === 0) return t === null ? this.close() : this.onmessage?.({ data: t });
      const f = this.friends.get(k); if (!f) return; if (t === null) return this.drop(k, true); if (f.via === 'relay') this.tell({ t: 'r', k, s: t }); else if (f.dc?.readyState === 'open') { if (f.dc.bufferedAmount > FULL) this.drop(k); else f.dc.send(t); }
    }; w.postMessage(['code', this.code]);
  }
  tell(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  drop(k, told) { const f = this.friends.get(k); if (!f) return; this.friends.delete(k); if (f.via === 'relay') this.tell({ t: 'bye', k }); f.line?.close(); if (!told) this.room?.postMessage([k, null]); }
  send(t) { if (this.readyState === 1) this.room.postMessage([0, t]); }
  close() { if (this.dead) return; this.dead = true; this.readyState = 3; clearTimeout(this.retry); globalThis.removeEventListener?.('pagehide', this.bye); this.tell({ t: 'end' }); this.ws.close(); for (const f of this.friends.values()) f.line?.close(); this.friends.clear(); this.room?.terminate(); this.onclose?.(); }
}
