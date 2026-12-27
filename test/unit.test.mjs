// Unit tests. Run with: npm test   (uses Node's own test runner, nothing to install)
import { aim } from '../src/aim.js';
import { CAST } from '../src/cast.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, RULES, RADII, COWBOY } from '../src/sim.js';
import { World, JAIL } from '../src/world.js';
import { QUALITY, resolution } from '../src/render.js';
import { buildParts, drawPerson } from '../src/people.js';
import { buildScene } from '../src/scene.js';
import { angDiff, clamp, dist, mat, mul, tr, ry, rng } from '../src/math.js';

const near = (a, b, e = 1e-4) => assert.ok(Math.abs(a - b) < e, `${a} is not close to ${b}`);
// A quiet match: everybody parked far away, no bots thinking, no luck involved
function scene(role = 'hider', luck = .99) {
  const s = new Sim({ role, seed: 7 }); for (const c of s.chars) { s.release(c); Object.assign(c, { posing: !c.isPlayer, state: 'free', x: -13, z: -3.8, mx: 0, mz: 0, vx: 0, vz: 0 }); }
  s.r = Object.assign(() => luck, { range: a => a, pick: a => a[0] }); const by = r => s.chars.filter(c => c.role === r); return { s, p: s.player, h: s.hunter, moles: by('hider'), staff: by('npc') };
}
const put = (c, x, z, yaw = 0) => Object.assign(c, { x, z, yaw });
const run = (s, sec) => { for (let i = 0; i < sec * 60 && !s.over; i++) s.step(1 / 60); };
const types = s => s.events.map(e => e.type);
const arm = c => Object.assign(c, { gun: true, gunT: 1, cool: 0 });

const PARTS = buildParts();
function body(t) { // measured on the drawn figure itself, seen from the front of the shot
  const c = { ...t, x: 0, z: 0, vis: null, idleT: 0 }, b = t && { body: 0, head: 0, top: 0 }, chest = new Sim({ role: 'hider', seed: 1 }).outline(t).chest; for (let i = 0; i < 40; i++) { b.body = b.head = b.top = 0;
    drawPerson(c, 1, 1 / 60, (n, M) => { if (!['torso', 'bulk', 'upper', 'fore', 'head'].includes(n)) return; const d = PARTS[n].data, V = d instanceof ArrayBuffer ? new Float32Array(d) : new Float32Array(d.buffer, d.byteOffset, d.byteLength >> 2); for (let j = 0; j < V.length; j += 5) { const x = Math.abs(M[0] * V[j] + M[4] * V[j + 1] + M[8] * V[j + 2] + M[12]), y = M[1] * V[j] + M[5] * V[j + 1] + M[9] * V[j + 2] + M[13]; if (n === 'head') { b.head = Math.max(b.head, x); b.top = Math.max(b.top, y); } else if (Math.abs(y - chest) < .12) b.body = Math.max(b.body, x); } }); } return b;
}

describe('graphics are never downgraded', () => {
  test('no quality level draws fewer pixels than the window has', () => { for (const q of Object.values(QUALITY)) { const [w, h] = resolution(1536, 864, 1, q); assert.ok(w >= 1536 && h >= 864); assert.ok(q.aa >= 2, 'edges are smoothed'); } });
  test('Medium and High match a 125% scaled screen exactly', () => { for (const k of ['medium', 'high']) assert.deepEqual(resolution(1536, 864, 1.25, QUALITY[k]), [1920, 1080]); });
  test('zoomed-out browsers and tiny windows are handled', () => { assert.deepEqual(resolution(1000, 500, .5, QUALITY.medium), [1000, 500]); assert.deepEqual(resolution(0, 0, 1, QUALITY.low), [2, 2]); });
  test('models contain no broken points', () => { const all = [...Object.entries(buildParts()), ...Object.entries(buildScene(new World()))]; for (const [k, m] of all) { const f = new Float32Array(m.data), n = f.length / 5; assert.ok(m.count > 0, k); for (let i = 0; i < n; i++) assert.ok(Number.isFinite(f[i * 5] + f[i * 5 + 1] + f[i * 5 + 2]), k); assert.ok(m.index.every(i => i < n), k); } });
});

describe('maths', () => {
  test('angles take the short way round', () => { near(angDiff(3, -3), 2 * Math.PI - 6); near(angDiff(0, 7 * Math.PI), Math.PI, 1e-3); });
  test('clamp', () => { assert.equal(clamp(5, 0, 1), 1); assert.equal(clamp(-5, 0, 1), 0); });
  test('turning then moving goes the right way', () => { const m = mat(); ry(m, Math.PI / 2); tr(m, 0, 0, 2); near(m[12], 2); near(m[14], 0); const o = mul(mat(), mat(), m); near(o[12], 2); });
  test('same seed gives the same match', () => { const a = rng(3), b = rng(3); for (let i = 0; i < 50; i++) assert.equal(a(), b()); });
});

describe('office', () => {
  const w = new World();
  test('every task spot can be reached', () => { for (const s of w.stations) { const p = w.pos(w.nearest(s.ax, s.az)); assert.ok(Math.hypot(p.x - s.ax, p.z - s.az) < .75, `${s.type} at ${s.x},${s.z}`); } });
  test('paths never cross furniture', () => { const r = rng(1); for (let i = 0; i < 60; i++) { const a = w.pos(r.pick(w.cells)), b = w.pos(r.pick(w.cells)); let at = a; const path = w.path(a.x, a.z, b.x, b.z); for (const q of path) { assert.ok(w.clear(at.x, at.z, q.x, q.z)); at = q; } if (dist(a, b) > 1) near(dist(at, b), 0, .01); } });
  test('running anywhere, for minutes, never ends up inside furniture or a wall', () => {
    const r = rng(5); let worst = 0, where = '';
    for (let n = 0; n < 40; n++) { const p = w.pos(r.pick(w.cells)); let a = 0; for (let i = 0; i < 1800; i++) { if (i % 40 === 0) a = r() * 6.28; p.x += Math.sin(a) * RULES.lunge / 60; p.z += Math.cos(a) * RULES.lunge / 60; w.collide(p, RULES.radius); for (const b of w.boxes) { const deep = Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z); if (deep > worst) { worst = deep; where = `${p.x.toFixed(2)},${p.z.toFixed(2)}`; } } } }
    assert.ok(worst < .03, `sank ${worst.toFixed(3)} m into something at ${where}`);
  });
  test('walls block sight, glass does not', () => { assert.equal(w.sees({ x: -14, z: -18.5 }, { x: -18, z: -18.5 }), false); assert.equal(w.sees({ x: -26, z: -9 }, { x: -26, z: -11 }), true); });
});

describe('match setup', () => {
  test('4 players and 9 staff', () => { const n = {}; for (const c of new Sim({ role: 'hunter', seed: 1 }).chars) n[c.role] = (n[c.role] || 0) + 1; assert.deepEqual(n, { hunter: 1, hider: 3, npc: 9 }); });
  test('the hunter is a cowboy and nobody else is', () => { const s = new Sim({ role: 'hider', seed: 1 }); assert.ok(s.hunter.look.macho && s.hunter.look.hat); assert.ok(s.chars.every(c => c === s.hunter || !c.look.macho)); });
  test('everyone starts in a different shirt', () => { for (let i = 0; i < 30; i++) { const s = new Sim({ role: 'hider', seed: i }); assert.equal(new Set(s.chars.map(c => c.look.top)).size, s.chars.length); } });
  test('the hunter never starts next to the player', () => { for (let i = 0; i < 30; i++) { const s = new Sim({ role: 'hider', seed: i }); assert.ok(dist(s.hunter, s.player) >= 14); } });
});

describe('shrinking area', () => {
  test('starts shrinking every 20 seconds and moles whistle', () => { const { s, moles } = scene('hunter'); for (const c of s.chars) c.hp = 1e9; const shrinks = [], whistled = new Set(); while (s.t < 62) { s.step(1 / 60); for (const e of s.events) { if (e.type === 'shrink') shrinks.push(Math.round(s.t)); if (e.type === 'whistle') { whistled.add(e.id); assert.equal(s.chars[e.id].role, 'hider'); } } s.events.length = 0; } assert.deepEqual(shrinks, [20, 40, 60]); assert.equal(whistled.size, moles.length); });
  test('each new circle fits inside the last', () => { const s = new Sim({ role: 'hunter', seed: 4 }); for (const c of s.chars) { c.hp = 1e9; c.posing = true; } while (s.t < s.matchTime - 5) { const z = s.zone; assert.ok(Math.hypot(z.nx - z.x, z.nz - z.z) + z.nr <= z.r + .01 || z.shrinking); s.step(1 / 60); } near(s.zone.r, s.radii.at(-1)); });
  test('outside hurts, inside does not', () => { const { s, p, h } = scene(); s.zone.r = 20; put(p, 0, 7); put(h, -26, -12); run(s, 1); assert.equal(p.hp, 100); assert.ok(h.hp < 98 && h.hp > 95); });
  test('the whole office is open for the first 20 seconds', () => { const s = new Sim({ role: 'hunter', seed: 2 }); for (const c of s.chars) { c.posing = true; c.hp = 100; } for (const c of s.world.cells) { const p = s.world.pos(c); assert.ok(s.inArea(p.x, p.z)); } run(s, 19.9); assert.equal(s.zone.r, RADII.m[0]); assert.ok(s.chars.every(c => c.hp === 100)); });
  test('nobody can walk out: player, hunter, staff or a mole', () => { for (const role of ['hider', 'hunter']) { const { s } = scene(role); Object.assign(s.zone, { x: 0, z: 9, r: 4 }); for (const c of s.chars) { for (const o of s.chars) put(o, -13, -3.8); for (let a = 0; a < 6.28; a += .5) { put(c, 0, 9); c.hp = 1e9; c.vx = c.vz = 0; for (let i = 0; i < 180; i++) { c.mx = Math.sin(a); c.mz = Math.cos(a); c.run = true; const x = c.x, z = c.z; s.stepChar(c, 1 / 60); assert.ok(s.inArea(c.x, c.z, .499), `${c.role} got into the wall`); assert.ok(Math.hypot(c.x - x, c.z - z) < .3); } c.mx = c.mz = 0; } } } });
  test('someone the wall closed over can walk back in', () => { const { s, p } = scene(); Object.assign(s.zone, { x: 0, z: 9, r: 4 }); put(p, -6, 9); p.mx = 1; run(s, 2.5); assert.ok(s.inArea(p.x, p.z)); assert.ok(p.hp < 100); });
  test('crowding cannot push anyone through the wall', () => { const { s, p, staff } = scene(); Object.assign(s.zone, { x: 0, z: 9, r: 4 }); put(p, 0, 12.97); for (const [i, n] of staff.entries()) put(n, (i - 1) * .1, 12.7); for (let i = 0; i < 120; i++) { s.separate(1 / 60); assert.ok(s.inArea(p.x, p.z, -1e-6)); } });
  test('the wall does not drag people along when it closes', () => { const { s, p } = scene(); Object.assign(s.zone, { x: 0, z: 9, r: 4 }); put(p, -3.4, 9); for (let i = 0; i < 60; i++) { s.zone.r -= .02; s.stepChar(p, 1 / 60); s.separate(1 / 60); } near(p.x, -3.4, .01); assert.ok(!s.inArea(p.x, p.z)); });
  test('every secret on offer can always be reached', () => { for (let i = 0; i < 12; i++) { const s = new Sim({ role: 'hider', seed: i }); for (const c of s.chars) { c.posing = true; c.hp = 1e9; } while (!s.over) { s.step(1 / 10); assert.ok(s.zone.shrinking || s.secrets.every(q => s.openSpot(q))); } } });
  test('breaking free at the edge keeps you inside', () => { const { s, p, h } = scene(); Object.assign(s.zone, { x: 0, z: 9, r: 4 }); put(h, 0, 12.8, Math.PI); put(p, 0, 11.8); s.grab(h, p); p.x = h.x; p.z = h.z; p.yaw = h.yaw; s.free(p); assert.ok(s.inArea(p.x, p.z)); });
  test('tasks outside the area cannot be used', () => { const { s, p } = scene(); const st = s.world.stations.find(q => q.x < -20 && q.z < -12); Object.assign(s.zone, { x: 0, z: 5, r: 10 }); put(p, st.ax, st.az); assert.equal(s.use(p, st), false); assert.equal(s.nearStation(p), null); });
  test('the cell can always be reached, all match long', () => { for (let i = 0; i < 25; i++) { const s = new Sim({ role: 'hunter', seed: i }); for (const c of s.chars) { c.posing = true; c.hp = 1e9; } while (!s.over) { s.step(1 / 10); assert.ok(s.inArea(JAIL.dropX, JAIL.dropZ, .5), `seed ${i} at ${s.t.toFixed(0)}s`); } } });
  test('hiders win when time runs out', () => { const { s } = scene(); for (const c of s.chars) c.hp = 1e9; run(s, s.matchTime + 1); assert.equal(s.over.winner, 'hiders'); assert.equal(s.over.why, 'time'); });
});

describe('hunter', () => {
  test('shooting a mole removes it without a penalty', () => { const { s, p, moles } = scene('hunter'); put(p, 0, 9); put(moles[0], 0, 6); arm(p); assert.ok(s.shoot(p, [0, 1.3, 9], [0, 0, -1])); assert.equal(moles[0].state, 'dead'); assert.equal(p.hp, 100); });
  test('each innocent shot costs 18 health with 9 staff, and the sixth loses the match', () => { const { s, p, staff } = scene('hunter'); put(p, 0, 9); for (let i = 0; i < 6; i++) { assert.ok(!s.over); put(staff[i], 0, 6); arm(p); s.shoot(p, [0, 1.3, 9], [0, 0, -1]); assert.equal(p.hp, Math.max(0, 100 - 18 * (i + 1))); assert.equal(s.events.filter(e => e.type === 'wrong').at(-1).cost, 18); } assert.equal(s.over.winner, 'hiders'); assert.equal(s.over.why, 'mistakes'); });
  test('mistakes cost less in a bigger crowd, never nothing', () => { const cost = [3, 9, 12, 19].map(n => Sim.prototype.blame.call({ staff: n }, RULES.npcShotPenalty)); assert.equal(cost[0], 34); for (let i = 1; i < 4; i++) assert.ok(cost[i] < cost[i - 1] && cost[i] >= 10, cost.join()); });
  test('a bullet hits exactly the figure you see: every character, front and side, head, body, legs and the air around them', () => {
    for (const cast of CAST) for (const yaw of [0, Math.PI / 2]) {
      const { s, p, moles } = scene('hunter'), t = moles[0]; put(p, 0, 9); put(t, 0, 3, yaw); t.look = { ...cast, top: '#33689f' }; const seen = body(t), at = (x, y) => { const l = Math.hypot(6, y - 1.3); return s.trace(p, [x, 1.3, 9], [0, (y - 1.3) / l, -6 / l]).hit === t; }, b = s.outline(t);
      for (const x of [0, seen.body * .6, -seen.body * .6]) assert.ok(at(x, b.chest), `${cast.id}: a clear hit at ${x.toFixed(2)} misses`); assert.ok(at(0, b.neck + .1), cast.id + ' head');
      for (const x of [seen.body + .09, -seen.body - .09]) assert.ok(!at(x, b.chest), `${cast.id}, yaw ${yaw.toFixed(1)}: hit ${(Math.abs(x)).toFixed(2)} m to the side of a body ${seen.body.toFixed(2)} wide`); assert.ok(!at(0, seen.top + .07), cast.id + ': hit above the head'); assert.ok(!at(seen.head + .09, b.neck + .12), cast.id + ': hit beside the head');
    }
  });
  test('the mouse gets no aim help, the arrow keys only up and down', () => {
    const { s, p, moles } = scene('hunter'), t = moles[0]; put(p, 0, 9, Math.PI); for (const z of [6.5, 5, 3]) { put(t, 0, z); const n = 12 - z, look = (side, y) => { const a = Math.atan2(side, n); return { eye: [0, 1.9, 12], at: [Math.sin(a) * 10, 1.9 + y * 10, 12 - Math.cos(a) * 10] }; }, hit = (cam, arrows) => { const a = aim(s, cam, arrows); return s.trace(p, a.o, a.d, a.skip).hit; }, b = s.outline(t), level = (b.chest - 1.9) / n;
      for (const arrows of [false, true]) { assert.equal(hit(look(0, level), arrows), t); for (const side of [-1, -.6, .6, 1]) assert.equal(hit(look(side, level), arrows), null, `${side} m to the side from ${n} m still hit`); } assert.equal(hit(look(0, .05), false), null, 'the mouse aims over the head'); assert.equal(hit(look(0, .05), true), t, 'the arrow keys find the height'); }
  });
  test('walls stop bullets', () => { const { s, p, moles } = scene('hunter'); put(p, -14, -18.5); put(moles[0], -18, -18.5); arm(p); s.shoot(p, [-14, 1.3, -18.5], [-1, 0, 0]); assert.notEqual(moles[0].state, 'dead'); });
  test('cannot shoot while reloading', () => { const { s, p } = scene('hunter'); put(p, 0, 9); arm(p); assert.ok(s.shoot(p, [0, 1.3, 9], [0, 0, -1])); assert.equal(s.shoot(p, [0, 1.3, 9], [0, 0, -1]), false); });
  test('grabs a mole and jails it at the cell', () => { const { s, p, moles } = scene('hunter'); put(p, 0, 8, Math.PI); p.aimYaw = Math.PI; put(moles[0], 0, 7); assert.ok(s.grab(p)); assert.equal(moles[0].state, 'carried'); put(p, JAIL.dropX, JAIL.dropZ + .5); s.step(1 / 60); assert.equal(moles[0].state, 'jailed'); });
  test('wins when every mole is gone', () => { const { s, moles } = scene('hunter'); for (const m of moles) s.hurt(m, 999, 'shot'); assert.equal(s.over.winner, 'hunter'); });
  test('a carried mole can break free', () => { const { s, p, h } = scene(); put(h, 0, 8, Math.PI); put(p, 0, 7); h.isPlayer = true; s.grab(h, p); run(s, RULES.holdTime - .5); assert.equal(p.state, 'carried'); run(s, .6); assert.equal(p.state, 'free'); assert.ok(p.marked && h.stun > 0); });
});

describe('hider: gun', () => {
  const shot = yaw => { const x = scene(); put(x.p, 0, 9); put(x.h, 0, 6, yaw); arm(x.p); x.s.shoot(x.p, [0, 1.3, 9], [0, 0, -1]); return x; };
  test('a shot in the back wins', () => assert.equal(shot(Math.PI).s.over?.why, 'backshot'));
  test('from the front the vest stops it', () => { const { s, h } = shot(0); assert.equal(s.over, null); assert.equal(h.hp, 100); assert.ok(types(s).includes('vest')); });
});

describe('hider: assassination', () => {
  test('works from behind', () => { const { s, p, h } = scene(); put(p, 0, 7); put(h, 0, 9.4); assert.ok(s.assassinate(p)); run(s, 2); assert.equal(s.over?.why, 'assassin'); assert.equal(s.over.winner, 'hiders'); });
  test('works while he is walking away', () => { const { s, p, h } = scene(); put(p, -6, 8.5); put(h, -3.6, 8.5, Math.PI / 2); h.mx = 1; assert.ok(s.assassinate(p)); run(s, 2); assert.equal(s.over?.why, 'assassin'); });
  test('one press always lands on a hunter who stands still or runs, from any distance, at full speed, alone or online', () => {
    for (const online of [false, true]) for (const flee of [0, 1]) for (let d = .5; d < RULES.stabRange; d += .1) for (const v of [0, RULES.run]) { const { s, p, h } = scene(); if (online) p.remote = h.remote = true; put(h, 0, 9); put(p, 0, 9 - d); p.vz = v; if (flee && !online) { h.mz = 1; h.run = true; } assert.ok(s.assassinate(p), 'offered at ' + d.toFixed(1)); run(s, 2.2); assert.equal(s.over?.why, 'assassin', `online ${online}, flee ${flee}, from ${d.toFixed(1)} m at ${v} m/s`); }
  });
  test('the lunge never carries you through a hunter who drifts back towards you', () => {
    for (let d = 1; d < 2.6; d += .05) { const { s, p, h } = scene(); p.remote = h.remote = true; put(h, 0, 9); put(p, .01, 9 - d); p.vz = RULES.run; assert.ok(s.assassinate(p)); for (let i = 0; i < 130 && !s.over; i++) { h.z -= .4 / 60; s.step(1 / 60); assert.ok(p.z < h.z, `went through him from ${d.toFixed(2)} m`); } assert.equal(s.over?.why, 'assassin', `from ${d.toFixed(2)} m`); }
  });
  test('refused from the front, from too far, and through a wall', () => { const { s, p, h } = scene(); put(p, 0, 7); put(h, 0, 9, Math.PI); assert.equal(s.assassinate(p), false); put(h, 0, 7 + RULES.stabRange + .2, 0); assert.equal(s.assassinate(p), false); put(p, -15.4, -18.9); put(h, -17, -18.9, -Math.PI / 2); assert.equal(s.assassinate(p), false); });
  test('fails if he turns round, then needs a pause', () => { const { s, p, h } = scene(); put(p, 0, 7); put(h, 0, 9); s.assassinate(p); run(s, .15); h.yaw = Math.PI; run(s, .5); assert.equal(s.over, null); assert.ok(types(s).includes('stabfail')); assert.ok(p.stabCool > 0); h.yaw = 0; assert.equal(s.assassinate(p), false); });
  test('staff and the hunter cannot do it', () => { const { s, h, staff } = scene(); put(staff[0], 0, 7); put(h, 0, 8); assert.equal(s.assassinate(staff[0]), false); assert.equal(s.assassinate(h), false); });
  test('runs by itself to catch up from behind, walks when close', () => { const { s, p, h } = scene(); put(p, 0, 7); put(h, 0, 13); p.mz = 1; assert.equal(s.autoRun(p), true); put(h, 0, 10); assert.equal(s.autoRun(p), false); put(h, 0, 13, Math.PI); assert.equal(s.autoRun(p), false); });
});

describe('hider: shirt change', () => {
  test('copies the nearest person only', () => { const { s, p, staff } = scene(); put(p, 0, 7); put(staff[0], 2, 7); put(staff[1], 1, 7); s.swapShirt(p); assert.equal(p.look.top, staff[1].look.top); });
  test('never copies the hunter', () => { const { s, p, h } = scene(); put(p, 0, 7); put(h, 1, 7); assert.equal(s.swapTarget(p), null); assert.equal(s.swapShirt(p), false); assert.notEqual(p.look.top, COWBOY.top); });
  test('leaves the other person unchanged and has a cooldown', () => { const { s, p, staff } = scene(); put(p, 0, 7); put(staff[0], 1, 7); const was = staff[0].look.top; s.swapShirt(p); assert.equal(staff[0].look.top, was); put(staff[1], .5, 7); assert.equal(s.swapTarget(p), null); run(s, RULES.swapReload + .1); assert.ok(s.swapTarget(p)); });
  test('only the hunter seeing it gives you away', () => { for (const [yaw, seen] of [[0, false], [Math.PI, true]]) { const { s, p, h, staff } = scene(); put(p, 0, 7); put(staff[0], 1, 7); put(h, 0, 11, yaw); s.swapShirt(p); assert.equal(s.events.at(-1).seen, seen); assert.equal((h.brain.sus[p.id] || 0) > 50, seen); } });
});

describe('hider: secrets', () => {
  test('switched off they are gone; switched on three are always on offer, and stealing takes 3 seconds', () => { const { s, p } = scene(); assert.equal(s.secrets.length, 0); s.fx = { secrets: true }; s.dealSecrets(); assert.equal(s.secrets.length, 3); const st = s.secrets[0]; s.zone.r = 99; put(p, st.ax, st.az); assert.ok(s.use(p, st)); run(s, RULES.secretTime - .3); assert.ok(s.secrets.includes(st)); run(s, .6); assert.ok(!s.secrets.includes(st)); assert.equal(s.secrets.length, 3); assert.ok(types(s).includes('secret')); });
  test('two people cannot use the same spot', () => { const { s, p, staff } = scene(); const st = s.world.stations[0]; s.use(p, st); assert.equal(s.use(staff[0], st), false); });
});

test('full bot matches always finish with nobody lost outside the building', () => { for (let i = 0; i < 6; i++) { const s = new Sim({ role: i % 2 ? 'hider' : 'hunter', seed: 100 + i }); s.player.isPlayer = false; s.player = null; while (!s.over) { s.step(1 / 30); s.events.length = 0; assert.ok(s.t < s.matchTime + 1); for (const c of s.chars) assert.ok(Number.isFinite(c.x + c.z + c.yaw) && Math.abs(c.x) < s.world.hx && Math.abs(c.z) < s.world.hz); } } });
