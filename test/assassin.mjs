// Can an ordinary player really assassinate the hunter bot? Chases him like a person would: heads for him, reacts late.
import { Sim } from '../src/sim.js';
import { dist } from '../src/math.js';
const N = Number(process.argv[2]) || 40, from = Number(process.argv[3]) || 0, r = { won: 0, caught: 0, neverClose: 0, tries: 0, fails: 0 }; let when = 0, first = 0, firstN = 0;
for (let i = 0; i < N; i++) {
  const s = new Sim({ role: 'hider', seed: from + i + 1 }), p = s.player, h = s.hunter; let path = [], re = 0, react = 0, seen = false;
  while (!s.over && s.t < 159) {
    if (s.t > re) { re = s.t + .4; path = s.world.path(p.x, p.z, h.x, h.z); }
    while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].z - p.z) < .4) path.shift();
    const g = path[0] || h, d = Math.hypot(g.x - p.x, g.z - p.z) || 1; p.mx = (g.x - p.x) / d; p.mz = (g.z - p.z) / d; if (dist(p, h) < 1) p.mx = p.mz = 0;
    p.run = s.autoRun ? s.autoRun(p) : p.outside;
    if (s.stabTarget(p)) { if (!seen) { seen = true; first += s.t; firstN++; } if ((react += 1 / 60) > .5) { react = 0; if (s.assassinate(p)) r.tries++; } } else react = 0;
    s.step(1 / 60); for (const e of s.events) if (e.type === 'stabfail' && e.id === p.id) r.fails++; s.events.length = 0;
  }
  if (!seen) r.neverClose++; if (s.over?.why === 'assassin') { r.won++; when += s.t; } else if (s.over?.winner === 'hunter') r.caught++;
}
console.log(r, 'first chance at', (first / firstN).toFixed(0) + 's', 'kill at', (when / r.won).toFixed(0) + 's');
