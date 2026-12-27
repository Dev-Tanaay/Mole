// The browser's side of an online match. NetSim looks like a normal Sim to the rest of the game, but the truth lives on the server.
//  - You: moved on this computer at once, so there is no delay between key and screen. The server only checks it.
//  - Everybody else: drawn a few hundredths of a second in the past, gliding between the server's snapshots.
import { Sim, cowboy, RADII, RULES } from './sim.js';
import { World } from './world.js';
import { castById, hunterById } from './cast.js';
import { unpackChar, unpackZone, MINE } from './proto.js';
import { PlayerPort } from './peer.js';
import { lerp, angDiff, clamp } from './math.js';

export class Link { // one connection to the server
  constructor() { this.on = {}; this.rtt = 0; this.ws = null; }
  open(port = new PlayerPort(), wait = 6000) {
    return new Promise((ok, no) => {
      const ws = this.ws = port, t = setTimeout(() => { ws.close(); no(Error('timeout')); }, wait);
      let was = false; ws.onopen = () => { was = true; clearTimeout(t); this.beat = setInterval(() => this.send({ t: 'p', c: performance.now(), r: Math.round(this.rtt * 10) / 10 }), 1000); this.send({ t: 'p', c: performance.now(), r: Math.round(this.rtt * 10) / 10 }); ok(this); };
      ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'p') { const r = performance.now() - m.c; this.rtt = this.rtt ? lerp(this.rtt, r, r < this.rtt ? .5 : .15) : r; return; } this.on[m.t]?.(m); };
      ws.onclose = () => { clearTimeout(t); clearInterval(this.beat); no(Error('closed')); if (this.ws === ws) { this.ws = null; if (was) this.on.gone?.(); } }; // never connected: open() already says so
    });
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close() { const w = this.ws; this.ws = null; clearInterval(this.beat); w?.close(); }
}

export class NetSim extends Sim {
  constructor(link, m, world) {
    super({ role: 'none', npcs: 0, hiders: 0, size: 's', world }); this.link = link; this.online = true; this.world = world?.size === m.size ? world : new World(m.size); for (const s of this.world.stations) s.by = null; this.world.limit = null;
    this.radii = RADII[m.size]; this.matchTime = this.radii.length * RULES.period; this.role = m.role; this.fx = m.extras; this.t = m.at; this.left = m.hiders; this.events = []; this.over = null; this.snaps = []; this.delay = .07; this.jit = .01; this.gap = 1 / 30; this.sendT = 0; this.told = false;
    const blank = this.chars[0]; this.chars = m.chars.map((d, id) => ({ ...structuredClone({ ...blank, brain: null, look: null, st: null, cast: null }), id, role: d.r === 'staff' ? 'npc' : d.r, name: d.n, x: d.x, z: d.z, look: d.r === 'hunter' ? cowboy(d.l.id) : { ...(castById(d.l.id) || {}), top: d.l.top, shirt: d.l.shirt, tie: d.l.tie }, brain: { sus: {} } }));
    this.hunter = this.chars.find(c => c.role === 'hunter'); this.player = this.chars[m.me]; this.player.isPlayer = true; this.player.ep = -1; const R = this.radii[0]; this.zone = { x: 0, z: 0, r: R, nx: 0, nz: 0, nr: R, stage: 0, shrinking: false };
  }
  receive(m) { // a snapshot arrived
    const now = performance.now() / 1000, off = now - m.at; if (this.off === undefined) this.off = off; // smallest delay seen = best guess of the server's clock
    else { this.jit = lerp(this.jit, Math.min(.12, Math.max(0, off - this.off)), .06); this.off = off < this.off ? lerp(this.off, off, .3) : this.off + Math.min(off - this.off, .0004); }
    if (this.snaps.length) this.gap = lerp(this.gap, clamp(m.at - this.snaps.at(-1).t, 1 / 60, 1 / 30), .1); this.delay = lerp(this.delay, clamp(this.gap * 1.35 + this.jit * 2.2, this.gap * 1.5, .2), .04); // the quicker and steadier the updates, the closer to now you see everybody
    if (m.c) this.all = m.c.map(unpackChar); else if (!this.all) return; else if (m.d) { this.all = [...this.all]; for (const [id, ...a] of m.d) this.all[id] = unpackChar(a); } if (m.z) this.ring = unpackZone(m.z); const mine = this.mine = m.m || this.mine; // only what changed is sent
    this.snaps.push({ t: m.at, c: this.all, z: this.ring }); while (this.snaps.length > 40) this.snaps.shift(); this.left = m.n;
    this.grip = m.h || 0; this.peels = (m.b || []).map(([x, z]) => ({ x: x / 100, z: z / 100 })); this.dark = m.k ? 1e9 : 0; this.ropeTo = m.r || null; if (m.q) this.secrets = m.q.map(i => this.world.stations[i]);
    const p = this.player, ep = p.ep, c = this.all[p.id]; MINE.forEach((k, i) => { if (!(k === 'cool' && p.cool > mine[i] && p.fired > now - .25)) p[k] = mine[i]; });
    if (p.ep !== ep || c.state !== 'free' || p.stun > 0 || c.stabbing) { if (Math.hypot(p.x - c.x, p.z - c.z) > 3 || ep === -1) { p.x = c.x; p.z = c.z; } p.forced = c; if (c.state !== 'free') p.gun = false; } else if (p.forced) p.forced = c;
    for (const e of m.e || []) { if (e.look) { Object.assign(this.chars[e.id].look, e.look); } if (e.type === 'over') this.over = { winner: e.winner, why: e.why, t: e.t, reveal: e.reveal }; this.events.push(e); }
  }
  at() { return performance.now() / 1000 - (this.off ?? 0) - this.delay; } // the moment of the match being drawn
  step(dt) {
    const p = this.player; for (const c of this.chars) { c.fall = c.state === 'dead'; if (c.state === 'dead') c.deadT += dt; }
    if (!this.snaps.length) return; const at = this.seen = this.at(), S = this.snaps; /* seen: the moment now on screen, which is what you aim at */ this.t = Math.max(this.t, Math.min(at + this.delay, S.at(-1).t + .1));
    let i = S.length - 1; while (i > 0 && S[i].t > at) i--; const a = S[i], b = S[i + 1] || a, k = b === a ? 0 : clamp((at - a.t) / (b.t - a.t), 0, 1), late = b === a ? clamp(at - a.t, 0, .12) : 0;
    const z = this.zone, A = a.z, B = b.z; Object.assign(z, { x: lerp(A.x, B.x, k), z: lerp(A.z, B.z, k), r: lerp(A.r, B.r, k), nx: A.nx, nz: A.nz, nr: A.nr, stage: A.stage, shrinking: A.shrinking, start: A.start }); for (const s of this.world.stations) s.by = null;
    this.chars.forEach((c, id) => { const u = a.c[id], v = b.c[id]; if (u.st >= 0) this.world.stations[u.st].by = id; const mine = c === p, f = mine ? p.forced : null;
      if (mine && !f) { this.pose(c, S.at(-1).c[id], dt, true); return; }
      const n = mine ? S.at(-1).c[id] : k > .5 ? v : u; this.pose(c, n, dt, mine);
      if (mine) { const e = 1 - Math.exp(-dt * 22); c.x = lerp(c.x, f.x, e); c.z = lerp(c.z, f.z, e); c.yaw += angDiff(c.yaw, f.yaw) * e; c.vx = f.vx; c.vz = f.vz; if (Math.hypot(c.x - f.x, c.z - f.z) < .04 && f.state === 'free' && p.stun <= 0 && !f.stabbing) p.forced = null; return; }
      const jump = Math.hypot(v.x - u.x, v.z - u.z) > 1.5; c.x = jump ? v.x : lerp(u.x, v.x, k) + u.vx * late; c.z = jump ? v.z : lerp(u.z, v.z, k) + u.vz * late; c.yaw = u.yaw + angDiff(u.yaw, v.yaw) * k; c.vx = lerp(u.vx, v.vx, k); c.vz = lerp(u.vz, v.vz, k); });
    const h = this.hunter; h.carry = this.chars.find(c => c.by === h) || null; h.rope = this.ropeTo ? { id: this.ropeTo[0], t: this.ropeTo[1] } : null;
    if (this.over || p.state === 'dead') return;
    if (p.state === 'free' && !p.forced) { p.stab = 0; const sent = p.pickT; p.pickT = 0; this.stepChar(p, dt); p.pickT = sent && Math.hypot(p.mx, p.mz) < .1 ? sent + dt : 0; this.push(p, dt); } else for (const q of ['cool', 'stabCool', 'swapCool', 'lassoCool', 'stun', 'buzz']) p[q] = Math.max(0, p[q] - dt);
    if ((this.sendT += dt) >= (this.gap < .024 ? 1 / 62 : 1 / 31)) { const r = v => Math.round(v * 1000) / 1000, d = [p.forced ? -2 : p.ep, r(p.x), r(p.z), r(p.yaw), r(p.aimYaw), r(p.mx), r(p.mz), p.run ? 1 : 0, p.gun ? 1 : 0], k = d.join(); if (k !== this.sentD || this.sendT > .25) { this.sendT = 0; this.sentD = k; this.link.send({ t: 'i', d }); } }
  }
  pose(c, n, dt, mine) { // everything except position
    const free = c.state !== 'free' && n.state === 'free'; c.state = n.state; c.st = n.st >= 0 ? this.world.stations[n.st] : null; c.by = n.by >= 0 ? this.chars[n.by] : null; c.leaving = n.leaving; c.low = n.low; c.k = clamp((c.k || 0) + (c.st && !n.leaving ? dt : -dt) / .45, 0, 1); if (free) c.k = 0;
    c.talkT = n.talking ? Math.max(c.talkT, .1) : 0; c.danceT = n.dancing ? .1 : 0; c.move = n.move; c.stab = n.stabbing ? .1 : 0; c.strike = n.strike ? 1 : 0; c.slip = n.slipping ? .5 : 0; c.outside = n.outside; c.buzzing = n.buzzing; c.idleT = n.idle ? 2 : 0; if (mine) { if (n.dancing && Math.hypot(c.mx, c.mz) > .1) c.danceT = 0; return; }
    c.gun = n.gun; c.stun = n.stunned ? .2 : 0; c.pickT = n.picking ? .5 : 0;
  }
  push(p, dt) { const ox = p.x, oz = p.z; for (const o of this.chars) { if (o === p || o.state !== 'free') continue; const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d > .56 || d < .01) continue; const k = (.56 - d) * Math.min(1, dt * 8) / d; p.x += dx * k; p.z += dz * k; } if (p.x !== ox || p.z !== oz) { this.world.collide(p, RULES.radius); this.confine(p, ox, oz); } }
  hidersLeft() { return { length: this.left }; }
  isDark() { return this.dark > 0; }
  nextShrink() { return Math.max(0, (this.zone.stage + 1) * RULES.period - this.t); }
  // Actions are requests. What the screen shows comes back from the server.
  ask(k, o) { this.link.send({ t: 'a', k, ...o }); return true; }
  emit() {} hurt() {} end() {} jail() {} stepStab() {} stepPick() {} after() {}
  hide(c) { return (c.low || this.canHide(c)) && this.ask('hide'); }
  assassinate(c) { return !!this.stabTarget(c) && c.asked !== (c.asked = Math.floor(this.t * 4)) && this.ask('stab'); }
  swapShirt() { return this.ask('swap'); } talk() { return this.ask('talk'); } use(c, s) { return this.ask('use', { id: s.id }); } leave(c) { return c.state === 'use' && this.ask('leave'); }
  grab(h, t = this.grabTarget(h)) { return !!t && this.ask('grab', { id: t.id }); } dance(c) { return !!this.fx.dance && this.ask('dance'); } pickLock() { return this.ask('pick'); } dropPeel() { return this.ask('peel'); }
  lasso(h, t = this.lassoTarget(h)) { return !!t && this.ask('lasso', { id: t.id }); } haunt(c, x, z) { if (c.hauntCool > 0) return false; c.hauntCool = 10; return this.ask('haunt', { x, z }); }
  shoot(c, o, d, skip = 0) { if (!this.canShoot(c)) return false; c.cool = c.role === 'hunter' ? RULES.hunterReload : RULES.hiderReload; c.fired = performance.now() / 1000; return this.ask('shoot', { o, d, s: skip, v: Math.round((this.seen ?? this.at()) * 1000) / 1000 }); }
}
