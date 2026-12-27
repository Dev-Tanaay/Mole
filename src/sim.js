// Game rules. Runs without a browser, so the same code can become the multiplayer server.
// Everyone (player, bot, future remote player) is driven through the same fields and actions:
//   mx, mz, run, gun, aimYaw   +   use() leave() talk() shoot() grab()
import { World, JAIL, sizeFor } from './world.js';
import { CAST, TOPS, castById, hunterById } from './cast.js';
import { rng, dist, clamp, lerp, angDiff, turn } from './math.js';
import { npcBrain, hiderBrain, hunterBrain, newBrain } from './bots.js';

export const RULES = {
  period: 20, shrinkTime: 8,
  hiders: 3, // alone you get three computer players with you
  walk: 1.9, creep: 1.2, run: 4.3, carry: 2.7, radius: .26,
  hunterRun: 4.7, npcShotPenalty: 34, npcGrabPenalty: 15, secretTime: 3, stabRange: 2.7, stabTime: .45, botStabTime: .9, stabReload: 3, lunge: 5.8, swapRange: 2.2, swapReload: 10, backRange: 6, grabRange: 1.8, holdTime: 5, botHoldTime: 3.5, sprint: 1.25,
  hunterReload: 1.1, hiderReload: 8, drawTime: .3,
};
// Bigger offices start wider and take one or two more shrinks to close
export const RADII = { s: [36, 28, 22, 17, 13, 9.5, 7, 5], m: [45, 36, 28, 22, 17, 13, 9.5, 7, 5], l: [51, 42, 34, 27, 21.5, 17, 13, 9.5, 7, 5], xl: [62, 52, 43, 35, 28, 22, 17, 13, 9.5, 7, 5] }; // the first circle always covers the whole office
export const LASSO = { range: 8.5, min: 2, windup: .4, reload: 14 }, PICK = 3, DARK = 7, JAILS = 10;
export const staffFor = players => Math.max(5, Math.round(players * 7 / 3)); // 3 players, 7 staff
// Two or three power cuts somewhere in the middle of the match. Nobody knows when.
export function powerCuts(r, length) { const n = r() < .5 ? 2 : 3, from = length * .2, slot = length * .62 / n; return Array.from({ length: n }, (_, i) => from + slot * i + r() * (slot - DARK - 5)); }
const LINES = ['Did you get my email?', 'Per my last email…', 'Let’s circle back.', 'Is the printer down again?', 'Big if true.', 'Who took my mug?', 'Can we sync later?', 'I’m on mute, sorry.', 'Friday can’t come soon enough.', 'Is there any cake left?', 'Quick question…', 'The build is green!', 'Let’s take it offline.', 'Nice weather, no?', 'I need a coffee.', 'Another meeting?', 'That’s above my pay grade.', 'It worked on my machine.'];
const SHIRT = ['#f4f1ea', '#dfe9f2', '#f1dfd6', '#e6ecd9'], TIE = ['#b23b2e', '#2f5d8a', '#c98f2b', '#3c6e57'];
const look = (d, top, r) => ({ ...d, top, shirt: r.pick(SHIRT), tie: r.pick(TIE), h: d.h });

export const cowboy = id => { const d = hunterById(id); return { ...d, macho: true, shirt: d.sleeve, tie: null, hat: d.hat || '#8a5a35' }; };
export const COWBOY = cowboy('buck');

export class Sim {
  // role: what the one local player is ('none' = just an office for the menu). players: [{ pid, name, cast, hunter }] for an online match.
  constructor({ role = 'none', npcs, hiders = RULES.hiders, seed = Date.now(), players = null, extras = {}, size, cast, hunterCast } = {}) {
    if (players) { role = 'party'; hiders = Math.max(1, players.length - 1); } // online every mole and the hunter is a real person; only the staff are played by the computer
    if (npcs === undefined) npcs = staffFor(hiders + 1);
    this.world = arguments[0]?.world || new World(size || (role === 'none' ? 's' : sizeFor(hiders + 1))); this.radii = RADII[this.world.size]; this.matchTime = this.radii.length * RULES.period;
    this.r = rng(seed); this.t = 0; this.events = []; this.later = []; this.over = null; this.role = role; this.fx = extras; this.peels = []; this.dark = 0; this.jailTaken = [];
    this.staff = npcs; this.stats = { npcShot: 0, caught: 0, shot: 0 };
    this.chars = []; const online = role === 'party';
    const list = ['hunter', ...Array(hiders).fill('hider'), ...Array(npcs).fill('npc')];
    if (role === 'none') list.fill('npc');
    if (online) for (let i = list.length - 1; i > 0; i--) { const k = Math.floor(this.r() * (i + 1)); [list[i], list[k]] = [list[k], list[i]]; } // ids must not give the moles away
    for (const k of list) this.chars.push(this.spawn(k));
    this.hunter = this.chars.find(c => c.role === 'hunter') || null;
    const moles = this.chars.filter(c => c.role === 'hider'), staff = this.chars.filter(c => c.role === 'npc'), hp = players?.find(p => p.hunter);
    if (this.hunter) this.hunter.look = cowboy(hp ? hp.cast2 : hunterCast);
    // Moles look how they like; staff often turn up as somebody's double, so a familiar face proves nothing
    const picks = online ? players.filter(p => !p.hunter).map(p => p.cast) : role === 'hider' ? [cast] : [], used = new Set(picks.filter(castById)), fresh = () => { const l = CAST.filter(c => !used.has(c.id)), c = l.length ? this.r.pick(l) : this.rarest(); used.add(c.id); return c; };
    moles.forEach((m, i) => { m.cast = castById(picks[i]) || fresh(); }); 
    const single = l => l.filter(c => c.cast && this.chars.filter(o => o.cast === c.cast).length === 1); // never three alike while there are faces to spare, and a pair may just as well be two innocent colleagues
    for (const n of staff) { const d = this.r(), l = single(d < .5 ? moles : d < .65 ? staff : []); n.cast = l.length ? this.r.pick(l).cast : fresh(); }
    const tops = [...TOPS]; for (const c of this.chars) if (c !== this.hunter) { const top = tops.splice(Math.floor(this.r() * tops.length), 1)[0] || this.r.pick(TOPS); c.look = look(c.cast, top, this.r); } // everyone starts in their own colour
    if (online) { let i = 0; for (const p of players) this.seat(p.hunter ? this.hunter : moles[i++], p); this.player = null; }
    else this.player = this.chars.find(c => c.role === role) || null;
    if (this.player) { this.player.isPlayer = true; const p = this.world.pos(this.world.nearest(role === 'hunter' ? 0 : this.r.range(-9, 9), role === 'hunter' ? 5 : 9)); Object.assign(this.player, p, { yaw: Math.PI }); }
    const R = this.radii[0]; this.zone = { x: 0, z: 0, r: R, fx: 0, fz: 0, fr: R, nx: 0, nz: 0, nr: R, stage: 0, shrinking: false, chosenAt: 0 };
    this.secrets = []; this.pickZone();
    if (role === 'hider' || online) { if (online) Object.assign(this.hunter, this.world.pos(this.world.nearest(0, 5)), { yaw: Math.PI }); for (const c of online ? moles : [this.player]) for (let n = 0; n < 200 && dist(this.hunter, c) < 14; n++) Object.assign(online ? c : this.hunter, this.randomSpot()); }
    if (this.fx.lights && role !== 'none') for (const t of powerCuts(this.r, this.matchTime)) this.after(t, () => { this.dark = this.t + DARK; this.emit('dark'); });
  }
  rarest() { const n = CAST.map(k => this.chars.filter(c => c.cast === k).length), m = Math.min(...n); return this.r.pick(CAST.filter((_, i) => n[i] === m)); }
  seat(c, p) { c.isPlayer = c.remote = true; c.posing = false; c.pid = p.pid; c.name = p.name; }
  unseat(c) { c.isPlayer = c.remote = false; c.pid = null; c.claim = null; c.mx = c.mz = 0; c.gun = false; c.posing = true; } // the line dropped: they stand still until they are back. No bot ever plays for them
  retire(c) { // gone for good
    if (this.over) return; this.emit('left', { who: c.name }); if (c === this.hunter) return this.end('hiders', 'left');
    if (c.state === 'jailed') c.state = 'dead'; else this.hurt(c, 9999, 'left');
  }
  randomSpot() { let p; do p = this.world.pos(this.r.pick(this.world.cells)); while (Math.hypot(p.x, p.z) > this.radii[0]); return p; }
  spawn(role) {
    const r = this.r, p = this.randomSpot();
    return {
      id: this.chars.length, role, x: p.x, z: p.z, vx: 0, vz: 0, yaw: r() * 6.28, hp: 100, state: 'free', mx: 0, mz: 0, run: false, gun: false, low: false, gunT: 0, aimYaw: 0, face: null,
      cool: 0, stab: 0, stabCool: 0, strike: 0, swapCool: 0, marked: false, stun: 0, talkT: 0, idleT: 0, st: null, k: 0, useT: 0, from: null, carry: null, by: null, held: 0, deadT: 0, whistleAt: 0, runT: 0, brain: newBrain(r), danceT: 0, slip: 0, buzz: 0, pickT: 0, stolen: 0, peels: 2, lassoCool: 4, hauntCool: 0, ep: 0, claim: null, bud: 0, score: { slips: 0, dances: 0, swaps: 0 }, look: null,
    };
  }
  emit(type, d = {}) { this.events.push({ type, ...d }); }
  after(s, f) { this.later.push({ t: this.t + s, f }); }
  alive(c) { return c.state !== 'dead' && c.state !== 'jailed'; }
  hidersLeft() { return this.chars.filter(c => c.role === 'hider' && this.alive(c)); }

  step(dt) {
    if (this.over) { this.t += dt; for (const c of this.chars) if (c.state === 'dead') c.deadT += dt; return; }
    this.t += dt; if (this.role !== 'none') this.world.limit = this.zone;
    if (this.later.length) { const due = this.later.filter(l => l.t <= this.t); this.later = this.later.filter(l => l.t > this.t); due.forEach(l => l.f()); }
    if (this.role !== 'none') { this.stepZone(dt); this.stepPeels(); }
    for (const c of this.chars) {
      if (!c.isPlayer && !c.posing && this.alive(c) && c.state !== 'carried') (c.role === 'npc' ? npcBrain : c.role === 'hider' ? hiderBrain : hunterBrain)(this, c, dt);
      this.stepChar(c, dt);
      if (this.over) return;
    }
    this.separate(dt); if (this.pulls) this.stepPull();
  }

  // ---------- shrinking zone ----------
  pickZone() {
    const z = this.zone, next = this.radii[z.stage + 1]; z.chosenAt = this.t; this.aimZone(z, next); this.dealSecrets();
  }
  // Three places worth robbing, always inside the next circle
  dealSecrets() {
    if (!this.fx.secrets || !this.chars.some(c => c.isPlayer && c.role === 'hider')) return; this.secrets = this.secrets.filter(s => this.staysOpen(s));
    const l = this.world.stations.filter(s => s.type !== 'chat' && s.type !== 'sofa' && !this.secrets.includes(s) && s.by === null && s.type !== 'dance' && this.staysOpen(s));
    while (this.secrets.length < 3 && l.length) this.secrets.push(l.splice(Math.floor(this.r() * l.length), 1)[0]);
  }
  aimZone(z, next) {
    if (next === undefined) { z.nx = z.x; z.nz = z.z; z.nr = z.r; return; }
    // Anywhere inside the current circle, as long as the way to the cell stays inside too
    const spots = this.world.cells.map(c => this.world.pos(c)).filter(c => Math.hypot(c.x - z.x, c.z - z.z) <= z.r - next && Math.hypot(c.x - JAIL.dropX, c.z - JAIL.dropZ) <= next - 1.5);
    const roomy = spots.filter(c => Math.abs(c.x) < this.world.hx - next * .5 && Math.abs(c.z) < this.world.hz - next * .45), l = roomy.length ? roomy : spots;
    if (l.length) { const c = this.r.pick(l); z.nx = c.x; z.nz = c.z; }
    else { const dx = JAIL.dropX - z.x, dz = JAIL.dropZ - z.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, (z.r - next) / d); z.nx = z.x + dx * k; z.nz = z.z + dz * k; }
    z.nr = next;
  }
  nextShrink() { return Math.max(0, (this.zone.stage + 1) * RULES.period - this.t); }
  stepZone(dt) {
    const z = this.zone;
    if (this.t >= this.matchTime) return this.end('hiders', 'time');
    if (z.shrinking) {
      const k = clamp((this.t - z.start) / RULES.shrinkTime, 0, 1);
      z.x = lerp(z.fx, z.nx, k); z.z = lerp(z.fz, z.nz, k); z.r = lerp(z.fr, z.nr, k);
      if (k === 1) { z.shrinking = false; z.stage++; this.pickZone(); }
    } else if (z.stage < this.radii.length - 1 && this.nextShrink() <= 0) {
      z.shrinking = true; z.start = this.t; z.fx = z.x; z.fz = z.z; z.fr = z.r; this.emit('shrink', { stage: z.stage });
      for (const c of this.chars) if (c.role === 'hider' && c.state !== 'dead' && c.state !== 'jailed') c.whistleAt = this.t + this.r.range(.3, 3.5);
    }
    const dmg = Math.min(10, 3 + z.stage) * dt;
    for (const c of this.chars) {
      c.outside = this.alive(c) && Math.hypot(c.x - z.x, c.z - z.z) > z.r;
      if (c.outside) this.hurt(c, dmg, 'zone');
      if (c.whistleAt && this.t >= c.whistleAt) {
        c.whistleAt = 0;
        if (this.alive(c) && c.state !== 'carried') { this.emit('whistle', { id: c.id, x: c.x, z: c.z }); if (this.hunter && !this.hunter.isPlayer) this.hunter.brain.heard = { x: c.x, z: c.z }; }
      }
    }
  }
  inNext(p, m = 1) { const z = this.zone; return Math.hypot(p.x - z.nx, p.z - z.nz) < z.nr - m; }

  blame(n) { return Math.round(n * Math.min(1, (3 / this.staff) ** .6)); } // the bigger the crowd, the easier the mistake, so each one costs the hunter a little less
  hurt(c, n, cause) {
    if (!this.alive(c)) return;
    c.hp -= n; if (c.hp > 0) return;
    c.hp = 0; this.release(c); if (c.carry) this.free(c.carry); if (c.by) { c.by.carry = null; c.by = null; }
    c.state = 'dead'; c.gun = false; c.vx = c.vz = 0; this.emit('dead', { id: c.id, role: c.role, cause, x: c.x, z: c.z });
    this.check(cause);
  }
  check(cause) {
    if (this.over || !this.hunter) return;
    if (!this.alive(this.hunter)) return this.end('hiders', cause);
    if (!this.hidersLeft().length) return this.end('hunter', cause === 'left' ? 'left' : 'all');
    if (this.role === 'hider' && this.player && !this.alive(this.player) && !(this.fx.jailbreak && this.player.state === 'jailed')) this.end('hunter', cause);
  }
  end(winner, why) { if (!this.over) { this.over = { winner, why, t: this.t }; this.emit('over', this.over); } }

  // ---------- movement ----------
  stepChar(c, dt) {
    if (c.low && (c.state !== 'free' || c.gun || c.stab || c.stun > 0 || c.danceT > 0 || c.pickT || !this.world.cover(c, 1.1))) c.low = false; // up again as soon as you do something else, or creep away from your cover
    c.cool = Math.max(0, c.cool - dt); c.swapCool = Math.max(0, c.swapCool - dt); c.stabCool = Math.max(0, c.stabCool - dt); if (c.stab) this.stepStab(c, dt); if (this.over) return; c.stun = Math.max(0, c.stun - dt); c.talkT = Math.max(0, c.talkT - dt); c.gunT = c.gun ? c.gunT + dt : 0;
    if (c.state === 'dead') { c.deadT += dt; return; }
    c.buzz = Math.max(0, c.buzz - dt); c.slip = Math.max(0, c.slip - dt); c.lassoCool = Math.max(0, c.lassoCool - dt); c.hauntCool = Math.max(0, c.hauntCool - dt); c.danceT = Math.max(0, c.danceT - dt);
    if (c.state === 'jailed') return;
    if (c.state === 'carried') {
      const h = c.by; c.x = h.x; c.z = h.z; c.yaw = h.yaw; c.held += dt * (h.isPlayer ? 1 : RULES.holdTime / RULES.botHoldTime) * Math.max(.5, .82 ** ((c.caught || 1) - 1)); // no key needed; every new catch holds a little longer. Bots never take a wrong turn on the way to the cell, so they get less time
     
      if (c.held >= RULES.holdTime) { h.stun = 1.6; this.free(c); c.marked = true; c.buzz = 2.5; if (!h.isPlayer) h.brain.sus[c.id] = 80; this.emit('escape', { id: c.id, x: c.x, z: c.z }); if (c.isPlayer) this.after(.6, () => this.dropPeel(c)); } // your banana lands behind you as you run
      return;
    }
    if (c.state === 'use') {
      const s = c.st, wants = c.leaving || (c.isPlayer && (c.mx || c.mz || c.gun));
      if (wants && !c.leaving) { c.leaving = true; if (c.useT < 2) c.fidget = this.t; if (s.sit) c.from = { x: s.ax, z: s.az }; }
      if (c.isPlayer && c.role === 'hider' && !c.leaving && c.useT > RULES.secretTime && this.secrets.includes(s)) { this.secrets.splice(this.secrets.indexOf(s), 1); c.stolen++; this.emit('secret', { id: c.id }); this.dealSecrets(); }
      if (this.fx.coffee && s.type === 'coffee' && c.useT > 2 && c.useT - dt <= 2) { c.buzz = 7; this.emit('buzz', { id: c.id }); }
      c.k = clamp(c.k + (c.leaving ? -dt / (c.isPlayer ? .15 : .45) : dt / .45), 0, 1); /* a player who wants to go is up at once */ c.useT += dt; c.vx = c.vz = 0; c.idleT = 0; c.runT = 0;
      if (c.leaving && (c.k === 0 || !s.sit)) { this.release(c); return; }
      const e = c.k * c.k * (3 - 2 * c.k); c.x = lerp(c.from.x, s.x, e); c.z = lerp(c.from.z, s.z, e); c.yaw = turn(c.yaw, s.yaw, dt * 9);
      return;
    }
    const sp = c.stun > 0 ? 0 : c.stab ? RULES.lunge : c.low ? RULES.creep : c.carry ? RULES.carry : c.gun ? (c.run ? 3.4 : RULES.walk) : c.run ? (c.role === 'hunter' ? RULES.hunterRun : RULES.run) * (c.buzz > 0 ? RULES.sprint : 1) : RULES.walk, a = 1 - Math.exp(-11 * dt);
    c.vx += (c.mx * sp - c.vx) * a; c.vz += (c.mz * sp - c.vz) * a; const ox = c.x, oz = c.z;
    if (c.remote && !c.stab) { if (c.claim) this.follow(c, dt); } else { c.x += c.vx * dt; c.z += c.vz * dt; this.world.collide(c, RULES.radius); this.confine(c, ox, oz); }
    if (c.danceT > 0 && Math.hypot(c.mx, c.mz) > .1) c.danceT = 0; if (c.pickT) this.stepPick(c, dt);
    const v = Math.hypot(c.vx, c.vz); c.idleT = v > .3 || c.talkT > 0 || c.danceT > 0 ? 0 : c.idleT + dt; c.runT = v > 3 ? c.runT + dt : 0;
    if (c.gun) c.yaw = turn(c.yaw, c.aimYaw, dt * 12); else if (v > .35) c.yaw = turn(c.yaw, Math.atan2(c.vx, c.vz), dt * 9); else if (c.face !== null) c.yaw = turn(c.yaw, c.face, dt * 5);
    if (c.carry && Math.hypot(c.x - JAIL.dropX, c.z - JAIL.dropZ) < 1.75) this.jail(c);
  }
  // Online, every player moves on their own computer at once and tells us where they are. We follow, but only at a speed a person could really run, and never through walls.
  follow(c, dt) {
    if (c.stun > 0) { c.claim = null; return; }
    const top = c.low ? RULES.creep : c.carry ? RULES.carry : (c.role === 'hunter' ? RULES.hunterRun : RULES.run) * (c.buzz > 0 ? RULES.sprint : 1); c.bud = Math.min(c.bud + top * 1.2 * dt, top * .4 + .1);
    const k = c.claim, dx = k.x - c.x, dz = k.z - c.z, d = Math.hypot(dx, dz); if (d < 1e-4) return; const m = Math.min(1, c.bud / d), ox = c.x, oz = c.z;
    if (d > 4 || (d > .02 && this.world.ray(ox, .3, oz, dx / d, 0, dz / d, d * m) < d * m - 1e-3)) { c.ep++; c.claim = null; c.mx = c.mz = 0; return; }
    c.x += dx * m; c.z += dz * m; c.bud -= d * m; this.world.collide(c, RULES.radius); this.confine(c, ox, oz); if (m === 1 && dist(c, k) > .45) { c.ep++; c.claim = null; }
  }
  // The edge of the area is a solid wall: from inside you can't walk out. If it closes over you, you can still walk back in.
  inArea(x, z, m = 0) { const a = this.zone; return this.role === 'none' || Math.hypot(x - a.x, z - a.z) <= a.r - m; }
  confine(c, ox, oz) { // stops the whole body at the wall, but never drags anyone along with it
    if (this.role === 'none') return; const a = this.zone, was = Math.hypot(ox - a.x, oz - a.z), far = () => Math.hypot(c.x - a.x, c.z - a.z); if (was > a.r) return;
    const lim = Math.max(a.r - .5, was), d = far(); if (d <= lim) return; c.blocked = this.t;
    c.x = a.x + (c.x - a.x) * lim / d; c.z = a.z + (c.z - a.z) * lim / d; this.world.collide(c, RULES.radius); if (far() > lim + 1e-6) { c.x = ox; c.z = oz; }
  }
  separate(dt) {
    const L = this.chars, D = .56, was = L.map(c => [c.x, c.z]);
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.state !== 'free') continue;
      for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.state !== 'free') continue;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 > D * D || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), p = (D - d) * Math.min(1, dt * 8) * .5 / d; const A = a.remote ? 0 : b.remote ? 2 : 1; a.x -= dx * p * A; a.z -= dz * p * A; const B = b.remote ? 0 : a.remote ? 2 : 1; b.x += dx * p * B; b.z += dz * p * B; } }
    L.forEach((c, i) => { if (c.state === 'free' && !c.remote) this.confine(c, ...was[i]); });
  }

  // ---------- actions ----------
  nearStation(c) { let b = null, bd = 1.25; for (const s of this.world.stations) { if (s.by !== null || !this.openSpot(s)) continue; const d = Math.min(Math.hypot(s.x - c.x, s.z - c.z), Math.hypot(s.ax - c.x, s.az - c.z)); if (d < bd) { bd = d; b = s; } } return b; }
  openSpot(s) { return this.inArea(s.x, s.z, .5) && this.inArea(s.ax, s.az, .5); }
  staysOpen(s) { return this.inNext(s, .6) && this.inNext({ x: s.ax, z: s.az }, .6); }
  use(c, s) { if (!s || !this.openSpot(s) || s.by !== null || c.state !== 'free' || c.carry) return false; s.by = c.id; c.st = s; c.state = 'use'; c.k = 0; c.useT = 0; c.leaving = false; c.gun = false; c.danceT = 0; c.ep++; c.from = { x: c.x, z: c.z }; return true; }
  leave(c) { if (c.state === 'use' && !c.leaving) { c.leaving = true; if (c.useT < 2) c.fidget = this.t; if (c.st.sit) c.from = { x: c.st.ax, z: c.st.az }; } }
  release(c) { if (c.st) { c.st.by = null; if (c.st.sit && c.k < .5) { c.x = c.st.ax; c.z = c.st.az; } c.st = null; } if (c.state === 'use') { c.state = 'free'; this.moved(c); } c.leaving = false; c.k = 0; }
  moved(c) { c.ep++; c.claim = null; c.bud = 0; } // the rules put somebody somewhere: their own computer has to accept it
  // Assassinate: get right behind the hunter and stay there until the blade lands
  stabTarget(c) { const h = this.hunter; return c.role === 'hider' && c.state === 'free' && !(this.fx.earn && !c.stolen && (c.isPlayer || this.t < 45)) && !c.stab && c.stabCool <= 0 && c.stun <= 0 && h && dist(c, h) < RULES.stabRange && this.atBack(c, h) ? h : null; }
  atBack(c, h, a = 1.4) { return Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) > a && this.world.sees(c, h); }
  assassinate(c) {
    const h = this.stabTarget(c); if (!h) return false; c.stab = 1e-6; c.gun = false; c.danceT = 0; this.moved(c); this.emit('stab', { id: c.id, x: c.x, z: c.z });
    if (!h.isPlayer && this.r() < .25) this.after(.3, () => { if (c.stab) h.brain.alarm = c.id; }); // sometimes he hears it
    return true;
  }
  stepStab(c, dt) {
    const h = this.hunter, d = dist(c, h);
    if (c.state !== 'free' || !this.alive(h)) { c.stab = 0; this.moved(c); return; }
    if (d > 4.5 || c.stab > 2 || (d > .45 && !this.atBack(c, h, 1.1))) { c.stab = 0; c.stabCool = RULES.stabReload; this.moved(c); if (!h.isPlayer) h.brain.sus[c.id] = 200; this.emit('stabfail', { id: c.id }); return; }
    if (c.stab < 1e-5 || d < c.stabD - .02) { c.stabD = d; c.stabAt = c.stab; } else if (d > 1.3 && c.stab - c.stabAt > .3) { c.stab = 0; this.moved(c); return; } // something is in the way: give the player his legs back, and he may try again
    c.stab += dt; const go = d > .62 ? 1 : 0; if (d < .5) c.vx = c.vz = 0; /* stop at his back: a lunge must never carry you through him */ c.mx = (h.x - c.x) / (d || 1) * go; c.mz = (h.z - c.z) / (d || 1) * go; c.run = d > 1; c.face = Math.atan2(h.x - c.x, h.z - c.z);
    if (c.stab >= (c.isPlayer ? RULES.stabTime : RULES.botStabTime) && d < 1.3) { c.stab = 0; c.strike = 1; this.emit('assassin', { id: c.id }); this.hurt(h, 999, 'assassin'); }
  }
  // Hiders walk by default, but run by themselves to escape danger or to catch up with the hunter's back
  autoRun(c) {
    const h = this.hunter; if (c.outside) return true; if (!h || !this.alive(h)) return false; const dx = h.x - c.x, dz = h.z - c.z, d = Math.hypot(dx, dz) || 1;
    if (h.brain.target === c && d < (h.gun ? 11 : 6)) return true;
    return d > 4.5 && d < 11 && (c.mx * dx + c.mz * dz) / d > .6 && this.atBack(c, h, 1.6);
  }
  // H: duck behind a desk or anything else solid. It hides you from sight and stops bullets. Press again to stand up
  canHide(c) { return c.state === 'free' && !c.carry && !c.stab && !c.pickT && c.stun <= 0 && this.world.cover(c); }
  hide(c) { if (c.low) { c.low = false; return true; } if (!this.canHide(c)) return false; c.low = true; c.gun = false; c.danceT = 0; return true; }
  // Change into the shirt of the nearest person. Never the hunter's.
  swapTarget(c) {
    if (c.role !== 'hider' || c.state !== 'free' || c.swapCool > 0) return null; let b = null, bd = RULES.swapRange;
    for (const o of this.chars) { if (o === c || o.role === 'hunter' || !this.alive(o) || o.state === 'carried') continue; const d = dist(o, c); if (d < bd) { bd = d; b = o; } }
    return b && b.look.top !== c.look.top && this.world.sees(c, b) ? b : null;
  }
  watched(c) { const h = this.hunter; return !!h && this.alive(h) && dist(h, c) < 18 && Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) < 1.15 && this.world.sees(h, c); }
  swapShirt(c, o = this.swapTarget(c)) {
    if (!o) return false; const seen = this.watched(c), { top, shirt, tie, jacket } = o.look; Object.assign(c.look, { top, shirt, tie, jacket }); c.swapCool = RULES.swapReload; c.marked = false; c.score.swaps++;
    const h = this.hunter; if (h && !h.isPlayer) { const s = h.brain.sus; if (seen) s[c.id] = Math.max(s[c.id] || 0, 0) + 60; else { s[c.id] = s[o.id] = (Math.max(s[c.id] || 0, -40) + Math.max(s[o.id] || 0, -40)) / 2; if (h.brain.target === c) h.brain.target = null; } } // unseen: he can no longer tell the two apart
    this.emit('swap', { id: c.id, seen }); return true;
  }
  talk(c) {
    if (c.talkT > .6 || !this.alive(c) || c.state === 'carried') return; c.talkT = 2.4; this.emit('say', { id: c.id, text: this.r.pick(LINES) });
    if (!c.isPlayer) return;
    const o = this.chars.filter(n => n !== c && !n.isPlayer && n.role !== 'hunter' && this.alive(n) && n.state !== 'carried' && dist(n, c) < 2.6).sort((a, b) => dist(a, c) - dist(b, c))[0];
    if (o) { if (o.state === 'free' && !o.brain.panic) { o.brain.wait = Math.max(o.brain.wait, 3); o.face = Math.atan2(c.x - o.x, c.z - o.z); } this.after(1.1, () => this.alive(o) && this.talk(o)); }
  }
  canShoot(c) { return this.alive(c) && c.state === 'free' && !c.carry && c.stun <= 0 && c.cool <= 0 && c.gun && c.gunT > RULES.drawTime; }
  // Is this hider standing where a shot would count?
  behind(c, h = this.hunter) {
    if (!h || !this.alive(h)) return false; const d = dist(c, h);
    return d < RULES.backRange && Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) > 1.8 && this.world.sees(c, h);
  }
  // What a body really covers, measured on the drawn figures: head, shoulders and legs of this very character
  outline(t) {
    const { look: L, st } = t, H = L.h || 1, m = L.macho, hd = (L.hd || 1.15) * 1.08; if (t.slip > .4) return { top: .5, neck: .5, hip: 0, arm: .5, deep: .5, leg: .5, head: 0, chest: .25 }; // flat on the floor
    if (t.low) return { hip: 0, chest: .36, neck: .46, top: .76, arm: m ? .27 : .12 + .13 * (L.w || 1), deep: .34, leg: .25, head: .17, fwd: .17 }; // ducked: everybody is about as small
    const hip = st?.sit ? .53 : ((L.leg || 1) * .86 + .055) * H, up = v => hip + v * H; return { hip, chest: up(.3), neck: up(.5), top: up(.575 + .27 * hd), arm: (m ? .42 : (.165 * (L.w || 1) + .1 * (L.arm || 1)) * 1.06) * H, deep: (m ? .17 : .12 * (.45 + .55 * (L.w || 1))) * H, leg: .22 * H, head: .135 * hd * H };
  }
  wide(t, b, x, z) { const c = Math.sin(t.yaw) * x + Math.cos(t.yaw) * z; return Math.hypot(b.arm * c, b.deep * Math.sqrt(Math.max(0, 1 - c * c))); } // broad from the front, narrow from the side
  trace(c, o, d, skip = 0) { // the first thing a bullet meets: a wall, the floor or somebody
    const sx = o[0] + d[0] * skip, sy = o[1] + d[1] * skip, sz = o[2] + d[2] * skip, hh = d[0] * d[0] + d[2] * d[2], hl = Math.sqrt(hh) || 1; let far = this.world.ray(sx, sy, sz, d[0], d[1], d[2], 45), hit = null; if (d[1] < 0) far = Math.min(far, -sy / d[1]);
    for (const t of this.chars) {
      if (t === c || !this.alive(t) || t.state === 'carried' || (c.role === 'hider' && t.role !== 'hunter')) continue;
      const k = ((t.x - sx) * d[0] + (t.z - sz) * d[2]) / hh; if (k < 0 || k > far) continue; const y = sy + d[1] * k, b = this.outline(t); if (y < .03 || y > b.top) continue;
      const fw = y > b.neck && b.fwd || 0, off = Math.hypot(sx + d[0] * k - t.x - Math.sin(t.yaw) * fw, sz + d[2] * k - t.z - Math.cos(t.yaw) * fw), w = this.wide(t, b, d[0] / hl, d[2] / hl); if (off < (y > b.neck ? b.head : y < b.hip ? Math.min(w, b.leg) : w) + .02) { far = k; hit = t; }
    }
    return { hit, far, to: [sx + d[0] * far, sy + d[1] * far, sz + d[2] * far] };
  }
  shoot(c, o, d, skip = 0) { // o = ray origin [x,y,z], d = unit direction, skip = ignore hits closer than this
    if (!this.canShoot(c)) return false;
    c.cool = c.role === 'hunter' ? RULES.hunterReload : RULES.hiderReload;
    const { hit, to } = this.trace(c, o, d, skip);
    this.emit('shot', { id: c.id, x: c.x, z: c.z, to, hit: hit ? hit.id : -1 });
    for (const n of this.chars) if (!n.isPlayer && n.role !== 'hunter' && n !== hit && this.alive(n) && dist(n, c) < 10) n.brain.panic = Math.max(n.brain.panic, this.r.range(2.5, 5));
    if (c.role === 'hider') {
      if (hit) { if (this.behind(c, hit)) this.hurt(hit, 999, 'backshot'); else { this.emit('vest', { x: hit.x, z: hit.z }); if (!hit.isPlayer) hit.brain.sus[c.id] = 200; } }
      else if (this.hunter && !this.hunter.isPlayer && dist(c, this.hunter) < 14) this.hunter.brain.sus[c.id] = 150;
    } else if (hit) {
      if (hit.role === 'npc') { this.stats.npcShot++; this.hurt(hit, 999, 'shot'); const cost = this.blame(RULES.npcShotPenalty); this.emit('wrong', { how: 'shot', id: hit.id, cost }); this.hurt(c, cost, 'mistakes'); }
      else { this.stats.shot++; this.emit('gotcha', { how: 'shot', id: hit.id }); this.hurt(hit, 999, 'shot'); }
    }
    return true;
  }
  grabTarget(h) {
    let b = null, bd = RULES.grabRange;
    for (const c of this.chars) { if (c === h || !this.alive(c) || c.state === 'carried') continue; const d = dist(c, h); if (d < bd && Math.abs(angDiff(h.isPlayer ? h.aimYaw : h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) < 1.1) { bd = d; b = c; } }
    return b;
  }
  grab(h, t = this.grabTarget(h)) {
    if (!t || h.carry || h.stun > 0 || h.state !== 'free' || h.role !== 'hunter') return false;
    if (t.role === 'npc') { h.stun = 1; t.brain.panic = 2.5; if (h.brain.sus) h.brain.sus[t.id] = -300; const cost = this.blame(RULES.npcGrabPenalty); this.emit('wrong', { how: 'grab', id: t.id, cost }); this.hurt(h, cost, 'mistakes'); return true; }
    this.release(t); this.moved(t); t.danceT = 0; t.pickT = 0; t.state = 'carried'; t.gun = false; t.by = h; t.held = 0; t.caught = (t.caught || 0) + 1; h.carry = t; h.gun = false; this.emit('grab', { id: t.id, x: t.x, z: t.z }); return true;
  }
  // Mashing breaks you out fast the first time (about 3.5 s). Every new catch in the same match holds a little tighter.
  free(c) { const h = c.by; if (h) h.carry = null; c.by = null; c.state = 'free'; const p = this.world.pos(this.world.nearest(c.x - Math.sin(c.yaw), c.z - Math.cos(c.yaw))); if (this.inArea(p.x, p.z) || !this.inArea(c.x, c.z)) { c.x = p.x; c.z = p.z; } c.brain.panic = 5; c.held = 0; this.moved(c); }
  jail(h) {
    const c = h.carry; h.carry = null; c.by = null; c.state = 'jailed'; this.stats.caught++; this.moved(c);
    let n = 0; while (this.jailTaken[n] !== undefined && n < 7) n++; this.jailTaken[n] = c.id; c.jailAt = this.t;
    c.x = JAIL.x0 + 1 + (n % 4); c.z = n > 3 ? .6 : -.4; c.yaw = 0; c.vx = c.vz = 0; this.emit('jailed', { id: c.id }); this.check('jail');
  }

  // ---------- extras (each one can be switched off) ----------
  // Q: moles drop a banana peel, the hunter throws a lasso
  dropPeel(c) {
    if (!this.fx.bananas || c.role !== 'hider' || c.state !== 'free' || c.peels <= 0 || c.stun > 0) return false; c.peels--;
    this.peels.push({ id: this.peelId = (this.peelId || 0) + 1, x: c.x - Math.sin(c.yaw) * .45, z: c.z - Math.cos(c.yaw) * .45, by: c.id, t: this.t }); this.emit('peel', { id: c.id, x: c.x, z: c.z }); return true;
  }
  stepPeels() {
    for (let i = this.peels.length - 1; i >= 0; i--) { const p = this.peels[i];
      const c = this.chars.find(c => c.state === 'free' && !c.stab && c.stun <= 0 && Math.hypot(c.vx, c.vz) > 2.4 && Math.hypot(c.x - p.x, c.z - p.z) < .5 && !(c.id === p.by && this.t - p.t < 1.5)); if (!c) continue;
      this.peels.splice(i, 1); this.slip(c); }
  }
  slip(c) { c.stun = c.slip = 1.7; c.gun = false; c.pickT = 0; c.danceT = 0; c.score.slips++; this.moved(c); if (c.carry) { const m = c.carry; m.held = 0; m.buzz = 2.5; this.free(m); this.emit('escape', { id: m.id, x: m.x, z: m.z }); } if (!c.isPlayer) c.brain.path = null; this.emit('slip', { id: c.id, x: c.x, z: c.z }); }
  lassoTarget(h) {
    if (!this.fx.lasso || h.role !== 'hunter' || h.state !== 'free' || h.carry || h.stun > 0 || h.lassoCool > 0 || h.rope) return null; let b = null, bs = .34;
    for (const c of this.chars) { if (c === h || c.state !== 'free') continue; const d = dist(c, h), a = Math.abs(angDiff(h.isPlayer ? h.aimYaw : h.yaw, Math.atan2(c.x - h.x, c.z - h.z))); if (d < LASSO.range && d > LASSO.min && a < bs && this.world.sees(h, c)) { bs = a; b = c; } } return b;
  }
  lasso(h, t = this.lassoTarget(h)) {
    if (!t) return false; h.lassoCool = LASSO.reload; h.rope = { id: t.id, t: 0 }; h.gun = false; this.pulls = true; h.stun = Math.max(h.stun, LASSO.windup); this.emit('lasso', { id: h.id, to: t.id, x: h.x, z: h.z });
    this.after(LASSO.windup, () => { if (!h.rope) return; if (t.state !== 'free' || h.state !== 'free' || dist(t, h) > LASSO.range + .6 || !this.world.sees(h, t)) { h.rope = null; this.emit('lassomiss', { id: h.id }); return; } h.rope.t = 1e-6; t.stun = 1.2; h.stun = .8; this.moved(t); });
    return true;
  }
  stepPull() {
    const h = this.hunter, p = h?.rope; if (!p) { this.pulls = false; return; } if (!p.t) return; const c = this.chars[p.id], d = dist(c, h); p.t += 1 / 60;
    if (c.state !== 'free' || !this.alive(h) || p.t > 1.1) { h.rope = null; return; }
    if (d < 1.25) { h.rope = null; h.stun = 0; h.yaw = Math.atan2(c.x - h.x, c.z - h.z); this.moved(c); this.grab(h, c); return; }
    const k = Math.min(d - 1.1, 13 / 60) / d; c.x += (h.x - c.x) * k; c.z += (h.z - c.z) * k; this.world.collide(c, RULES.radius); c.stun = Math.max(c.stun, .2); c.vx = c.vz = 0;
  }
  // F: dance. People nearby cannot help themselves
  dance(c, lead = true) {
    if (!this.fx.dance || !this.alive(c) && c.state !== 'jailed' || c.state === 'carried' || c.stun > 0 || c.stab || c.carry) return false; if (c.state === 'use') { if (c.st.type !== 'dance') return false; } if (c.danceT <= 0) { c.score.dances++; c.move = Math.floor(this.r() * 4); }
    c.danceT = 3.2; c.gun = false; this.emit('dance', { id: c.id, x: c.x, z: c.z, lead }); if (!lead || c.role === 'hunter') return true;
    for (const o of this.chars) if (o !== c && !o.isPlayer && o.role !== 'hunter' && (o.state === 'free') && !o.brain.panic && dist(o, c) < 5.5 && this.r() < .55) this.after(this.r.range(.3, 1.3), () => { if (o.state === 'free' && o.danceT <= 0 && this.dance(o, false)) { o.mx = o.mz = 0; o.move = c.move; } });
    return true;
  }
  // E at the cell door: free everybody inside
  canPick(c) { return !!this.fx.jailbreak && c.role === 'hider' && c.state === 'free' && !c.pickT && c.stun <= 0 && Math.hypot(c.x - JAIL.dropX, c.z - JAIL.dropZ) < 1.7 && this.chars.some(o => o.state === 'jailed'); }
  pickLock(c) { if (!this.canPick(c)) return false; c.pickT = 1e-6; c.gun = false; c.mx = c.mz = 0; this.emit('pick', { id: c.id, x: c.x, z: c.z }); if (this.hunter && !this.hunter.isPlayer && dist(this.hunter, c) < 18) this.hunter.brain.heard = { x: c.x, z: c.z }; return true; }
  stepPick(c, dt) {
    if (c.state !== 'free' || Math.hypot(c.mx, c.mz) > .1 || c.stun > 0) { c.pickT = 0; return; } c.pickT += dt; c.face = Math.PI; if (c.pickT < PICK) return; c.pickT = 0;
    const out = this.chars.filter(o => o.state === 'jailed'); this.jailTaken = []; out.forEach((o, i) => { const p = this.world.pos(this.world.nearest(JAIL.dropX + (i - (out.length - 1) / 2) * .8, JAIL.dropZ + .5)); Object.assign(o, p, { state: 'free', hp: Math.max(o.hp, 50), marked: true, buzz: 3, yaw: 0 }); o.brain.panic = 4; o.brain.path = null; this.moved(o); });
    if (out.length) this.emit('jailbreak', { id: c.id, n: out.length, x: c.x, z: c.z });
  }
  // Q as a ghost: a fake whistle to send the hunter the wrong way
  haunt(c, x, z) { if (!this.fx.ghosts || c.role !== 'hider' || c.state !== 'dead' || c.hauntCool > 0 || this.over) return false; c.hauntCool = 10; x = clamp(x, -this.world.hx, this.world.hx); z = clamp(z, -this.world.hz, this.world.hz); this.emit('whistle', { id: -1, x, z }); if (this.hunter && !this.hunter.isPlayer) this.hunter.brain.heard = { x, z }; return true; }
  isDark() { return this.t < this.dark; }
}
