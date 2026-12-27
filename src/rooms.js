// Rooms, lobbies and online matches. Everything lives in memory: no database, nothing stored.
// Runs on the server for play on one Wi-Fi, and in the room creator's own browser for play over the internet (see host.js).
import { Sim } from './sim.js';
import { dist, clamp, angDiff } from './math.js';
import { CAST, HUNTERS, castById, cleanExtras } from './cast.js';
import { packChar, packZone, packMine, CODE, cleanName, TICK, SNAP, lane } from './proto.js';
export const MAX_PLAYERS = 8, MAX_ROOMS = 200, HOLD = 25000, INTRO = 7000, RESULTS = 20000; // a dropped player's seat is kept this long
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : null;
const HIDER_ONLY = new Set(['secret']), BLIND = new Set(['whistle', 'stab', 'stabfail', 'peel', 'buzz', 'pick', 'jailbreak']), CAUGHT = new Set(['gotcha', 'grab', 'jailed', 'escape', 'assassin']);

const randomInt = n => { const a = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= top); return a[0] % n; }, randomUUID = () => crypto.randomUUID();
export const findCode = (rooms, code) => { if (!CODE.test(code)) return null; if (rooms.has(code)) return rooms.get(code); const l = [...rooms.keys()].filter(c => c.toLowerCase() === code.toLowerCase()); return l.length === 1 ? rooms.get(l[0]) : null; }; // forgiving about capitals
export function run(hub) { // keeps the matches going. Hardly any work while nobody plays
  let loop, soon = false, on = true; const turn = () => { if (!on) return; soon = false; clearTimeout(loop); hub.step(); loop = setTimeout(turn, hub.live ? Math.max(4, hub.due() / 2) : 500); };
  hub.wake = () => { if (!soon) { soon = true; setTimeout(() => soon && turn(), 0); } }; turn(); return () => { on = false; clearTimeout(loop); };
}

export class Rooms {
  constructor({ now = () => performance.now(), log = () => {}, intro = 0 } = {}) { this.intro = intro; this.rooms = new Map(); this.now = now; this.log = log; }
  code() { let c; do c = Array.from({ length: 6 }, () => ABC[randomInt(ABC.length)]).join(''); while (this.rooms.has(c) || this.taken?.(c)); return c; }
  find(code) { return findCode(this.rooms, code); }
  // A connection is anything with send(text), close() and message/close events
  connect(sock) {
    const me = { sock, room: null, id: null, rate: 0, at: this.now(), tries: 0 };
    sock.on('message', t => { const n = this.now(); me.rate = Math.max(0, me.rate - (n - me.at) * .15) + 1; me.at = n; if (me.rate > 240) return sock.close(1008); let m; try { m = JSON.parse(t); } catch { return; } if (!m || typeof m !== 'object') return; try { this.handle(me, m); } catch (e) { this.log('bad message', e.message); } });
    sock.on('close', () => { if (me.p && me.p.me === me) me.room.drop(me.p); });
  }
  say(me, m) { me.sock.send(JSON.stringify(m)); }
  handle(me, m) {
    if (m.t === 'p') { if (me.p) me.p.fast = lane(me.p.fast, m.r); return this.say(me, { t: 'p', c: m.c }); }
    if (me.room) return me.room.handle(me.p, m);
    if (m.t === 'create') { if (this.rooms.size >= MAX_ROOMS) return this.say(me, { t: 'no', why: 'This server is full. Try again in a minute.' }); const r = new Room(this, this.code()); this.rooms.set(r.code, r); r.join(me, m); }
    else if (m.t === 'join') {
      if (++me.tries > 12) return me.sock.close(1008);
      const r = this.find(String(m.code || '')); if (!r) return this.say(me, { t: 'no', gone: true, why: 'No room with that code. Check the letters, including capitals.' });
      const back = m.token && r.players.find(p => p.token === m.token); if (back) return r.rejoin(me, back);
      if (r.players.length >= MAX_PLAYERS) return this.say(me, { t: 'no', why: 'That room is full. Eight players is the limit.' }); r.join(me, m);
    }
  }
  step() { const n = this.now(); for (const r of this.rooms.values()) r.step(n); }
  wake() {} // the server sets this: step right now instead of at the next turn
  due() { const n = this.now(); let d = 1000 / 60; for (const r of this.rooms.values()) if (r.sim && !r.introAt) d = Math.min(d, (TICK - r.acc) * 1000 - (n - r.last)); return d; } // ms until somebody's next step. Waiting half of it each time is exact even with coarse timers
  get live() { for (const r of this.rooms.values()) if (r.sim) return true; return false; }
}

export class Room {
  constructor(hub, code) { this.hub = hub; this.code = code; this.players = []; this.extras = cleanExtras({}); this.hunter = null; this.bots = true; this.sim = null; this.round = 0; this.last = hub.now(); }
  join(me, m) {
    const name = this.unique(m.name);
    const p = { id: this.nid = (this.nid || 0) + 1, token: randomUUID(), name, cast: castById(m.cast)?.id || CAST[0].id, cast2: HUNTERS.some(h => h.id === m.cast2) ? m.cast2 : 'buck', points: 0, wins: 0, hunts: 0, me, on: true, char: null }; me.room = this; me.p = p; this.players.push(p);
    p.host = this.players.length === 1; this.send(p, { t: 'hi', id: p.id, token: p.token, code: this.code }); this.lobby(); if (this.busy) this.send(p, { t: 'wait' });
  }
  unique(v, self) { let name = cleanName(v) || 'Player', n = 2; const base = name; while (this.players.some(p => p !== self && p.name === name)) name = `${base.slice(0, 11)} ${n++}`; return name; }
  rejoin(me, p) { const old = p.me; p.me = me; me.room = this; me.p = p; p.on = true; p.gone = 0; if (old && old !== me) { old.p = null; old.sock.close(1000); } this.send(p, { t: 'hi', id: p.id, token: p.token, code: this.code }); this.lobby(); if (this.sim && p.char) { if (p.char.pid === null || p.char.pid === undefined) this.sim.seat(p.char, { pid: p.id, name: p.name }); this.sim.moved(p.char); if (this.introAt) this.poster(p); else this.begin(p); } }
  drop(p, left = false) {
    p.on = false; p.gone = this.hub.now(); if (this.sim && p.char) this.sim.unseat(p.char);
    if (left || !this.sim) this.remove(p); else this.lobby();
  }
  remove(p) { this.players = this.players.filter(o => o !== p); if (!this.players.some(o => o.on)) { if (!this.players.length) this.hub.rooms.delete(this.code); return; } if (p.host) { p.host = false; (this.players.find(o => o.on) || this.players[0]).host = true; } this.lobby(); }
  send(p, m) { if (p.on) p.me.sock.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  all(m) { const s = JSON.stringify(m); for (const p of this.players) this.send(p, s); }
  lobby() { this.all({ t: 'room', code: this.code, hunter: this.seat()?.id ?? null, playing: this.busy, round: this.round, players: this.players.map(p => ({ id: p.id, name: p.name, host: !!p.host, on: p.on, points: p.points, wins: p.wins, cast2: p.cast2 })) }); } // characters stay secret on purpose
  handle(p, m) {
    if (m.t === 'leave') { const me = p.me; this.drop(p, true); me.room = me.p = null; return; }
    if (m.t === 'me') { if (castById(m.cast)) p.cast = m.cast; if (HUNTERS.some(h => h.id === m.cast2)) p.cast2 = m.cast2; return this.busy ? undefined : this.lobby(); }
    if (m.t === 'side' && !this.busy) { // one hunter seat: first come, first served
      const h = this.seat(); if (m.side === 'hunter') { if (h && h !== p) return this.send(p, { t: 'no', why: `${h.name} is already the hunter.` }); this.hunter = p.id; } else if (h === p) this.hunter = null; return this.lobby();
    }
    if (m.t === 'name' && !this.busy) { if (cleanName(m.name)) p.name = this.unique(m.name, p); return this.lobby(); }
    if (m.t === 'chat') return this.chat(p, m.text);
    if (m.t === 'start' && p.host && !this.busy) { if (this.sim) this.finish(); return this.start(p); } // after a match the host can go straight on
    if (this.sim && p.char && p.char.pid === p.id) { if (m.t === 'i') this.input(p, m); else if (m.t === 'a') this.act(p, m); }
  }
  seat() { return this.players.find(p => p.id === this.hunter && p.on) || null; }
  chat(p, v) { // for the lobby and the results; nobody can whisper secrets during a match
    const text = String(v ?? '').replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90), n = this.hub.now(); if (!text || n - (p.said || -1e9) < 400) return; p.said = n;
    const m = { t: 'chat', id: p.id, name: p.name, text }; if (!this.busy) this.all(m); else if (!p.char) for (const o of this.players) if (!o.char) this.send(o, m);
  }
  get busy() { return !!this.sim && !this.ended; } // once a match is decided the room is open again, even while the results are still up
  finish() { this.sim = null; this.ended = this.introAt = 0; for (const p of this.players) p.char = null; }
  start(by) {
    const on = this.players.filter(p => p.on); if (on.length < 2 && !this.bots) return this.send(by, { t: 'no', why: 'You need at least one friend.' });
    const some = on.length > 1 ? on.filter(p => p.id !== this.last_) : on, few = Math.min(...some.map(p => p.hunts)), l = some.filter(p => p.hunts === few), h = this.seat() || (on.length > 1 ? l[randomInt(l.length)] : null); if (h) { this.last_ = h.id; h.hunts++; } // alone and not a hunter: a bot hunts you. Otherwise, nobody took the seat: draw whoever hunted least, never the same person twice running
    const sim = this.sim = new Sim({ players: on.map(p => ({ pid: p.id, name: p.name, cast: p.cast, cast2: p.cast2, hunter: p === h })), hiders: this.bots ? Math.max(3, on.length - (h ? 1 : 0)) : on.length - 1, seed: randomInt(2 ** 31), extras: this.extras });
    for (const p of this.players) p.char = sim.chars.find(c => c.pid === p.id) || null;
    this.round++; this.acc = 0; this.last = this.hub.now(); this.tick = this.sent = this.slow = 0; this.lanes = {}; this.ev = []; this.hist = []; this.ended = 0; this.tally = new Map(); this.told = false; this.shooter = null; this.introAt = this.hub.intro ? this.last + this.hub.intro : 0; for (const p of on) this.introAt ? this.poster(p) : this.begin(p); this.lobby(); this.hub.wake();
  }
  // The team poster before a match. Moles see each other as they are; the hunter only gets shadows with names
  poster(p) {
    const s = this.sim, me = p.char; if (!me) return; let n = 0; const mole = me.role === 'hider', crew = [s.hunter, ...s.chars.filter(c => c.role === 'hider').sort((a, b) => (a.pid || 99) - (b.pid || 99))].map(c => ({ n: c.name || 'Bot ' + ++n, r: c.role, me: c === me, look: mole || c.role === 'hunter' ? { id: c.look.id, top: c.look.top } : null }));
    this.send(p, { t: 'poster', ms: Math.max(0, Math.round(this.introAt - this.hub.now())), of: this.hub.intro, round: this.round, role: me.role, crew });
  }
  // Each player is told only what their side may know. A hunter's browser never learns who the moles are.
  begin(p) {
    const s = this.sim, me = p.char; if (!me) return; p.lane = null; p.ev = []; const mole = me.role === 'hider';
    this.send(p, { t: 'start', size: s.world.size, me: me.id, role: me.role, extras: s.fx, at: s.t, hiders: s.chars.filter(c => c.role === 'hider').length, chars: s.chars.map(c => ({ r: c.role === 'hunter' ? 'hunter' : c === me ? me.role : mole && c.role === 'hider' ? 'hider' : 'staff', n: c.role === 'hunter' || (mole && c.role === 'hider') ? c.name || 'Bot ' + (s.chars.filter(o => !o.name && o.id <= c.id && o.role !== 'npc').length) : null, l: { id: c.look.id, top: c.look.top, shirt: c.look.shirt, tie: c.look.tie }, x: Math.round(c.x * 100) / 100, z: Math.round(c.z * 100) / 100 })) });
  }
  input(p, m) {
    const c = p.char, v = m.d; if (!Array.isArray(v) || v.length < 9) return; const ep = v[0], x = num(v[1], -60, 60), z = num(v[2], -60, 60), yaw = num(v[3], -1e4, 1e4), aim = num(v[4], -1e4, 1e4), mx = num(v[5], -1, 1), mz = num(v[6], -1, 1); if ([x, z, yaw, aim, mx, mz].includes(null)) return;
    const l = Math.max(1, Math.hypot(mx, mz)); c.mx = mx / l; c.mz = mz / l; c.aimYaw = aim; c.run = !!v[7]; const gun = !!v[8] && c.state === 'free' && !c.carry && c.stun <= 0 && !c.stab; if (gun && !c.gun) this.sim.emit('draw', { id: c.id, x: c.x, z: c.z }); c.gun = gun; if (c.state === 'use' && v[8]) this.sim.leave(c);
    if (ep === c.ep && c.state === 'free' && !c.stab && c.stun <= 0) c.claim = { x, z };
  }
  act(p, m) {
    const s = this.sim, c = p.char; if (s.over) return; const n = this.hub.now();
    switch (m.k) {
      case 'grab': { let t = s.grabTarget(c); const o = s.chars[m.id]; if (!t && o && o !== c && s.alive(o) && o.state !== 'carried' && dist(o, c) < 2.5) t = o; if (t) s.grab(c, t); break; }
      case 'stab': if (s.assassinate(c)) { this.now = true; this.hub.wake(); } break;
      case 'swap': s.swapShirt(c); break;
      case 'use': { const st = s.world.stations[m.id]; if (st && Math.min(Math.hypot(st.x - c.x, st.z - c.z), Math.hypot(st.ax - c.x, st.az - c.z)) < 1.8) s.use(c, st); break; }
      case 'leave': s.leave(c); break; case 'talk': s.talk(c); break; case 'dance': s.dance(c); break; case 'hide': s.hide(c); break; case 'pick': s.pickLock(c); break; case 'peel': s.dropPeel(c); break;
      case 'lasso': { const o = s.chars[m.id], a = o && o.state === 'free' && dist(o, c) < 9 && s.lassoTarget(c); if (a) s.lasso(c, a); break; }
      case 'haunt': { const x = num(m.x, -60, 60), z = num(m.z, -60, 60); if (x !== null && z !== null) s.haunt(c, x, z); break; }
      case 'shoot': this.shoot(p, m); this.hub.wake(); break;
    }
    this.now = true;
  }
  // Fair shooting over the network: targets are put back where the shooter saw them (up to 0.35 s ago)
  shoot(p, m) {
    const s = this.sim, c = p.char, o = m.o, d = m.d; if (!Array.isArray(o) || !Array.isArray(d) || [...o.slice(0, 3), ...d.slice(0, 3)].some(v => num(v, -99, 99) === null) || o.length < 3 || d.length < 3) return; const l = Math.hypot(d[0], d[1], d[2]); if (l < .5 || Math.hypot(d[0], d[2]) < .05 || Math.hypot(o[0] - c.x, o[2] - c.z) > 4.5 || Math.abs(o[1]) > 4) return;
    const at = clamp(num(m.v, 0, 1e6) ?? s.t, s.t - .35, s.t), n = this.hist.findIndex(h => h.t >= at), i = n < 0 ? this.hist.length - 1 : n, h = this.hist[i], g = this.hist[i - 1] || h, k = h && h !== g ? clamp((at - g.t) / (h.t - g.t), 0, 1) : 1, was = s.chars.map(q => [q.x, q.z, q.yaw]); if (h) for (const q of s.chars) if (q !== c && q.state === 'free') { const j = q.id * 3, A = g.p, B = h.p; q.x = A[j] + (B[j] - A[j]) * k; q.z = A[j + 1] + (B[j + 1] - A[j + 1]) * k; q.yaw = A[j + 2] + angDiff(A[j + 2], B[j + 2]) * k; }
    c.gunT += .12; s.shoot(c, o.slice(0, 3), d.slice(0, 3).map(v => v / l), clamp(num(m.s, 0, 5) ?? 0, 0, 5)); s.chars.forEach((q, i) => { [q.x, q.z, q.yaw] = was[i]; });
  }
  score(c, n) { if (c?.pid) { const p = this.players.find(p => p.id === c.pid); if (p) { p.points += n; this.tally.set(p.id, (this.tally.get(p.id) || 0) + n); } } }
  step(n) {
    for (const p of [...this.players]) if (!p.on && n - p.gone > HOLD) this.remove(p);
    if (!this.players.length || !this.players.some(p => p.on)) { if (!this.players.length || n - Math.max(...this.players.map(p => p.gone)) > HOLD) this.hub.rooms.delete(this.code); if (!this.sim) return; }
    const s = this.sim; if (!s) return; if (this.introAt) { if (n < this.introAt) return; this.introAt = 0; this.last = n; for (const p of this.players) if (p.on) this.begin(p); }
    this.acc = Math.min(this.acc + (n - this.last) / 1000, .25); this.last = n;
    while (this.acc >= TICK) {
      this.acc -= TICK; s.step(TICK); this.tick++; this.hist.push({ t: s.t, p: s.chars.flatMap(c => [c.x, c.z, c.yaw]) }); if (this.hist.length > 30) this.hist.shift();
      for (const e of s.events) {
        this.ev.push(e); if (e.type === 'secret') this.score(s.chars[e.id], 1); else if (e.type === 'gotcha' || e.type === 'jailed') this.score(s.hunter, 2); else if (e.type === 'assassin' || (e.type === 'dead' && e.cause === 'backshot')) this.score(s.chars[e.id === s.hunter.id ? this.shooter : e.id], 3); else if (e.type === 'jailbreak') this.score(s.chars[e.id], 2); if (e.type === 'shot') this.shooter = e.id; else if (e.type === 'assassin') this.stabber = e.id;
        if (e.type === 'over') { this.ended = n + RESULTS; this.hunter = null; /* the seat opens up again, so everybody gets a turn */ const moles = e.winner === 'hiders'; for (const p of this.players) if (p.char && (p.char.role === 'hunter') !== moles) { p.wins++; this.score(p.char, p.char.role === 'hunter' ? 3 : s.alive(p.char) ? 2 : 1); } }
      }
      if (s.events.some(e => e.type === 'over')) this.lobby(); s.events.length = 0; const left = s.hidersLeft(); if (!this.told && !s.over && left.length === 1 && s.chars.filter(c => c.role === 'hider').length > 1) { this.told = true; this.ev.push({ type: 'last', id: left[0].id, who: left[0].name || null }); }
    }
    if (this.tick !== this.sent) { const all = this.now || this.tick - (this.slow || 0) >= SNAP; this.sent = this.tick; if (all) this.slow = this.tick; this.now = false; if (all || this.players.some(p => p.fast && p.on && p.char)) this.snap(all); }
    if (this.ended && n > this.ended) { this.finish(); this.all({ t: 'back' }); this.lobby(); }
  }
  // One picture of the match, written once for everybody in the same lane. After the first full one, only people who changed are in it: nothing gets lost or swapped on the way, so the browser can fill in the rest.
  // Two lanes: 60 pictures a second for players on a quick line (the same Wi-Fi), 30 for the rest. Each lane remembers what it sent last.
  snap(all = true) {
    const s = this.sim, now = s.chars.map(packChar), z = packZone(s.zone), over = this.ev.find(e => e.type === 'over'); this.lanes ??= {};
    if (over) over.reveal = { roles: s.chars.map(c => [c.role, c.name || null]), points: [...this.tally], awards: awards(s), hero: over.why === 'assassin' || over.why === 'backshot' ? s.chars[over.why === 'assassin' ? this.stabber : this.shooter]?.name || null : null, table: this.players.filter(p => p.char).map(p => ({ id: p.id, n: p.name, r: p.char.role, as: p.char.look.name, got: this.tally.get(p.id) || 0, all: p.points })).sort((a, b) => b.all - a.all) };
    const base = { t: 's', at: Math.round(s.t * 1000) / 1000, n: s.hidersLeft().length }; if (s.peels.length) base.b = s.peels.map(p => [Math.round(p.x * 100), Math.round(p.z * 100)]); if (s.isDark()) base.k = 1; if (s.hunter.rope) base.r = [s.hunter.rope.id, s.hunter.rope.t ? 1 : 0]; const write = o => JSON.stringify({ ...base, ...o }).slice(0, -1); let full;
    for (const p of this.players) if (p.char && p.on) (p.ev ??= []).push(...this.ev); this.ev = [];
    for (const name of all ? ['fast', 'slow'] : ['fast']) {
      const had = this.lanes[name], l = this.players.filter(p => p.char && p.on && (p.fast ? 'fast' : 'slow') === name); let part; if (!l.length) { this.lanes[name] = null; continue; } this.lanes[name] = { c: now, z };
      for (const p of l) {
        const fresh = !had || p.lane !== name, c = p.char, m = {}, own = packMine(c); p.lane = name; if (fresh) full ??= write({ c: now, z }); else if (!part) { const o = {}, d = now.map((a, id) => a.some((v, i) => v !== had.c[id][i]) ? [id, ...a] : null).filter(Boolean); if (d.length) o.d = d; if (z.some((v, i) => v !== had.z[i])) o.z = z; part = write(o); }
        if (fresh || !p.own || own.some((v, i) => v !== p.own[i])) m.m = p.own = own; if (c.carry) m.h = Math.round(c.carry.held * 100) / 100; if (c.role === 'hider') m.q = s.secrets.map(x => x.id);
        const e = p.ev.filter(e => this.may(e, c)).map(e => this.veil(e, c)); p.ev = []; if (e.length) m.e = e; const more = JSON.stringify(m).slice(1); this.send(p, (fresh ? full : part) + (more === '}' ? '' : ',') + more);
      }
    }
  }
  may(e, c) { return c.role === 'hider' || !HIDER_ONLY.has(e.type); }
  veil(e, c) { // never let an event say more than you could see or hear yourself. A shirt change always shows on screen, but only its owner (and a hunter who saw it) gets told
    if (e.type === 'swap') return e.id === c.id || (c.role === 'hunter' && e.seen) ? { ...e, look: this.dress(e.id) } : { type: 'look', id: e.id, look: this.dress(e.id) };
    if (e.type === 'last') return e.id === c.id ? e : { ...e, id: -1 }; // a name, never a face
    if (CAUGHT.has(e.type)) return { ...e, who: this.sim.chars[e.id].name || null }; // once caught, there is nothing left to hide
    return c.role === 'hunter' && BLIND.has(e.type) ? { ...e, id: -1 } : e;
  }
  dress(id) { const { top, shirt, tie } = this.sim.chars[id].look; return { top, shirt, tie }; }
}
export function awards(s) { // one silly prize each, only for things that really happened
  const top = (f, min = 1) => { const c = s.chars.filter(c => c.name).sort((a, b) => f(b) - f(a))[0]; return c && f(c) >= min ? [c.name, f(c)] : null; }, out = [], add = (t, a, unit) => a && out.push([t, a[0], `${a[1]} ${unit}${a[1] === 1 ? '' : 's'}`]);
  add('Best dancer', top(c => c.score.dances), 'dance'); add('Slippery when dressed', top(c => c.score.swaps), 'shirt change'); add('Found the banana', top(c => c.score.slips), 'fall'); add('Light fingers', top(c => c.stolen), 'secret'); return out.slice(0, 4);
}
