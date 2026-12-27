// Plays full bot-only matches without graphics: catches broken rules, unreachable tasks and bad balance.
import { Sim } from '../src/sim.js';
import { World } from '../src/world.js';
import { cleanExtras } from '../src/cast.js';
const w = new World(); let bad = 0;
for (const s of w.stations) { const p = w.pos(w.nearest(s.ax, s.az)), d = Math.hypot(p.x - s.ax, p.z - s.az); if (d > .75) { bad++; console.log('hard to reach:', s.type, s.x.toFixed(1), s.z.toFixed(1), d.toFixed(2)); } }
console.log(`${w.stations.length} stations, ${bad} hard to reach, ${w.boxes.length} solids`);
{ // shirts: copied from the nearest person, never the hunter, and only the hunter's own eyes give it away
  const s = new Sim({ role: 'hider', seed: 5 }), p = s.player, h = s.hunter, o = s.chars.find(c => c.role === 'npc'), put = (c, x, z) => Object.assign(c, { x, z });
  if (new Set(s.chars.map(c => c.look.top)).size !== s.chars.length) throw Error('shirts not unique at start');
  for (const c of s.chars) put(c, -13, -13); put(p, 0, 7); put(h, 0, 8); h.yaw = 0; if (s.swapTarget(p)) throw Error('can copy the hunter');
  put(o, 1, 7); if (!s.swapShirt(p) || p.look.top !== o.look.top || s.events.at(-1).seen) throw Error('quiet swap failed'); if (s.swapTarget(p)) throw Error('no cooldown');
  p.swapCool = 0; p.look.top = '#000000'; h.yaw = Math.PI; if (!s.swapShirt(p) || !s.events.at(-1).seen) throw Error('hunter missed a swap in plain sight');
}
{ // assassination: only from right behind, and turning round stops it
  const set = () => { const s = new Sim({ role: 'hider', seed: 9 }), p = s.player, h = s.hunter; for (const c of s.chars) Object.assign(c, { posing: true, state: 'free', x: -13, z: -13 }); Object.assign(p, { x: 0, z: 7 }); Object.assign(h, { x: 0, z: 8.2, yaw: 0 }); s.r = Object.assign(() => .99, { range: a => a, pick: a => a[0] }); return [s, p, h]; };
  const run = (s, n) => { for (let i = 0; i < n * 60 && !s.over; i++) s.step(1 / 60); };
  let [s, p, h] = set(); if (!s.assassinate(p)) throw Error('stab refused'); run(s, 2); if (s.over?.why !== 'assassin' || s.over.winner !== 'hiders') throw Error('stab did not win');
  [s, p, h] = set(); h.yaw = Math.PI; if (s.assassinate(p)) throw Error('stab from the front'); [s, p, h] = set(); p.z = 4.5; if (s.assassinate(p)) throw Error('stab from too far');
  [s, p, h] = set(); s.assassinate(p); run(s, .2); h.yaw = Math.PI; run(s, 1); if (s.over || !p.stabCool) throw Error('turning round did not stop the stab');
}
let swaps = 0;
const N = Number(process.argv[2]) || 20, role = process.argv[3] || 'hunter', from = Number(process.argv[4]) || 0, wins = {}, why = {}; let time = 0, npcDead = 0, zoneDead = 0, ms = 0, steps = 0;
for (let i = 0; i < N; i++) {
  const sim = new Sim({ role, seed: from + i + 1, hiders: Number(process.argv[5]) || 3, extras: process.argv[6] === 'off' ? {} : cleanExtras({}) }); sim.player.isPlayer = false; sim.player = null; // bot vs bot
  while (!sim.over) {
    const t0 = performance.now(); sim.step(1 / 30); ms += performance.now() - t0; steps++;
    for (const e of sim.events) if (e.type === 'swap') swaps++; else if (e.type === 'dead' && e.role === 'npc') { npcDead++; if (e.cause === 'zone') zoneDead++; } sim.events.length = 0;
    for (const c of sim.chars) if (!Number.isFinite(c.x + c.z + c.yaw) || Math.abs(c.x) > sim.world.hx || Math.abs(c.z) > sim.world.hz) throw Error('character left the world: ' + c.role);
    if (sim.t > sim.matchTime + 1) throw Error('match never ended');
  }
  wins[sim.over.winner] = (wins[sim.over.winner] || 0) + 1; why[sim.over.why] = (why[sim.over.why] || 0) + 1; time += sim.t;
}
console.log(role, { wins, why, avgSeconds: Math.round(time / N), swapsPerMatch: swaps / N, npcDeathsPerMatch: npcDead / N, zoneNpcDeaths: zoneDead / N, msPerStep: +(ms / steps).toFixed(3) });
if (bad) process.exitCode = 1;
