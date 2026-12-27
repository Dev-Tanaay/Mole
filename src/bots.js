// Computer-controlled people. They only use the same moves a real player has.
import { dist, angDiff } from './math.js';
import { JAIL } from './world.js';
export const newBrain = r => ({ mode: 'pick', path: null, wait: r.range(0, 4), panic: 0, goal: null, stuck: 0, zoneSeen: -1, zoneAt: 0, sus: {}, tick: 0, next: r.range(40, 100), heard: null, target: null });

function go(sim, c, x, z, run = false) { const b = c.brain; b.path = sim.world.path(c.x, c.z, x, z); b.goal = { x, z }; b.run = run; b.stuck = 0; b.lx = c.x; b.lz = c.z; b.lt = sim.t; }
function follow(sim, c) { // returns true on arrival
  const b = c.brain; c.face = null;
  if (!b.path || !b.path.length) { c.mx = c.mz = 0; c.run = false; return true; }
  const p = b.path[0], dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
  if (d < (b.path.length > 1 ? .35 : .2)) { b.path.shift(); return follow(sim, c); }
  c.mx = dx / d; c.mz = dz / d; c.run = b.run;
  if (sim.t - b.lt > .8) {
    if (Math.hypot(c.x - b.lx, c.z - b.lz) < .25) { if (++b.stuck > 2) { b.path = null; b.mode = 'pick'; b.goal = null; } else b.path = sim.world.path(c.x, c.z, b.goal.x, b.goal.z); } else b.stuck = 0;
    b.lx = c.x; b.lz = c.z; b.lt = sim.t;
  }
  return false;
}
function point(sim) { const w = sim.world; for (let i = 0; i < 60; i++) { const p = w.pos(sim.r.pick(w.cells)); if (sim.inNext(p, 1)) return p; } return w.pos(w.nearest(sim.zone.nx, sim.zone.nz)); }
function stop(c) { c.mx = c.mz = 0; c.run = false; }

function pick(sim, c, hurry = false) {
  const b = c.brain, r = sim.r, q = r(); b.st = null;
  if (q < .84) {
    const type = q < .3 ? ['desk', 'desk2'] : q < .5 ? ['chat'] : q < .62 ? ['meeting'] : q < .7 ? ['coffee'] : q < .75 ? ['sofa'] : q < .8 ? ['arcade', 'dance', 'dj', 'gym', 'lift', 'box'] : ['board', 'browse', 'print'];
    let l = sim.world.stations.filter(s => s.by === null && type.includes(s.type) && sim.staysOpen(s));
    if (!l.length) l = sim.world.stations.filter(s => s.by === null && sim.staysOpen(s));
    const near = l.filter(s => Math.hypot(s.x - c.x, s.z - c.z) < 18); if (near.length) l = near;
    if (l.length) b.st = r.pick(l);
    const crowd = b.st && b.st.type === 'chat' ? l.filter(s => sim.world.stations.some(o => o.group === s.group && o.by !== null)) : []; if (crowd.length && r() < .75) b.st = r.pick(crowd);
  }
  const p = b.st ? { x: b.st.ax, z: b.st.az } : point(sim); go(sim, c, p.x, p.z, hurry || r() < .09); b.mode = 'go';
}

function routine(sim, c, dt) {
  const b = c.brain, r = sim.r, z = sim.zone;
  if (c.stun > 0) { stop(c); return; }
  if (c.danceT > 0 && !(b.panic > 0) && !c.outside) { if (c.state !== 'use') { stop(c); return; } }
  if (b.panic > 0) {
    b.panic -= dt; if (c.state === 'use') { sim.leave(c); return; }
    if (b.mode !== 'flee') { const p = point(sim); go(sim, c, p.x, p.z, true); b.mode = 'flee'; }
    if (follow(sim, c) || b.panic <= 0) { stop(c); b.panic = 0; b.mode = 'pick'; b.wait = r.range(.5, 2); } return;
  }
  // When the next circle is announced people react at their own pace
  if (b.zoneSeen !== z.chosenAt) { b.zoneSeen = z.chosenAt; b.zoneAt = sim.t + r.range(.5, 9); }
  const late = c.outside, target = b.mode === 'go' && b.goal ? b.goal : c;
  if ((sim.t > b.zoneAt || late) && !sim.inNext(target, .3) && !(late && b.mode === 'go' && sim.inNext(b.goal, .3))) {
    if (c.state === 'use') { sim.leave(c); b.mode = 'pick'; return; }
    pick(sim, c, late || r() < .25);
  }
  if (late) b.run = true;
  if (c.state === 'use') {
    b.wait -= dt;
    if (c.st.type === 'chat' || c.st.type === 'meeting') { b.say = (b.say ?? r.range(.5, 3)) - dt; if (b.say < 0) { b.say = r.range(3, 7); if (sim.chars.some(o => o !== c && sim.alive(o) && dist(o, c) < 2.6 && o.talkT <= 0)) sim.talk(c); } }
    if (b.wait < 0) { sim.leave(c); b.mode = 'pick'; } return;
  }
  if (b.mode === 'go') {
    if (b.st && b.st.by !== null) { b.mode = 'pick'; b.wait = r.range(.2, .8); stop(c); return; }
    if (follow(sim, c)) { stop(c); if (b.mode !== 'go') return; if (b.st) { if (sim.use(c, b.st)) { b.wait = r.range(6, 17); b.mode = 'using'; } else { b.mode = 'pick'; b.wait = r.range(.2, .8); } } else { b.mode = 'pick'; b.wait = r.range(1.2, 4.2); c.face = r() * 6.28; } }
    return;
  }
  stop(c); if (sim.fx.dance && b.wait > 1 && r() < dt * .035) { sim.dance(c); return; } b.wait -= dt; if (b.wait <= 0) pick(sim, c);
}

function scared(sim, c, dt, rate) { // someone is pointing a gun at me
  const h = sim.hunter; if (!h || !h.gun || h.gunT < .5 || c.brain.panic > 0 || dist(h, c) > 7) return;
  if (Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) < .16 && sim.r() < rate * dt && sim.world.sees(h, c)) c.brain.panic = sim.r.range(2, 4);
}
export function npcBrain(sim, c, dt) { scared(sim, c, dt, .12); routine(sim, c, dt); }

export function hiderBrain(sim, c, dt) {
  const b = c.brain, h = sim.hunter, r = sim.r, eager = sim.role === 'hunter' ? 1 : sim.role === 'party' ? .55 : .3;
  if (c.stab || c.pickT) return; // committed
  if (c.low) { // ducked: stay down until it's calm, or he has found me
    stop(c); b.hideT -= dt; const d = dist(c, h), found = d < 5 && sim.watched(c); if (b.hideT > 0 && !found && d > 1.6 && !c.outside && !(sim.zone.shrinking && !sim.inNext(c, 0))) return;
    c.low = false; b.mode = 'pick'; b.wait = 0; b.panic = found ? 2.5 : 0; return;
  }
  if (c.state === 'free' && !c.outside && b.mode !== 'rescue' && b.mode !== 'stalk' && r() < dt * (b.panic > 0 || c.marked ? .7 : dist(c, h) < 12 ? .03 : 0) && !sim.watched(c) && sim.hide(c)) { b.hideT = r.range(3, 7); b.panic = 0; stop(c); return; }
  if (sim.fx.bananas && c.peels > 0 && c.state === 'free' && h.brain && dist(c, h) < 5 && Math.hypot(h.vx, h.vz) > 3 && Math.hypot(c.vx, c.vz) > 2 && r() < dt * 1.6) sim.dropPeel(c);
  if (b.mode === 'rescue') {
    if (b.panic > 0 || c.stun > 0 || sim.t > b.giveUp || dist(h, c) < 6 || !sim.chars.some(o => o.state === 'jailed')) { b.mode = 'pick'; b.wait = 0; } else { if (follow(sim, c)) { stop(c); if (!sim.pickLock(c)) { b.mode = 'pick'; b.wait = 0; } } else b.mode = 'rescue'; return; }
  }
  if (sim.fx.jailbreak && sim.t > (b.save || 0)) { b.save = sim.t + 2; const j = sim.chars.filter(o => o.state === 'jailed'); if (j.length && c.state !== 'carried' && Math.hypot(h.x, h.z - 3) > 11 && Math.hypot(c.x, c.z) < 26 && !sim.chars.some(o => o.brain.mode === 'rescue') && r() < (j.some(o => o.isPlayer) ? .3 : .09)) { sim.leave(c); if (c.state !== 'use') { go(sim, c, JAIL.dropX + r.range(-.6, .6), JAIL.dropZ + .3, r() < .5); b.mode = 'rescue'; b.giveUp = sim.t + 22; return; } } }
  scared(sim, c, dt, .45);
  if (b.mode === 'stalk') {
    const d = dist(c, h), seen = Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) < 1.1 && sim.world.sees(h, c);
    b.stalkT += dt; b.seenT = seen ? b.seenT + dt : 0;
    if (!sim.alive(h) || b.stalkT > 16 || b.panic > 0 || (b.seenT > .35 && d < 8)) { c.gun = false; b.mode = 'pick'; b.wait = r.range(0, 1); b.next = sim.t + r.range(35, 60); stop(c); return; }
    if (b.knife && d < 1.6 && sim.stabTarget(c)) { sim.assassinate(c); return; }
    if (!b.knife && d < 3.4 && sim.behind(c)) {
      stop(c); if (!c.gun) { c.gun = true; sim.emit('draw', { id: c.id, x: c.x, z: c.z }); if (!h.isPlayer && r() < .6) h.brain.alarm = c.id; } c.aimYaw = Math.atan2(h.x - c.x, h.z - c.z);
      if (c.gunT > 1) { const l = Math.max(.01, d); sim.shoot(c, [c.x, 1.3, c.z], [(h.x - c.x) / l, 0, (h.z - c.z) / l]); }
      return;
    }
    c.gun = false; if (sim.t > (b.re || 0)) { b.re = sim.t + .5; const gap = b.knife ? 1 : 1.8; go(sim, c, h.x - Math.sin(h.yaw) * gap, h.z - Math.cos(h.yaw) * gap, d > 9); }
    if (follow(sim, c)) stop(c); b.mode = 'stalk'; return;
  }
  // Change shirt when nobody is looking; urgent after escaping, because the hunter knows this one
  if (c.state === 'free' && b.panic <= 0) {
    if (r() < dt * (c.marked ? 2 : .05) && !sim.watched(c)) sim.swapShirt(c);
    if (c.marked && b.mode === 'go' && sim.t > (b.seek || 0)) { b.seek = sim.t + 3; const o = sim.chars.filter(o => o !== c && o !== h && sim.alive(o) && o.state !== 'carried' && sim.inNext(o, 0)).sort((p, q) => dist(p, c) - dist(q, c))[0]; if (o) { b.st = null; go(sim, c, o.x, o.z); } }
  }
  // Little human slips a sharp hunter can spot
  if (c.state === 'use' && !b.slipped && c.useT > 1 && c.useT < 1.2) { b.slipped = true; if (r() < .22) { sim.leave(c); b.mode = 'pick'; b.wait = r.range(1, 3); } }
  if (c.state !== 'use') { b.slipped = false; if (b.mode === 'pick' && !b.loiter && b.wait > 0) { b.loiter = true; if (r() < .3) b.wait += r.range(2, 5); } if (b.mode === 'go') b.loiter = false; }
  if (sim.t > b.next && !c.outside && !sim.zone.shrinking && dist(c, h) < 13 && c.state !== 'carried') {
    b.next = sim.t + r.range(4, 9);
    const seen = Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) < 1.3;
    if (!seen && r() < .22 * eager && !sim.chars.some(o => o.brain.mode === 'stalk')) { sim.leave(c); b.mode = 'stalk'; b.knife = r() < .4; b.stalkT = 0; b.seenT = 0; b.re = 0; if (c.state !== 'use') return; }
  }
  routine(sim, c, dt);
}

// The hunter bot is not told who the hiders are. It scores behaviour it can see and hear.
export function hunterBrain(sim, c, dt) {
  const b = c.brain, r = sim.r, sus = b.sus, far = sim.isDark() ? .45 : 1;
  if (c.stun > 0 || c.rope) { stop(c); return; }
  if (b.alarm !== undefined) { // heard a gun being drawn right behind
    const o = sim.chars[b.alarm]; b.alarm = undefined; if (!c.carry && sim.alive(o)) { b.target = o; b.chase = 0; b.aim = .5; b.re = 0; b.grab = false; sus[o.id] = 90; }
  }
  if (c.carry) { if (b.mode !== 'carry') { b.mode = 'carry'; go(sim, c, JAIL.dropX, JAIL.dropZ); } if (follow(sim, c)) go(sim, c, JAIL.dropX, JAIL.dropZ); return; }
  if (b.mode === 'carry') b.mode = 'pick';
  if (b.heard) {
    const d = dist(c, b.heard), e = 1.5 + d * .1, p = { x: b.heard.x + r.range(-e, e), z: b.heard.z + r.range(-e, e) }; b.heard = null;
    if (d < 26) { for (const o of sim.chars) { const q = dist(o, p); if (o !== c && q < 5) sus[o.id] = (sus[o.id] || 0) + 26 * (1 - q / 5); } if (!b.target && sim.inNext(p, 0)) { go(sim, c, p.x, p.z, d > 10); b.mode = 'patrol'; } }
  }
  if ((b.tick -= dt) <= 0) {
    b.tick = .25; let best = null, bs = Math.max(48, 68 - sim.t * .1) + Math.max(0, sim.staff - 3) + (c.hp <= 35 ? 25 : 0);
    for (const o of sim.chars) {
      if (o === c || !sim.alive(o)) continue; const d = dist(c, o); let s = (sus[o.id] || 0); s -= Math.sign(s) * .25;
      if (d < 15 * far && Math.abs(angDiff(c.yaw, Math.atan2(o.x - c.x, o.z - c.z))) < 1.15 && sim.world.sees(c, o)) {
        if (o.low) s += 5; if (o.gun) s += 60; if (o.idleT > 4.5) s += 2.2; if (o.runT > 1 && !o.outside && !sim.zone.shrinking && !b.noise) s += 1.6;
        if (o.state === 'use' && o.useT > 24) s += .7; if (o.fidget && sim.t - o.fidget < .3) s += 14; if (o.pickT) s += 30; if (o.state === 'free' && d < 3) s += .5;
      }
      sus[o.id] = s; const score = s - d * .5; if (score > bs) { bs = score; best = o; }
    }
    b.noise = Math.max(0, (b.noise || 0) - .25);
    if (!b.target && best) { b.target = best; b.chase = 0; b.aim = 0; b.re = 0; b.grab = r() < .6 && Math.hypot(best.x - JAIL.dropX, best.z - JAIL.dropZ) < 20; }
  }
  const t = b.target;
  if (t) {
    b.chase += dt; const d = dist(c, t);
    if (!sim.alive(t) || b.chase > 9) { if (sim.alive(t)) sus[t.id] = 15; b.target = null; c.gun = false; b.mode = 'pick'; stop(c); return; }
    if (t.low && !sim.world.sees(c, t)) { b.lost = (b.lost || 0) + dt; if (b.lost > 1.6) { b.lost = 0; sus[t.id] = 20; b.target = null; c.gun = false; b.mode = 'look'; b.wait = 2; stop(c); return; } } else b.lost = 0; // ducked out of sight: he loses the trail
    const see = d < 11 * far && sim.world.sees(c, t); if (b.chase > 5 && see) b.grab = false;
    if (b.grab) { if (d > 3 && d < 7 && r() < .03 && sim.lassoTarget(c) === t) { stop(c); sim.lasso(c, t); return; } if (d < 1.4) { stop(c); c.face = Math.atan2(t.x - c.x, t.z - c.z); if (Math.abs(angDiff(c.yaw, c.face)) < .8) { sim.grab(c, t); b.noise = 4; b.target = null; b.mode = 'pick'; } return; } }
    else if (see && d < 7.5) {
      stop(c); c.gun = true; c.aimYaw = Math.atan2(t.x - c.x, t.z - c.z); b.aim += dt;
      if (b.aim > 1.1) { b.aim = .3; b.noise = 5; const a = c.aimYaw + r.range(-.05, .05) * (Math.hypot(t.vx, t.vz) > 1 ? 1.5 : .7); sim.shoot(c, [c.x, 1.25, c.z], [Math.sin(a), (sim.outline(t).chest - 1.25) / Math.max(1, d), Math.cos(a)]); }
      return;
    }
    if (sim.t > b.re) { b.re = sim.t + .5; go(sim, c, t.x, t.z, d > 4 || b.chase > 2); } if (follow(sim, c)) { c.mx = (t.x - c.x) / (d || 1); c.mz = (t.z - c.z) / (d || 1); } return;
  }
  c.gun = false;
  // Every so often he checks over his shoulder; anyone creeping close behind him looks suspicious
  if (b.mode === 'patrol' && !c.outside && sim.t > (b.glance ??= sim.t + r.range(4, 9))) {
    if (!b.glanceT) { b.glanceT = sim.t + r.range(.9, 1.5); b.back = c.yaw + Math.PI * r.range(.85, 1.15); }
    stop(c); c.face = b.back; if (sim.t < b.glanceT) return;
    for (const o of sim.chars) if (o !== c && sim.alive(o) && dist(o, c) < 5 && Math.abs(angDiff(c.yaw, Math.atan2(o.x - c.x, o.z - c.z))) < 1 && sim.world.sees(c, o)) sus[o.id] = (sus[o.id] || 0) + (Math.hypot(o.vx, o.vz) > .5 ? 5 : 0);
    b.glanceT = 0; b.glance = sim.t + r.range(5, 11); c.face = null;
  }
  if (b.mode === 'patrol') {
    if (c.outside || !sim.inNext(b.goal, -2)) { if (!b.fixing) { b.fixing = true; const p = point(sim); go(sim, c, p.x, p.z, c.outside); } } else b.fixing = false;
    if (follow(sim, c)) { stop(c); b.mode = 'look'; b.wait = r.range(1.2, 3); b.fixing = false; } return;
  }
  stop(c); b.wait -= dt; if (b.mode === 'look' && r() < dt * .9) b.lookYaw = c.yaw + r.range(-2.2, 2.2); c.face = b.lookYaw ?? null;
  if (b.wait <= 0 || b.mode !== 'look') { const l = sim.chars.filter(o => o !== c && sim.alive(o) && sim.inNext(o, 0)), p = l.length && r() < .75 ? r.pick(l) : point(sim); go(sim, c, p.x, p.z, c.outside); b.mode = 'patrol'; b.lookYaw = null; }
}
